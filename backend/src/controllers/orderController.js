const crypto = require('crypto');
const { z } = require('zod');
const { prisma } = require('../config/db');
const { emitOrderEvent, emitTableEvent } = require('../sockets/socketManager');
const { logAudit } = require('../utils/auditLogger');
const { getPhnomPenhDateKey, buildPhnomPenhDateFilter } = require('../utils/timezone');
const { syncTableStatusAfterRelease } = require('../utils/tableState');
const { RESTAURANT_CONFIG, usdToKhr } = require('../config/restaurantConfig');
const { validateCambodianPhone } = require('../utils/validation');

const VALID_ORDER_STATUSES = [
  'NEW',
  'ACCEPTED',
  'CONFIRMED',
  'PREPARING',
  'READY',
  'SERVED',
  'COMPLETED',
  'CANCELLED',
];

const KITCHEN_ALLOWED_STATUSES = [
  'ACCEPTED',
  'CONFIRMED',
  'PREPARING',
  'READY',
  'SERVED',
  'COMPLETED',
];

const ORDER_TRANSITIONS = {
  NEW: ['ACCEPTED', 'CONFIRMED', 'PREPARING', 'CANCELLED'],
  ACCEPTED: ['PREPARING', 'READY', 'CANCELLED'],
  CONFIRMED: ['PREPARING', 'READY', 'CANCELLED'],
  PREPARING: ['READY', 'CANCELLED'],
  READY: ['SERVED', 'COMPLETED', 'CANCELLED'],
  SERVED: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
};

function deriveOrderOrigin(order) {
  const firstNote = order.statusHistory?.[0]?.note || '';
  if (firstNote.includes('[QR_TABLE]')) return 'QR_TABLE';
  if (firstNote.includes('[RESERVATION]')) return 'RESERVATION';
  if (firstNote.includes('[WALK_IN]')) return 'WALK_IN';
  if (order.orderType === 'TAKEAWAY' || firstNote.includes('[TAKEAWAY]')) return 'TAKEAWAY';
  if (order.orderType === 'DELIVERY' || firstNote.includes('[DELIVERY]')) return 'DELIVERY';
  if (order.tableId && !order.processedById) return 'QR_TABLE';
  if (order.tableId) return 'WALK_IN';
  return 'WALK_IN';
}

function formatOrder(order) {
  if (!order) return null;
  const payments = (order.payments || []).map((p) => ({
    ...p,
    amount: Number(p.amount),
    refundAmount: Number(p.refundAmount),
  }));
  const paidAmount = payments
    .filter((p) => p.status === 'PAID')
    .reduce((sum, p) => sum + Math.max(0, p.amount - p.refundAmount), 0);
  const totalAmount = Number(order.totalAmount);
  const remainingBalance = Number(Math.max(0, totalAmount - paidAmount).toFixed(2));
  const exchangeRateKhr = Number(order.exchangeRateKhr || RESTAURANT_CONFIG.KHR_PER_USD);
  const totalAmountKhr =
    order.totalAmountKhr !== null && order.totalAmountKhr !== undefined
      ? Number(order.totalAmountKhr)
      : usdToKhr(totalAmount, exchangeRateKhr);
  const deliveryLat =
    order.deliveryLat !== null && order.deliveryLat !== undefined ? Number(order.deliveryLat) : null;
  const deliveryLng =
    order.deliveryLng !== null && order.deliveryLng !== undefined ? Number(order.deliveryLng) : null;

  return {
    ...order,
    orderOrigin: deriveOrderOrigin(order),
    subtotal: Number(order.subtotal),
    discountAmount: Number(order.discountAmount || 0),
    taxAmount: Number(order.taxAmount),
    serviceChargeAmount: Number(order.serviceChargeAmount),
    totalAmount,
    exchangeRateKhr,
    totalAmountKhr,
    deliveryLat,
    deliveryLng,
    deliveryMapUrl:
      deliveryLat !== null && deliveryLng !== null
        ? `https://www.google.com/maps?q=${deliveryLat},${deliveryLng}`
        : null,
    amountPaid: Number(paidAmount.toFixed(2)),
    remainingBalance,
    items: (order.items || []).map((item) => ({
      ...item,
      unitPrice: Number(item.unitPrice),
      variantPriceAdjustment: Number(item.variantPriceAdjustment),
      extrasTotal: Number(item.extrasTotal),
      totalPrice: Number(item.totalPrice),
      extras: (item.extras || []).map((ext) => ({
        ...ext,
        price: Number(ext.price),
      })),
    })),
    payments,
    statusHistory: order.statusHistory || [],
  };
}

