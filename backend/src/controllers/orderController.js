const { z } = require('zod');
const { prisma } = require('../config/db');
const { emitOrderEvent, emitTableEvent } = require('../sockets/socketManager');
const { logAudit } = require('../utils/auditLogger');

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

function formatOrder(order) {
  if (!order) return null;
  return {
    ...order,
    subtotal: Number(order.subtotal),
    discountAmount: Number(order.discountAmount || 0),
    taxAmount: Number(order.taxAmount),
    serviceChargeAmount: Number(order.serviceChargeAmount),
    totalAmount: Number(order.totalAmount),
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
    payments: (order.payments || []).map((p) => ({
      ...p,
      amount: Number(p.amount),
      refundAmount: Number(p.refundAmount),
    })),
    statusHistory: order.statusHistory || [],
  };
}

const createOrderSchema = z.object({
  tableToken: z.string().optional().nullable(),
  qrCode: z.string().optional().nullable(),
  tableNumber: z.string().optional().nullable(),
  tableId: z.string().optional().nullable(),
  idempotencyKey: z.string().max(128).optional().nullable(),
  orderType: z.enum(['DINE_IN', 'TAKEAWAY', 'DELIVERY']).default('DINE_IN'),
  customerName: z.string().max(120).optional().nullable(),
  customerPhone: z.string().max(40).optional().nullable(),
  deliveryAddress: z.string().max(400).optional().nullable(),
  specialInstructions: z.string().max(500).optional().nullable(),
  items: z
    .array(
      z.object({
        menuItemId: z.string().min(1, 'Menu item ID is required'),
        quantity: z.coerce.number().int().positive('Quantity must be at least 1').max(99),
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

    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const orderNumber = `ORD-${dateStr}-${randomSuffix}`;
    const trackingToken = `SK-${Math.random().toString(36).substring(2, 7).toUpperCase()}-${randomSuffix}`;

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
          orderType: parsed.orderType,
          customerName: parsed.customerName?.trim() || req.user?.fullName || 'Guest Customer',
          customerPhone: parsed.customerPhone?.trim() || null,
          deliveryAddress:
            parsed.orderType === 'DELIVERY' ? parsed.deliveryAddress?.trim() || null : null,
          specialInstructions: parsed.specialInstructions?.trim() || null,
          status: 'NEW',
          subtotal,
          discountAmount: 0,
          taxAmount,
          serviceChargeAmount,
          totalAmount,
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
                ? `Order submitted from Table ${tableRecord.tableNumber}`
                : parsed.orderType === 'DELIVERY'
                ? 'Delivery order submitted'
                : 'Takeaway order submitted',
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
      where.createdAt = {};
      if (startDate) where.createdAt.gte = new Date(startDate);
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        where.createdAt.lte = end;
      }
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
    const cleanRef = reference.trim().toUpperCase();

    const order = await prisma.order.findFirst({
      where: {
        OR: [{ trackingToken: cleanRef }, { orderNumber: cleanRef }, { id: reference.trim() }],
      },
      include: {
        table: true,
        items: { include: { extras: true } },
        payments: true,
        statusHistory: { orderBy: { createdAt: 'asc' } },
      },
    });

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
    const { references } = req.query;
    if (!references) {
      return res.json({ success: true, data: [] });
    }

    const refList = String(references)
      .split(',')
      .map((r) => r.trim().toUpperCase())
      .filter(Boolean);

    if (refList.length === 0) {
      return res.json({ success: true, data: [] });
    }

    const orders = await prisma.order.findMany({
      where: {
        OR: [{ trackingToken: { in: refList } }, { orderNumber: { in: refList } }],
      },
      include: {
        table: true,
        items: { include: { extras: true } },
        payments: true,
      },
      orderBy: { createdAt: 'desc' },
    });

    return res.json({
      success: true,
      data: orders.map(formatOrder),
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
      include: { table: true },
    });

    if (!existing) {
      return res.status(404).json({ success: false, message: 'Order not found.' });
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

    const { updated, freedTable } = await prisma.$transaction(async (tx) => {
      const ord = await tx.order.update({
        where: { id },
        data: {
          status,
          processedById: req.user?.id || existing.processedById,
          ...timestampUpdates,
          statusHistory: {
            create: {
              fromStatus: existing.status,
              toStatus: status,
              changedById: req.user?.id || null,
              note: note || `Status changed from ${existing.status} to ${status}`,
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

      if (status === 'READY') {
        await tx.notification.createMany({
          data: [
            {
              restaurantId: ord.restaurantId,
              targetRole: 'ADMIN',
              title: `Order Ready: #${ord.orderNumber}`,
              message: `${
                ord.table ? `Table ${ord.table.tableNumber}` : ord.orderType
              } order is ready for service!`,
              type: 'ORDER_READY',
              orderId: ord.id,
            },
            {
              restaurantId: ord.restaurantId,
              targetRole: 'CASHIER',
              title: `Order Ready: #${ord.orderNumber}`,
              message: `${
                ord.table ? `Table ${ord.table.tableNumber}` : ord.orderType
              } order is ready for billing/service!`,
              type: 'ORDER_READY',
              orderId: ord.id,
            },
          ],
        });
      }

      let tbl = null;
      if (status === 'COMPLETED' && ord.tableId) {
        const activeOrdersOnTable = await tx.order.count({
          where: {
            tableId: ord.tableId,
            id: { not: ord.id },
            status: { in: ['NEW', 'ACCEPTED', 'CONFIRMED', 'PREPARING', 'READY', 'SERVED'] },
          },
        });
        if (activeOrdersOnTable === 0) {
          tbl = await tx.restaurantTable.update({
            where: { id: ord.tableId },
            data: { status: 'AVAILABLE' },
          });
        }
      }

      return { updated: ord, freedTable: tbl };
    });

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

    if (existing.status === 'COMPLETED') {
      return res.status(400).json({
        success: false,
        message: 'Completed orders cannot be cancelled directly. Process a refund instead.',
      });
    }

    const updated = await prisma.$transaction(async (tx) => {
      return tx.order.update({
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
    });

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

async function getMyOrders(req, res, next) {
  try {
    const orders = await prisma.order.findMany({
      where: { userId: req.user.id },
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
      discountAmount: z.coerce.number().min(0, 'Discount cannot be negative'),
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

    const subtotal = Number(existing.subtotal);
    const maxDiscount = subtotal + Number(existing.taxAmount) + Number(existing.serviceChargeAmount);
    const discountAmount = Math.min(Number(parsed.discountAmount), maxDiscount);
    const totalAmount = Number(
      Math.max(
        0,
        subtotal - discountAmount + Number(existing.taxAmount) + Number(existing.serviceChargeAmount)
      ).toFixed(2)
    );

    const updated = await prisma.order.update({
      where: { id },
      data: {
        discountAmount,
        discountReason: parsed.discountReason?.trim() || 'Authorized staff discount',
        totalAmount,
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
      details: { orderNumber: updated.orderNumber, discountAmount, reason: updated.discountReason },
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
  getMyOrders,
  updateOrderStatus,
  applyOrderDiscount,
  cancelOrder,
};
