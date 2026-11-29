const { z } = require('zod');
const { prisma } = require('../config/db');
const { emitOrderEvent, emitTableEvent } = require('../sockets/socketManager');
const { logAudit } = require('../utils/auditLogger');

function formatPayment(p) {
  if (!p) return null;
  return {
    ...p,
    amount: Number(p.amount),
    refundAmount: Number(p.refundAmount),
    order: p.order
      ? {
          ...p.order,
          subtotal: Number(p.order.subtotal),
          taxAmount: Number(p.order.taxAmount),
          serviceChargeAmount: Number(p.order.serviceChargeAmount),
          totalAmount: Number(p.order.totalAmount),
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

    const order = await prisma.order.findUnique({
      where: { id: parsed.orderId },
      include: { restaurant: { include: { settings: true } }, table: true },
    });

    if (!order) {
      return res.status(404).json({ success: false, message: 'Order not found.' });
    }

    if (order.paymentStatus === 'PAID') {
      return res.status(400).json({
        success: false,
        message: 'This order has already been paid in full.',
      });
    }

    const orderTotal = Number(order.totalAmount);
    const paymentAmount = parsed.amount ? Number(parsed.amount) : orderTotal;

    const configuredProvider =
      order.restaurant?.settings?.paymentProvider || process.env.PAYMENT_PROVIDER || 'SANDBOX';

    const isStaff =
      req.user && ['SUPER_ADMIN', 'ADMIN', 'CASHIER'].includes(req.user.role);

    // Online payments NEVER mark as PAID without explicit sandbox/provider confirmation
    // Cash/Counter/Manual/Card/KHQR payments only mark as PAID immediately if confirmed by authorized staff
    const isPaidNow =
      isStaff &&
      parsed.confirmImmediately === true &&
      ['CASH', 'COUNTER', 'MANUAL', 'CARD', 'KHQR'].includes(parsed.paymentMethod);

    const txRef = `TXN-${parsed.paymentMethod.slice(0, 4)}-${Date.now()}-${Math.floor(
      100 + Math.random() * 900
    )}`;

    const providerName =
      parsed.paymentMethod === 'ONLINE_SANDBOX' || parsed.paymentMethod === 'CARD'
        ? configuredProvider
        : parsed.paymentMethod === 'KHQR'
        ? 'BAKONG_KHQR'
        : 'INTERNAL';

    const { payment, updatedOrder, freedTable } = await prisma.$transaction(async (tx) => {
      const pmt = await tx.payment.create({
        data: {
          orderId: order.id,
          paymentMethod: parsed.paymentMethod,
          amount: paymentAmount,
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
                externalReference: parsed.externalReference || txRef,
                amount: paymentAmount,
                status: isPaidNow ? 'SUCCESS' : 'INITIATED',
                rawPayload: JSON.stringify({
                  initiatedBy: req.user ? req.user.email : 'CUSTOMER',
                  paymentMethod: parsed.paymentMethod,
                  provider: providerName,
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

      const shouldComplete = isPaidNow && parsed.completeOrder && order.status !== 'CANCELLED';
      const ord = await tx.order.update({
        where: { id: order.id },
        data: {
          paymentStatus: isPaidNow ? 'PAID' : 'PENDING',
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
      if (shouldComplete && ord.tableId) {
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

      return { payment: pmt, updatedOrder: ord, freedTable: tbl };
    });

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
          orderNumber: order.orderNumber,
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