const createOrderSchema = z.object({
  tableToken: z.string().optional().nullable(),
  qrCode: z.string().optional().nullable(),
  tableNumber: z.string().optional().nullable(),
  tableId: z.string().optional().nullable(),
  idempotencyKey: z.string().max(128).optional().nullable(),
  guestToken: z.string().max(128).optional().nullable(),
  orderType: z.enum(['DINE_IN', 'TAKEAWAY', 'DELIVERY']).default('DINE_IN'),
  customerName: z.string().max(120).optional().nullable(),
  customerPhone: z.string().max(40).optional().nullable(),
  deliveryAddress: z.string().max(400).optional().nullable(),
  deliveryLat: z.coerce.number().min(-90).max(90).optional().nullable(),
  deliveryLng: z.coerce.number().min(-180).max(180).optional().nullable(),
  deliveryNote: z.string().max(300).optional().nullable(),
  specialInstructions: z.string().max(500).optional().nullable(),
  items: z
    .array(
      z.object({
        menuItemId: z.string().min(1, 'Menu item ID is required'),
        quantity: z.coerce
          .number()
          .int()
          .positive('Quantity must be at least 1')
          .max(
            RESTAURANT_CONFIG.MAX_QTY_PER_ITEM,
            `Maximum ${RESTAURANT_CONFIG.MAX_QTY_PER_ITEM} per item; please contact the restaurant for larger orders.`
          ),
        variantId: z.string().optional().nullable(),
        extraIds: z.array(z.string()).optional().default([]),
        specialInstructions: z.string().max(300).optional().nullable(),
      })
    )
    .min(1, 'Order must contain at least one food item'),
});

