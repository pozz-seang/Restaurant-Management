const { z } = require('zod');
const { prisma } = require('../config/db');
const { emitOrderEvent, emitTableEvent } = require('../sockets/socketManager');
const { logAudit } = require('../utils/auditLogger');
const { syncTableStatusAfterRelease } = require('../utils/tableState');
const { RESTAURANT_CONFIG, usdToKhr } = require('../config/restaurantConfig');

function formatPayment(p) {
  if (!p) return null;
  const orderPayments = p.order?.payments || [];
  const orderPaidAmount = orderPayments
    .filter((item) => item.status === 'PAID')
    .reduce((sum, item) => sum + Math.max(0, Number(item.amount) - Number(item.refundAmount || 0)), 0);
  const orderTotal = p.order ? Number(p.order.totalAmount) : 0;
  const rate = p.order?.exchangeRateKhr || RESTAURANT_CONFIG.KHR_PER_USD;
  return {
    ...p,
    amount: Number(p.amount),
    amountKhr: usdToKhr(p.amount, rate),
    refundAmount: Number(p.refundAmount),
    order: p.order
      ? {
          ...p.order,
          subtotal: Number(p.order.subtotal),
          discountAmount: Number(p.order.discountAmount || 0),
          taxAmount: Number(p.order.taxAmount),
          serviceChargeAmount: Number(p.order.serviceChargeAmount),
          totalAmount: orderTotal,
          exchangeRateKhr: rate,
          totalAmountKhr: p.order.totalAmountKhr ?? usdToKhr(orderTotal, rate),
          amountPaid: Number(orderPaidAmount.toFixed(2)),
          remainingBalance: Number(Math.max(0, orderTotal - orderPaidAmount).toFixed(2)),
        }
      : undefined,
    transactions: (p.transactions || []).map((t) => ({
      ...t,
      amount: Number(t.amount),
    })),
  };
}

const createPaymentSchema = z.object({
  orderId: z.string().min(1, 'Order ID is required'),
  paymentMethod: z.enum(['CASH', 'COUNTER', 'MANUAL', 'ONLINE_SANDBOX', 'CARD', 'KHQR']),
  amount: z.coerce.number().positive().optional(),
  confirmImmediately: z.boolean().optional().default(false),
  completeOrder: z.boolean().optional().default(false),
  externalReference: z.string().optional().nullable(),
  idempotencyKey: z.string().max(128).optional().nullable(),
  notes: z.string().optional().nullable(),
});