async function createOrder(req, res, next) {
  try {
    const parsed = createOrderSchema.parse(req.body);
    let cleanCustomerPhone = null;
    if (parsed.customerPhone && !/^n\/?a$/i.test(parsed.customerPhone.trim())) {
      const phoneCheck = validateCambodianPhone(parsed.customerPhone, { required: false });
      if (!phoneCheck.valid) {
        return res.status(400).json({
          success: false,
          message: phoneCheck.error,
        });
      }
      cleanCustomerPhone = phoneCheck.canonical;
    }

    const idempotencyKey = (
      parsed.idempotencyKey ||
      req.headers['x-idempotency-key'] ||
      ''
    )
      .toString()
      .trim() || null;

    // 1. Prevent duplicate order submissions via idempotency key
    if (idempotencyKey) {
      const existingByKey = await prisma.order.findUnique({
        where: { idempotencyKey },
        include: {
          table: true,
          items: { include: { extras: true, menuItem: true } },
          payments: true,
          statusHistory: { orderBy: { createdAt: 'asc' } },
        },
      });
      if (existingByKey) {
        return res.status(200).json({
          success: true,
          duplicatePrevented: true,
          message: 'Order already submitted',
          data: formatOrder(existingByKey),
        });
      }
    }

    const restaurant = await prisma.restaurant.findFirst({
      include: { settings: true },
    });

    if (!restaurant) {
      return res.status(400).json({ success: false, message: 'Restaurant is not configured.' });
    }

    if (restaurant.settings && !restaurant.settings.orderingEnabled) {
      return res.status(403).json({
        success: false,
        message: 'Online ordering is temporarily paused by the restaurant.',
      });
    }

    // 2. Strictly validate Table Identity on the Backend (Never trust raw browser tableId/tableNumber)
    let tableRecord = null;
    const isAuthenticatedStaff =
      req.user && ['SUPER_ADMIN', 'ADMIN', 'CASHIER'].includes(req.user.role);

    if (parsed.orderType === 'DINE_IN') {
      const rawToken = (parsed.tableToken || '').trim();
      const rawQrCode = (parsed.qrCode || '').trim();

      if (rawToken) {
        // Resolve strictly by cryptographically secure tableToken
        tableRecord = await prisma.restaurantTable.findUnique({
          where: { tableToken: rawToken },
          include: { qrCodes: true },
        });
        if (!tableRecord) {
          return res.status(403).json({
            success: false,
            message: 'Invalid table token. Please re-scan the QR code on your table.',
          });
        }
        if (!tableRecord.isActive) {
          return res.status(403).json({
            success: false,
            message: 'This table is currently inactive. Please contact staff.',
          });
        }
        const activeQr = tableRecord.qrCodes?.find((q) => q.isActive);
        if (tableRecord.qrCodes?.length > 0 && !activeQr) {
          return res.status(403).json({
            success: false,
            message: 'The QR code for this table is currently disabled.',
          });
        }
      } else if (rawQrCode) {
        const qrRecord = await prisma.qrCode.findUnique({
          where: { code: rawQrCode },
          include: { table: true },
        });
        if (!qrRecord || !qrRecord.isActive) {
          return res.status(403).json({
            success: false,
            message: 'The scanned QR code is invalid or currently disabled.',
          });
        }
        if (qrRecord.table) {
          if (!qrRecord.table.isActive) {
            return res.status(403).json({
              success: false,
              message: 'This table is currently inactive.',
            });
          }
          tableRecord = qrRecord.table;
        }
      } else if (isAuthenticatedStaff) {
        // Staff POS fallback only for authenticated ADMIN / SUPER_ADMIN / CASHIER
        if (parsed.tableId) {
          tableRecord = await prisma.restaurantTable.findUnique({ where: { id: parsed.tableId } });
        } else if (parsed.tableNumber) {
          tableRecord = await prisma.restaurantTable.findUnique({
            where: {
              restaurantId_tableNumber: {
                restaurantId: restaurant.id,
                tableNumber: parsed.tableNumber.trim().toUpperCase(),
              },
            },
          });
        }
        if (tableRecord && !tableRecord.isActive) {
          return res.status(403).json({
            success: false,
            message: 'This table is currently inactive and cannot accept new orders.',
          });
        }
      }

      if (!tableRecord) {
        return res.status(400).json({
          success: false,
          message:
            'A valid table QR code is required for Dine-In orders. Please scan your table QR code or choose Takeaway.',
        });
      }
    } else if (parsed.qrCode) {
      const qrRecord = await prisma.qrCode.findUnique({ where: { code: parsed.qrCode.trim() } });
      if (qrRecord && !qrRecord.isActive) {
        return res.status(403).json({
          success: false,
          message: 'The scanned QR code is currently disabled.',
        });
      }
    }

    // 3. Strictly validate every menu item, variant, and extra price from the database
    let calculatedSubtotalCents = 0;
    const orderItemsPayload = [];

    for (const reqItem of parsed.items) {
      const dbMenuItem = await prisma.menuItem.findUnique({
        where: { id: reqItem.menuItemId },
        include: { variants: true, extras: true },
      });

      if (!dbMenuItem) {
        return res.status(404).json({
          success: false,
          message: `Menu item not found (${reqItem.menuItemId}).`,
        });
      }

      if (!dbMenuItem.isAvailable) {
        return res.status(400).json({
          success: false,
          message: `"${dbMenuItem.name}" is currently unavailable and cannot be ordered.`,
        });
      }

      const basePriceCents = Math.round(Number(dbMenuItem.price) * 100);
      let variantAdjustmentCents = 0;
      let chosenVariant = null;

      if (reqItem.variantId) {
        chosenVariant = dbMenuItem.variants.find((v) => v.id === reqItem.variantId);
        if (!chosenVariant || !chosenVariant.isAvailable) {
          return res.status(400).json({
            success: false,
            message: `Selected option for "${dbMenuItem.name}" is invalid or unavailable.`,
          });
        }
        variantAdjustmentCents = Math.round(Number(chosenVariant.priceAdjustment) * 100);
      }

      let itemExtrasCents = 0;
      const chosenExtrasPayload = [];

      if (Array.isArray(reqItem.extraIds) && reqItem.extraIds.length > 0) {
        for (const extraId of reqItem.extraIds) {
          const dbExtra = dbMenuItem.extras.find((e) => e.id === extraId);
          if (!dbExtra || !dbExtra.isAvailable) {
            return res.status(400).json({
              success: false,
              message: `Selected extra for "${dbMenuItem.name}" is invalid or unavailable.`,
            });
          }
          const extraPriceCents = Math.round(Number(dbExtra.price) * 100);
          itemExtrasCents += extraPriceCents;
          chosenExtrasPayload.push({
            menuItemExtraId: dbExtra.id,
            extraName: dbExtra.name,
            price: Number((extraPriceCents / 100).toFixed(2)),
            quantity: 1,
          });
        }
      }

      const singleUnitTotalCents = basePriceCents + variantAdjustmentCents + itemExtrasCents;
      const lineTotalCents = singleUnitTotalCents * reqItem.quantity;
      calculatedSubtotalCents += lineTotalCents;

      orderItemsPayload.push({
        menuItemId: dbMenuItem.id,
        itemName: dbMenuItem.name,
        unitPrice: Number((basePriceCents / 100).toFixed(2)),
        variantId: chosenVariant ? chosenVariant.id : null,
        variantName: chosenVariant ? chosenVariant.name : null,
        variantPriceAdjustment: Number((variantAdjustmentCents / 100).toFixed(2)),
        extrasTotal: Number((itemExtrasCents / 100).toFixed(2)),
        quantity: reqItem.quantity,
        totalPrice: Number((lineTotalCents / 100).toFixed(2)),
        specialInstructions: reqItem.specialInstructions || null,
        status: 'PENDING',
        extras:
          chosenExtrasPayload.length > 0
            ? {
                create: chosenExtrasPayload,
              }
            : undefined,
      });
    }

    const subtotal = Number((calculatedSubtotalCents / 100).toFixed(2));
    const taxRate = restaurant.settings ? Number(restaurant.settings.taxPercentage) / 100 : 0;
    const serviceRate =
      parsed.orderType === 'DINE_IN' && restaurant.settings
        ? Number(restaurant.settings.serviceChargePercentage) / 100
        : 0;

    const taxAmount = Number((subtotal * taxRate).toFixed(2));
    const serviceChargeAmount = Number((subtotal * serviceRate).toFixed(2));
    const totalAmount = Number((subtotal + taxAmount + serviceChargeAmount).toFixed(2));

    const dateStr = getPhnomPenhDateKey().replace(/-/g, '');
    const randomSuffix = crypto.randomInt(1000, 10000);
    const orderNumber = `ORD-${dateStr}-${randomSuffix}`;
    const trackingToken = `SK-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    const guestToken =
      parsed.guestToken?.trim() || req.headers['x-guest-token']?.toString().trim() || null;
    const exchangeRateKhr = RESTAURANT_CONFIG.KHR_PER_USD;
    const totalAmountKhr = usdToKhr(totalAmount, exchangeRateKhr);

    let originTag = '[WALK_IN]';
    if (parsed.orderType === 'DELIVERY') {
      originTag = '[DELIVERY]';
    } else if (parsed.orderType === 'TAKEAWAY') {
      originTag = '[TAKEAWAY]';
    } else if (parsed.tableToken || parsed.qrCode) {
      originTag = '[QR_TABLE]';
    } else if (tableRecord) {
      const now = new Date();
      const nearWindowEnd = new Date(now.getTime() + 30 * 60 * 1000);
      const activeRes = await prisma.reservation.findFirst({
        where: {
          tableId: tableRecord.id,
          OR: [
            { status: 'ARRIVED' },
            {
              status: 'CONFIRMED',
              reservationTime: { lte: nearWindowEnd },
              endTime: { gte: now },
            },
          ],
        },
        select: { id: true },
      });
      originTag = activeRes ? '[RESERVATION]' : '[WALK_IN]';
    }

    // 4. Create Order, Initial Status History, Table Update & Kitchen Notification atomically in a Transaction
    const { createdOrder, updatedTable } = await prisma.$transaction(async (tx) => {
      const order = await tx.order.create({
        data: {
          restaurantId: restaurant.id,
          orderNumber,
          trackingToken,
          idempotencyKey,
          tableId: tableRecord ? tableRecord.id : null,
          userId: req.user?.id || null,
          guestToken,
          isDemo: false,
          orderType: parsed.orderType,
          customerName: parsed.customerName?.trim() || req.user?.fullName || 'Guest Customer',
          customerPhone: cleanCustomerPhone,
          deliveryAddress:
            parsed.orderType === 'DELIVERY' ? parsed.deliveryAddress?.trim() || null : null,
          deliveryLat:
            parsed.orderType === 'DELIVERY' && parsed.deliveryLat != null
              ? Number(parsed.deliveryLat)
              : null,
          deliveryLng:
            parsed.orderType === 'DELIVERY' && parsed.deliveryLng != null
              ? Number(parsed.deliveryLng)
              : null,
          deliveryNote:
            parsed.orderType === 'DELIVERY' ? parsed.deliveryNote?.trim() || null : null,
          specialInstructions: parsed.specialInstructions?.trim() || null,
          status: 'NEW',
          subtotal,
          discountAmount: 0,
          taxAmount,
          serviceChargeAmount,
          totalAmount,
          exchangeRateKhr,
          totalAmountKhr,
          paymentStatus: 'UNPAID',
          items: {
            create: orderItemsPayload,
          },
          statusHistory: {
            create: {
              fromStatus: null,
              toStatus: 'NEW',
              changedById: req.user?.id || null,
              note: tableRecord
                ? `${originTag} Order submitted from Table ${tableRecord.tableNumber}`
                : parsed.orderType === 'DELIVERY'
                ? `${originTag} Delivery order submitted`
                : `${originTag} Takeaway order submitted`,
            },
          },
        },
        include: {
          table: true,
          items: {
            include: { extras: true, menuItem: true },
          },
          payments: true,
          statusHistory: { orderBy: { createdAt: 'asc' } },
        },
      });

      let tbl = null;
      if (tableRecord) {
        tbl = await tx.restaurantTable.update({
          where: { id: tableRecord.id },
          data: { status: 'OCCUPIED' },
        });
      }

      await tx.notification.create({
        data: {
          restaurantId: restaurant.id,
          targetRole: 'KITCHEN',
          title: `New Order #${order.orderNumber}`,
          message: `${
            tableRecord
              ? `Table ${tableRecord.tableNumber}`
              : parsed.orderType === 'DELIVERY'
              ? 'Delivery'
              : 'Takeaway'
          } - ${order.items.length} item(s) ($${totalAmount.toFixed(2)})`,
          type: 'NEW_ORDER',
          orderId: order.id,
        },
      });

      return { createdOrder: order, updatedTable: tbl };
    });

    if (updatedTable) {
      emitTableEvent('table:updated', updatedTable);
    }

    const formatted = formatOrder(createdOrder);
    emitOrderEvent('order:new', formatted);

    return res.status(201).json({
      success: true,
      message: 'Order submitted successfully',
      data: formatted,
    });
  } catch (err) {
    next(err);
  }
}

async function getOrders(req, res, next) {
  try {
    const { status, startDate, endDate, search, tableId, limit } = req.query;

    const where = {};
    if (status && status !== 'ALL') {
      if (status.includes(',')) {
        where.status = { in: status.split(',') };
      } else {
        where.status = status;
      }
    }
    if (tableId && tableId !== 'ALL') {
      where.tableId = tableId;
    }
    if (startDate || endDate) {
      where.createdAt = buildPhnomPenhDateFilter(startDate, endDate);
    }
    if (search && search.trim()) {
      const q = search.trim();
      where.OR = [
        { orderNumber: { contains: q, mode: 'insensitive' } },
        { trackingToken: { contains: q, mode: 'insensitive' } },
        { customerName: { contains: q, mode: 'insensitive' } },
        { customerPhone: { contains: q, mode: 'insensitive' } },
      ];
    }

    const orders = await prisma.order.findMany({
      where,
      include: {
        table: true,
        items: {
          include: { extras: true },
        },
        payments: true,
        statusHistory: { orderBy: { createdAt: 'asc' } },
      },
      orderBy: { createdAt: 'desc' },
      take: limit ? Number(limit) : 200,
    });

    return res.json({
      success: true,
      data: orders.map(formatOrder),
    });
  } catch (err) {
    next(err);
  }
}