async function getPayments(req, res, next) {
  try {
    const { status, paymentMethod, orderId } = req.query;
    const where = {};
    if (status && status !== 'ALL') where.status = status;
    if (paymentMethod && paymentMethod !== 'ALL') where.paymentMethod = paymentMethod;
    if (orderId) where.orderId = orderId;

    const payments = await prisma.payment.findMany({
      where,
      include: {
        order: { include: { table: true } },
        transactions: { orderBy: { createdAt: 'desc' } },
        processedBy: { select: { id: true, fullName: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return res.json({
      success: true,
      data: payments.map(formatPayment),
    });
  } catch (err) {
    next(err);
  }
}

async function getPaymentById(req, res, next) {
  try {
    const { id } = req.params;
    const payment = await prisma.payment.findUnique({
      where: { id },
      include: {
        order: { include: { table: true, items: true } },
        transactions: { orderBy: { createdAt: 'desc' } },
        processedBy: { select: { id: true, fullName: true, email: true } },
      },
    });

    if (!payment) {
      return res.status(404).json({ success: false, message: 'Payment record not found.' });
    }

    return res.json({
      success: true,
      data: formatPayment(payment),
    });
  } catch (err) {
    next(err);
  }
}

async function createPayment(req, res, next) {
  try {
    const parsed = createPaymentSchema.parse(req.body);
    const idempotencyKey =
      parsed.idempotencyKey?.trim() ||
      (req.headers['x-idempotency-key'] ? String(req.headers['x-idempotency-key']).trim() : null);

    const isStaff =
      req.user && ['SUPER_ADMIN', 'ADMIN', 'CASHIER'].includes(req.user.role);

    if (
      !isStaff &&
      !RESTAURANT_CONFIG.ENABLE_SANDBOX_PAYMENT &&
      ['ONLINE_SANDBOX', 'CARD'].includes(parsed.paymentMethod)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Online sandbox checkout is disabled in this environment. Please pay at the counter or with KHQR.',
      });
    }

    // Online payments NEVER mark as PAID without explicit sandbox/provider confirmation
    // Cash/Counter/Manual/Card/KHQR payments only mark as PAID immediately if confirmed by authorized staff
    const isPaidNow =
      isStaff &&
      parsed.confirmImmediately === true &&
      ['CASH', 'COUNTER', 'MANUAL', 'CARD', 'KHQR'].includes(parsed.paymentMethod);

    const { payment, updatedOrder, freedTable, configuredProvider, duplicateHit, lockedOrderNumber, paymentAmount } =
      await prisma.$transaction(async (tx) => {
        // Lock the Order row first to prevent concurrent double-charges
        await tx.$queryRaw`SELECT id FROM "orders" WHERE id = ${parsed.orderId} FOR UPDATE`;

        const order = await tx.order.findUnique({
          where: { id: parsed.orderId },
          include: {
            restaurant: { include: { settings: true } },
            table: true,
            payments: true,
          },
        });

        if (!order) {
          const err = new Error('Order not found.');
          err.statusCode = 404;
          throw err;
        }

        if (order.status === 'CANCELLED') {
          const err = new Error('Cancelled or voided orders cannot accept payments.');
          err.statusCode = 400;
          throw err;
        }

        // Check idempotency key inside lock
        if (idempotencyKey) {
          const existingTx = await tx.paymentTransaction.findFirst({
            where: {
              externalReference: idempotencyKey,
              payment: { orderId: order.id },
            },
            include: {
              payment: {
                include: {
                  order: { include: { table: true, payments: true } },
                  transactions: true,
                },
              },
            },
          });
          if (existingTx?.payment) {
            return {
              payment: existingTx.payment,
              updatedOrder: existingTx.payment.order,
              freedTable: null,
              configuredProvider:
                order.restaurant?.settings?.paymentProvider || process.env.PAYMENT_PROVIDER || 'SANDBOX',
              duplicateHit: true,
              lockedOrderNumber: order.orderNumber,
              paymentAmount: Number(existingTx.payment.amount),
            };
          }
        }

        const orderTotal = Number(order.totalAmount);
        const alreadyPaid = (order.payments || [])
          .filter((p) => p.status === 'PAID')
          .reduce((sum, p) => sum + Math.max(0, Number(p.amount) - Number(p.refundAmount || 0)), 0);
        const remainingBalance = Number(Math.max(0, orderTotal - alreadyPaid).toFixed(2));

        if (order.paymentStatus === 'PAID' || (orderTotal > 0 && remainingBalance <= 0.009)) {
          const err = new Error('This order has already been paid in full.');
          err.statusCode = 400;
          throw err;
        }

        const requestedAmount =
          parsed.amount !== undefined
            ? Number(Number(parsed.amount).toFixed(2))
            : remainingBalance > 0
            ? remainingBalance
            : orderTotal;

        if (orderTotal > 0 && requestedAmount > remainingBalance + 0.01) {
          const err = new Error(
            `Payment amount ($${requestedAmount.toFixed(2)}) exceeds remaining balance ($${remainingBalance.toFixed(2)}).`
          );
          err.statusCode = 400;
          throw err;
        }

        const provider =
          order.restaurant?.settings?.paymentProvider || process.env.PAYMENT_PROVIDER || 'SANDBOX';

        const txRef = `TXN-${parsed.paymentMethod.slice(0, 4)}-${Date.now()}-${Math.floor(
          100 + Math.random() * 900
        )}`;

        const providerName =
          parsed.paymentMethod === 'ONLINE_SANDBOX' || parsed.paymentMethod === 'CARD'
            ? provider
            : parsed.paymentMethod === 'KHQR'
            ? 'BAKONG_KHQR'
            : 'INTERNAL';

        const pmt = await tx.payment.create({
          data: {
            orderId: order.id,
            paymentMethod: parsed.paymentMethod,
            amount: requestedAmount,
            status: isPaidNow ? 'PAID' : 'PENDING',
            refundStatus: 'NONE',
            transactionRef: txRef,
            provider: providerName,
            paidAt: isPaidNow ? new Date() : null,
            processedById: req.user?.id || null,
            notes: parsed.notes || null,
            transactions: {
              create: [
                {
                  transactionType: isPaidNow ? 'MANUAL_CONFIRM' : 'CHARGE',
                  provider: providerName,
                  externalReference: idempotencyKey || parsed.externalReference || txRef,
                  amount: requestedAmount,
                  status: isPaidNow ? 'SUCCESS' : 'INITIATED',
                  rawPayload: JSON.stringify({
                    initiatedBy: req.user ? req.user.email : 'CUSTOMER',
                    paymentMethod: parsed.paymentMethod,
                    provider: providerName,
                    idempotencyKey: idempotencyKey || null,
                  }),
                },
              ],
            },
          },
          include: {
            order: { include: { payments: true } },
            transactions: true,
          },
        });

        const totalPaidAfter = isPaidNow ? alreadyPaid + requestedAmount : alreadyPaid;
        const isSettledInFull = isPaidNow && totalPaidAfter + 0.01 >= orderTotal;
        const nextOrderPaymentStatus = isSettledInFull
          ? 'PAID'
          : isPaidNow && totalPaidAfter > 0
          ? 'PARTIAL'
          : order.paymentStatus === 'PARTIAL'
          ? 'PARTIAL'
          : 'PENDING';

        const shouldComplete =
          isPaidNow && isSettledInFull && parsed.completeOrder && order.status !== 'CANCELLED';

        const ord = await tx.order.update({
          where: { id: order.id },
          data: {
            paymentStatus: nextOrderPaymentStatus,
            ...(shouldComplete && {
              status: 'COMPLETED',
              completedAt: new Date(),
              processedById: req.user?.id || order.processedById,
              statusHistory: {
                create: {
                  fromStatus: order.status,
                  toStatus: 'COMPLETED',
                  changedById: req.user?.id || null,
                  note: `Payment received via ${parsed.paymentMethod} (${txRef})`,
                },
              },
            }),
          },
          include: { table: true, items: { include: { extras: true } }, payments: true },
        });

        let tbl = null;
        if ((shouldComplete || isSettledInFull) && ord.tableId && ord.status === 'COMPLETED') {
          tbl = await syncTableStatusAfterRelease(tx, ord.tableId, { excludeOrderId: ord.id });
        }

        return {
          payment: pmt,
          updatedOrder: ord,
          freedTable: tbl,
          configuredProvider: provider,
          duplicateHit: false,
          lockedOrderNumber: order.orderNumber,
          paymentAmount: requestedAmount,
        };
      });

    if (duplicateHit) {
      return res.status(200).json({
        success: true,
        message: 'Duplicate payment request ignored — existing payment returned.',
        data: formatPayment(payment),
      });
    }

    if (freedTable) {
      emitTableEvent('table:updated', freedTable);
    }

    emitOrderEvent('payment:updated', {
      payment: formatPayment(payment),
      order: updatedOrder,
    });
    if (updatedOrder.status === 'COMPLETED') {
      emitOrderEvent('order:updated', updatedOrder);
    }

    if (req.user) {
      await logAudit({
        userId: req.user.id,
        action: isPaidNow ? 'PROCESS_PAYMENT' : 'INITIATE_PAYMENT',
        entityType: 'Payment',
        entityId: payment.id,
        details: {
          orderNumber: lockedOrderNumber,
          method: payment.paymentMethod,
          amount: paymentAmount,
          status: payment.status,
        },
        ipAddress: req.ip,
      });
    }

    return res.status(201).json({
      success: true,
      message: isPaidNow
        ? 'Payment confirmed and recorded successfully.'
        : 'Payment initiated and awaiting confirmation.',
      data: {
        ...formatPayment(payment),
        sandboxSession:
          parsed.paymentMethod === 'ONLINE_SANDBOX' || parsed.paymentMethod === 'CARD'
            ? {
                provider: configuredProvider,
                paymentId: payment.id,
                transactionRef: payment.transactionRef,
                confirmationToken: `SBX-CONFIRM-${payment.id.slice(0, 8).toUpperCase()}`,
                requiresProviderConfirmation: true,
                sandboxMode: RESTAURANT_CONFIG.ENABLE_SANDBOX_PAYMENT,
              }
            : null,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function confirmPayment(req, res, next) {
  try {
    const { id } = req.params;
    const schema = z.object({
      outcome: z.enum(['SUCCESS', 'FAILED']).default('SUCCESS'),
      externalReference: z.string().optional().nullable(),
      providerConfirmationToken: z.string().optional().nullable(),
      notes: z.string().optional().nullable(),
    });

    const parsed = schema.parse(req.body);
    const payment = await prisma.payment.findUnique({
      where: { id },
      include: { order: true },
    });

    if (!payment) {
      return res.status(404).json({ success: false, message: 'Payment record not found.' });
    }

    if (payment.order?.status === 'CANCELLED') {
      return res.status(400).json({
        success: false,
        message: 'Cannot confirm payment for a cancelled or voided order.',
      });
    }

    if (payment.status === 'PAID') {
      return res.status(400).json({
        success: false,
        message: 'Payment is already confirmed as PAID.',
      });
    }

    // For online sandbox payments confirmed by customer/webhook without staff role,
    // verify the sandbox provider confirmation token
    const isStaff =
      req.user && ['SUPER_ADMIN', 'ADMIN', 'CASHIER'].includes(req.user.role);

    if (
      !isStaff &&
      !RESTAURANT_CONFIG.ENABLE_SANDBOX_PAYMENT &&
      ['ONLINE_SANDBOX', 'CARD'].includes(parsed.paymentMethod)
    ) {
      return res.status(400).json({
        success: false,
        message: 'Online sandbox checkout is disabled in this environment. Please pay at the counter or with KHQR.',
      });
    }

    if (!isStaff) {
      const expectedToken = `SBX-CONFIRM-${payment.id.slice(0, 8).toUpperCase()}`;
      if (parsed.providerConfirmationToken !== expectedToken) {
        return res.status(403).json({
          success: false,
          message: 'Missing or invalid payment provider confirmation token.',
        });
      }
    }

    const newStatus = parsed.outcome === 'SUCCESS' ? 'PAID' : 'FAILED';

    const updatedPayment = await prisma.payment.update({
      where: { id },
      data: {
        status: newStatus,
        paidAt: newStatus === 'PAID' ? new Date() : null,
        processedById: req.user?.id || payment.processedById,
        ...(parsed.notes && { notes: parsed.notes }),
        transactions: {
          create: [
            {
              transactionType: isStaff ? 'MANUAL_CONFIRM' : 'WEBHOOK_CONFIRM',
              provider: payment.provider,
              externalReference: parsed.externalReference || payment.transactionRef,
              amount: payment.amount,
              status: parsed.outcome,
              rawPayload: JSON.stringify({
                confirmedAt: new Date().toISOString(),
                outcome: parsed.outcome,
                confirmedBy: req.user ? req.user.email : 'SANDBOX_PROVIDER_WEBHOOK',
              }),
            },
          ],
        },
      },
      include: {
        order: true,
        transactions: true,
      },
    });

    await prisma.order.update({
      where: { id: payment.orderId },
      data: {
        paymentStatus: newStatus === 'PAID' ? 'PAID' : 'FAILED',
      },
    });

    const updatedOrder = await prisma.order.findUnique({
      where: { id: payment.orderId },
      include: { table: true, items: { include: { extras: true } }, payments: true },
    });

    emitOrderEvent('payment:updated', {
      payment: formatPayment(updatedPayment),
      order: updatedOrder,
    });

    await logAudit({
      userId: req.user?.id,
      action: newStatus === 'PAID' ? 'CONFIRM_PAYMENT' : 'FAIL_PAYMENT',
      entityType: 'Payment',
      entityId: updatedPayment.id,
      details: {
        transactionRef: updatedPayment.transactionRef,
        status: newStatus,
      },
      ipAddress: req.ip,
    });

    return res.json({
      success: true,
      message:
        newStatus === 'PAID'
          ? 'Payment confirmed by provider successfully.'
          : 'Payment marked as failed.',
      data: formatPayment(updatedPayment),
    });
  } catch (err) {
    next(err);
  }
}

async function refundPayment(req, res, next) {
  try {
    const { id } = req.params;
    const schema = z.object({
      refundAmount: z.coerce.number().positive().optional(),
      reason: z.string().min(2, 'Refund reason is required'),
    });

    const parsed = schema.parse(req.body);
    const payment = await prisma.payment.findUnique({
      where: { id },
      include: { order: true },
    });

    if (!payment) {
      return res.status(404).json({ success: false, message: 'Payment not found.' });
    }

    if (payment.status !== 'PAID') {
      return res.status(400).json({
        success: false,
        message: 'Only PAID payments can be refunded.',
      });
    }

    const paidAmount = Number(payment.amount);
    const refundAmt = parsed.refundAmount ? Number(parsed.refundAmount) : paidAmount;

    if (refundAmt > paidAmount) {
      return res.status(400).json({
        success: false,
        message: 'Refund amount cannot exceed original paid amount.',
      });
    }

    const isFullRefund = Math.abs(refundAmt - paidAmount) < 0.01;

    const updatedPayment = await prisma.payment.update({
      where: { id },
      data: {
        status: isFullRefund ? 'REFUNDED' : 'PAID',
        refundStatus: isFullRefund ? 'REFUNDED' : 'PARTIAL',
        refundAmount: refundAmt,
        refundReason: parsed.reason,
        transactions: {
          create: [
            {
              transactionType: 'REFUND',
              provider: payment.provider,
              externalReference: `REF-${payment.transactionRef}`,
              amount: refundAmt,
              status: 'SUCCESS',
              rawPayload: JSON.stringify({
                reason: parsed.reason,
                refundedBy: req.user?.email,
              }),
            },
          ],
        },
      },
      include: {
        order: true,
        transactions: true,
      },
    });

    if (isFullRefund) {
      await prisma.order.update({
        where: { id: payment.orderId },
        data: { paymentStatus: 'REFUNDED' },
      });
    }

    await logAudit({
      userId: req.user?.id,
      action: 'REFUND_PAYMENT',
      entityType: 'Payment',
      entityId: updatedPayment.id,
      details: {
        transactionRef: updatedPayment.transactionRef,
        refundAmount: refundAmt,
        reason: parsed.reason,
      },
      ipAddress: req.ip,
    });

    return res.json({
      success: true,
      message: 'Payment refunded successfully',
      data: formatPayment(updatedPayment),
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getPayments,
  getPaymentById,
  createPayment,
  confirmPayment,
  refundPayment,
};