async function getOrderById(req, res, next) {
  try {
    const { id } = req.params;
    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        table: true,
        items: { include: { extras: true, menuItem: true } },
        payments: { include: { transactions: true } },
        statusHistory: {
          include: { changedBy: { select: { id: true, fullName: true } } },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }

    return res.json({
      success: true,
      data: formatOrder(order),
    });
  } catch (err) {
    next(err);
  }
}

async function trackOrderByReference(req, res, next) {
  try {
    const { reference } = req.params;
    const cleanRef = String(reference || '').trim().toUpperCase();
    const phoneParam = req.query.phone ? String(req.query.phone).replace(/\D/g, '') : '';
    const isStaff = req.user && ['SUPER_ADMIN', 'ADMIN', 'CASHIER', 'KITCHEN'].includes(req.user.role);

    let order = null;
    if (cleanRef.startsWith('SK-') || isStaff) {
      order = await prisma.order.findFirst({
        where: {
          OR: isStaff
            ? [{ trackingToken: cleanRef }, { orderNumber: cleanRef }, { id: reference.trim() }]
            : [{ trackingToken: cleanRef }],
        },
        include: {
          table: true,
          items: { include: { extras: true } },
          payments: true,
          statusHistory: { orderBy: { createdAt: 'asc' } },
        },
      });
    } else if (phoneParam.length >= 6) {
      // Guest recovery via orderNumber + matching phone only (never sequential orderNumber alone)
      const byOrderNum = await prisma.order.findUnique({
        where: { orderNumber: cleanRef },
        include: {
          table: true,
          items: { include: { extras: true } },
          payments: true,
          statusHistory: { orderBy: { createdAt: 'asc' } },
        },
      });
      if (
        byOrderNum &&
        byOrderNum.customerPhone &&
        byOrderNum.customerPhone.replace(/\D/g, '').endsWith(phoneParam.slice(-6))
      ) {
        order = byOrderNum;
      }
    }

    if (!order) {
      return res.status(404).json({
        success: false,
        message: 'No order found matching that order reference.',
      });
    }

    return res.json({
      success: true,
      data: formatOrder(order),
    });
  } catch (err) {
    next(err);
  }
}

async function getCustomerOrderHistory(req, res, next) {
  try {
    const { references, guestToken: queryGuestToken } = req.query;
    const guestToken =
      (queryGuestToken ? String(queryGuestToken).trim() : '') ||
      (req.headers['x-guest-token'] ? String(req.headers['x-guest-token']).trim() : '');

    // Signed-in user or guest token takes priority and excludes demo rows cleanly
    const orClauses = [];
    if (req.user?.id) {
      orClauses.push({ userId: req.user.id });
    }
    if (guestToken) {
      orClauses.push({ guestToken });
    }
    if (references) {
      const refList = String(references)
        .split(',')
        .map((r) => r.trim().toUpperCase())
        .filter((r) => r.startsWith('SK-') && !r.startsWith('SK-DEMO-'));
      if (refList.length > 0) {
        orClauses.push({ trackingToken: { in: refList } });
      }
    }

    if (orClauses.length === 0) {
      return res.json({ success: true, data: [] });
    }

    const orders = await prisma.order.findMany({
      where: {
        isDemo: false,
        OR: orClauses,
      },
      include: {
        table: true,
        items: { include: { extras: true } },
        payments: true,
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });

    return res.json({
      success: true,
      data: orders.map(formatOrder),
    });
  } catch (err) {
    next(err);
  }
}

async function claimGuestOrders(req, res, next) {
  try {
    const schema = z.object({
      guestToken: z.string().min(4).max(128),
    });
    const { guestToken } = schema.parse(req.body);
    if (!req.user?.id) {
      return res.status(401).json({ success: false, message: 'Authentication required.' });
    }

    const result = await prisma.order.updateMany({
      where: {
        guestToken: guestToken.trim(),
        userId: null,
        isDemo: false,
      },
      data: {
        userId: req.user.id,
      },
    });

    return res.json({
      success: true,
      data: { claimedCount: result.count },
    });
  } catch (err) {
    next(err);
  }
}

async function updateOrderStatus(req, res, next) {
  try {
    const { id } = req.params;
    const schema = z.object({
      status: z.enum(VALID_ORDER_STATUSES),
      note: z.string().max(300).optional(),
    });

    const { status, note } = schema.parse(req.body);

    // Enforce backend RBAC for Kitchen role
    if (req.user?.role === 'KITCHEN' && !KITCHEN_ALLOWED_STATUSES.includes(status)) {
      return res.status(403).json({
        success: false,
        message: `Kitchen staff cannot set order status to ${status}.`,
      });
    }

    const existing = await prisma.order.findUnique({
      where: { id },
      include: {
        table: true,
        items: { include: { extras: true } },
        payments: true,
        statusHistory: { orderBy: { createdAt: 'asc' } },
      },
    });

    if (!existing) {
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }

    if (existing.status === status) {
      return res.json({
        success: true,
        message: `Order status is already ${status}`,
        data: formatOrder(existing),
      });
    }

    if (
      status === 'CANCELLED' &&
      (existing.status === 'COMPLETED' || existing.paymentStatus === 'PAID')
    ) {
      return res.status(400).json({
        success: false,
        message: 'Paid or completed orders cannot be cancelled directly. Use Void / Refund instead.',
      });
    }

    const allowedNext = ORDER_TRANSITIONS[existing.status] || [];
    if (!allowedNext.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Invalid order status transition from ${existing.status} to ${status}.`,
      });
    }

    const now = new Date();
    const timestampUpdates = {};
    if (status === 'ACCEPTED') {
      timestampUpdates.acceptedAt = now;
      timestampUpdates.confirmedAt = now;
    }
    if (status === 'CONFIRMED') {
      timestampUpdates.confirmedAt = now;
      if (!existing.acceptedAt) timestampUpdates.acceptedAt = now;
    }
    if (status === 'PREPARING') timestampUpdates.preparingAt = now;
    if (status === 'READY') timestampUpdates.readyAt = now;
    if (status === 'SERVED') timestampUpdates.servedAt = now;
    if (status === 'COMPLETED') timestampUpdates.completedAt = now;
    if (status === 'CANCELLED') timestampUpdates.cancelledAt = now;

    const { updated, freedTable, conflictOrder, idempotentOrder } = await prisma.$transaction(
      async (tx) => {
        const claim = await tx.order.updateMany({
          where: { id, status: existing.status },
          data: {
            status,
            processedById: req.user?.id || existing.processedById,
            ...timestampUpdates,
          },
        });

        if (claim.count === 0) {
          const latest = await tx.order.findUnique({
            where: { id },
            include: {
              table: true,
              items: { include: { extras: true } },
              payments: true,
              statusHistory: { orderBy: { createdAt: 'asc' } },
            },
          });
          if (latest && latest.status === status) {
            return { idempotentOrder: latest };
          }
          return { conflictOrder: latest };
        }

        await tx.orderStatusHistory.create({
          data: {
            orderId: id,
            fromStatus: existing.status,
            toStatus: status,
            changedById: req.user?.id || null,
            note: note || `Status changed from ${existing.status} to ${status}`,
          },
        });

        const ord = await tx.order.findUnique({
          where: { id },
          include: {
            table: true,
            items: { include: { extras: true } },
            payments: true,
            statusHistory: { orderBy: { createdAt: 'asc' } },
          },
        });

      if (status === 'READY') {
        const existingReadyNotifs = await tx.notification.findMany({
          where: { orderId: ord.id, type: 'ORDER_READY' },
          select: { targetRole: true },
        });
        const notifiedRoles = new Set(existingReadyNotifs.map((n) => n.targetRole));
        const toCreate = [];
        if (!notifiedRoles.has('ADMIN')) {
          toCreate.push({
            restaurantId: ord.restaurantId,
            targetRole: 'ADMIN',
            title: `Order Ready: #${ord.orderNumber}`,
            message: `${
              ord.table ? `Table ${ord.table.tableNumber}` : ord.orderType
            } order is ready for service!`,
            type: 'ORDER_READY',
            orderId: ord.id,
          });
        }
        if (!notifiedRoles.has('CASHIER')) {
          toCreate.push({
            restaurantId: ord.restaurantId,
            targetRole: 'CASHIER',
            title: `Order Ready: #${ord.orderNumber}`,
            message: `${
              ord.table ? `Table ${ord.table.tableNumber}` : ord.orderType
            } order is ready for billing/service!`,
            type: 'ORDER_READY',
            orderId: ord.id,
          });
        }
        if (toCreate.length > 0) {
          await tx.notification.createMany({ data: toCreate });
        }
      }

      let tbl = null;
      if ((status === 'COMPLETED' || status === 'CANCELLED') && ord.tableId) {
        tbl = await syncTableStatusAfterRelease(tx, ord.tableId, { excludeOrderId: ord.id });
      }

      return { updated: ord, freedTable: tbl };
    });

    if (idempotentOrder) {
      return res.json({
        success: true,
        message: `Order status is already ${status}`,
        data: formatOrder(idempotentOrder),
      });
    }

    if (conflictOrder) {
      return res.status(409).json({
        success: false,
        message: `Order status changed concurrently to ${conflictOrder.status}. Please refresh and try again.`,
        data: formatOrder(conflictOrder),
      });
    }

    if (!updated) {
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }

    if (freedTable) {
      emitTableEvent('table:updated', freedTable);
    }

    const formatted = formatOrder(updated);
    emitOrderEvent('order:updated', formatted);
    if (status === 'READY') {
      emitOrderEvent('order:ready', formatted);
    }

    await logAudit({
      userId: req.user?.id,
      action: 'UPDATE_ORDER_STATUS',
      entityType: 'Order',
      entityId: updated.id,
      details: { orderNumber: updated.orderNumber, from: existing.status, to: status },
      ipAddress: req.ip,
    });

    return res.json({
      success: true,
      message: `Order status updated to ${status}`,
      data: formatted,
    });
  } catch (err) {
    next(err);
  }
}

async function cancelOrder(req, res, next) {
  try {
    const { id } = req.params;
    const schema = z.object({
      reason: z.string().min(2, 'Cancellation reason is required'),
    });

    const { reason } = schema.parse(req.body);
    const existing = await prisma.order.findUnique({ where: { id } });

    if (!existing) {
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }

    if (existing.status === 'COMPLETED' || existing.paymentStatus === 'PAID') {
      return res.status(400).json({
        success: false,
        message: 'Paid or completed orders cannot be cancelled directly. Process a Void / Refund instead.',
      });
    }
    if (existing.status === 'CANCELLED') {
      return res.status(400).json({
        success: false,
        message: 'Order is already cancelled.',
      });
    }

    const { updated, freedTable } = await prisma.$transaction(async (tx) => {
      const ord = await tx.order.update({
        where: { id },
        data: {
          status: 'CANCELLED',
          cancelReason: reason,
          cancelledAt: new Date(),
          processedById: req.user?.id || existing.processedById,
          statusHistory: {
            create: {
              fromStatus: existing.status,
              toStatus: 'CANCELLED',
              changedById: req.user?.id || null,
              note: `Cancelled: ${reason}`,
            },
          },
        },
        include: {
          table: true,
          items: { include: { extras: true } },
          payments: true,
          statusHistory: { orderBy: { createdAt: 'asc' } },
        },
      });

      let tbl = null;
      if (ord.tableId) {
        tbl = await syncTableStatusAfterRelease(tx, ord.tableId, { excludeOrderId: ord.id });
      }
      return { updated: ord, freedTable: tbl };
    });

    if (idempotentOrder) {
      return res.json({
        success: true,
        message: `Order status is already ${status}`,
        data: formatOrder(idempotentOrder),
      });
    }

    if (conflictOrder) {
      return res.status(409).json({
        success: false,
        message: `Order status changed concurrently to ${conflictOrder.status}. Please refresh and try again.`,
        data: formatOrder(conflictOrder),
      });
    }

    if (!updated) {
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }

    if (freedTable) {
      emitTableEvent('table:updated', freedTable);
    }

    const formatted = formatOrder(updated);
    emitOrderEvent('order:updated', formatted);

    await logAudit({
      userId: req.user?.id,
      action: 'CANCEL_ORDER',
      entityType: 'Order',
      entityId: updated.id,
      details: { orderNumber: updated.orderNumber, reason },
      ipAddress: req.ip,
    });

    return res.json({
      success: true,
      message: 'Order cancelled successfully',
      data: formatted,
    });
  } catch (err) {
    next(err);
  }
}

async function voidOrRefundOrder(req, res, next) {
  try {
    const { id } = req.params;
    const schema = z.object({
      reason: z.string().trim().min(3, 'A void/refund reason of at least 3 characters is required'),
    });

    const { reason } = schema.parse(req.body);
    const existing = await prisma.order.findUnique({
      where: { id },
      include: { payments: true, table: true },
    });

    if (!existing) {
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }

    const paidPayments = (existing.payments || []).filter((p) => p.status === 'PAID');
    if (existing.status === 'CANCELLED' && paidPayments.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Order is already voided/cancelled with no refundable payments.',
      });
    }

    const now = new Date();
    const { updated, freedTable, refundedTotal } = await prisma.$transaction(async (tx) => {
      let totalRefunded = 0;

      for (const p of paidPayments) {
        const refundable = Math.max(0, Number(p.amount) - Number(p.refundAmount || 0));
        if (refundable <= 0) continue;
        totalRefunded += refundable;

        await tx.payment.update({
          where: { id: p.id },
          data: {
            status: 'REFUNDED',
            refundStatus: 'REFUNDED',
            refundAmount: Number(p.amount),
            refundReason: reason,
          },
        });

        await tx.paymentTransaction.create({
          data: {
            paymentId: p.id,
            transactionType: 'REFUND',
            provider: p.provider || p.paymentMethod,
            externalReference: `VOID-${p.transactionRef}`,
            amount: refundable,
            status: 'SUCCESS',
            rawPayload: JSON.stringify({
              source: 'ORDER_VOID_REFUND',
              refundedBy: req.user?.id || null,
              reason,
            }),
          },
        });
      }

      const nextPaymentStatus =
        paidPayments.length > 0 || existing.paymentStatus === 'PAID'
          ? 'REFUNDED'
          : existing.paymentStatus;

      const ord = await tx.order.update({
        where: { id },
        data: {
          status: 'CANCELLED',
          paymentStatus: nextPaymentStatus,
          cancelReason: reason,
          cancelledAt: existing.cancelledAt || now,
          processedById: req.user?.id || existing.processedById,
          statusHistory: {
            create: {
              fromStatus: existing.status,
              toStatus: 'CANCELLED',
              changedById: req.user?.id || null,
              note: `Voided / Refunded ($${totalRefunded.toFixed(2)}): ${reason}`,
            },
          },
        },
        include: {
          table: true,
          items: { include: { extras: true } },
          payments: true,
          statusHistory: { orderBy: { createdAt: 'asc' } },
        },
      });

      let tbl = null;
      if (ord.tableId) {
        tbl = await syncTableStatusAfterRelease(tx, ord.tableId, { excludeOrderId: ord.id });
      }

      return {
        updated: ord,
        freedTable: tbl,
        refundedTotal: Number(totalRefunded.toFixed(2)),
      };
    });

    if (freedTable) {
      emitTableEvent('table:updated', freedTable);
    }

    const formatted = formatOrder(updated);
    emitOrderEvent('order:updated', formatted);

    await logAudit({
      userId: req.user?.id,
      action: 'VOID_REFUND_ORDER',
      entityType: 'Order',
      entityId: updated.id,
      details: {
        orderNumber: updated.orderNumber,
        previousStatus: existing.status,
        previousPaymentStatus: existing.paymentStatus,
        refundedTotal,
        reason,
      },
      ipAddress: req.ip,
    });

    return res.json({
      success: true,
      message:
        refundedTotal > 0
          ? `Order voided and $${refundedTotal.toFixed(2)} refunded`
          : 'Order voided successfully',
      data: formatted,
    });
  } catch (err) {
    next(err);
  }
}

async function getMyOrders(req, res, next) {
  try {
    const orders = await prisma.order.findMany({
      where: { userId: req.user.id, isDemo: false },
      include: {
        table: true,
        items: { include: { extras: true } },
        payments: true,
        statusHistory: { orderBy: { createdAt: 'asc' } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return res.json({ success: true, data: orders.map(formatOrder) });
  } catch (err) {
    next(err);
  }
}

async function applyOrderDiscount(req, res, next) {
  try {
    const { id } = req.params;
    const schema = z.object({
      discountType: z.enum(['PERCENT', 'FIXED']).optional(),
      discountValue: z.coerce.number().min(0, 'Discount cannot be negative').optional(),
      discountAmount: z.coerce.number().min(0, 'Discount cannot be negative').optional(),
      discountReason: z.string().max(200).optional().nullable(),
    });
    const parsed = schema.parse(req.body);

    const existing = await prisma.order.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }
    if (existing.paymentStatus === 'PAID') {
      return res.status(400).json({
        success: false,
        message: 'Cannot modify discount on an order that has already been paid.',
      });
    }
    if (existing.status === 'CANCELLED') {
      return res.status(400).json({
        success: false,
        message: 'Cannot apply a discount to a cancelled or voided order.',
      });
    }

    const subtotal = Number(existing.subtotal);
    const taxAmount = Number(existing.taxAmount);
    const serviceChargeAmount = Number(existing.serviceChargeAmount);
    const grossTotal = Number((subtotal + taxAmount + serviceChargeAmount).toFixed(2));

    let computedDiscount = 0;
    let defaultReason = 'Authorized staff discount';

    if (parsed.discountType === 'PERCENT') {
      const pct = Number(parsed.discountValue ?? parsed.discountAmount ?? 0);
      if (pct > 100) {
        return res.status(400).json({
          success: false,
          message: 'Percentage discount cannot exceed 100%.',
        });
      }
      computedDiscount = Number(((grossTotal * pct) / 100).toFixed(2));
      defaultReason = `${pct}% discount ($${computedDiscount.toFixed(2)})`;
    } else {
      const fixed = Number(parsed.discountValue ?? parsed.discountAmount ?? 0);
      computedDiscount = Number(Math.min(fixed, grossTotal).toFixed(2));
      defaultReason = `$${computedDiscount.toFixed(2)} fixed discount`;
    }

    const discountAmount = Math.min(computedDiscount, grossTotal);
    const totalAmount = Number(Math.max(0, grossTotal - discountAmount).toFixed(2));
    const exchangeRateKhr = existing.exchangeRateKhr || RESTAURANT_CONFIG.KHR_PER_USD;
    const totalAmountKhr = usdToKhr(totalAmount, exchangeRateKhr);

    const updated = await prisma.order.update({
      where: { id },
      data: {
        discountAmount,
        discountReason: parsed.discountReason?.trim() || defaultReason,
        totalAmount,
        exchangeRateKhr,
        totalAmountKhr,
      },
      include: {
        table: true,
        items: { include: { extras: true } },
        payments: true,
        statusHistory: { orderBy: { createdAt: 'asc' } },
      },
    });

    const formatted = formatOrder(updated);
    emitOrderEvent('order:updated', formatted);

    await logAudit({
      userId: req.user?.id,
      action: 'APPLY_DISCOUNT',
      entityType: 'Order',
      entityId: updated.id,
      details: {
        orderNumber: updated.orderNumber,
        discountType: parsed.discountType || 'FIXED',
        discountAmount,
        reason: updated.discountReason,
      },
      ipAddress: req.ip,
    });

    return res.json({
      success: true,
      message: 'Discount applied successfully',
      data: formatted,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  createOrder,
  getOrders,
  getOrderById,
  trackOrderByReference,
  getCustomerOrderHistory,
  claimGuestOrders,
  getMyOrders,
  updateOrderStatus,
  applyOrderDiscount,
  cancelOrder,
  voidOrRefundOrder,
};
