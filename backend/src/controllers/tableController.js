const { z } = require('zod');
const { prisma } = require('../config/db');
const { emitTableEvent } = require('../sockets/socketManager');
const { logAudit } = require('../utils/auditLogger');
const {
  generateSecureToken,
  getLocalLanIp,
  resolveLanTargetUrl,
  buildTableTargetUrl,
} = require('./qrCodeController');

const tableSchema = z.object({
  tableNumber: z.string().min(1, 'Table number is required'),
  name: z.string().min(1, 'Table name is required'),
  capacity: z.coerce.number().int().positive().default(4),
  floorZone: z.string().default('Main Dining'),
  status: z.enum(['AVAILABLE', 'OCCUPIED', 'RESERVED', 'CLEANING']).optional().default('AVAILABLE'),
  isActive: z.boolean().optional().default(true),
  autoGenerateQr: z.boolean().optional().default(true),
  frontendBaseUrl: z.string().optional(),
});

async function getTables(req, res, next) {
  try {
    const includeInactive = req.query.includeInactive !== 'false';
    const tables = await prisma.restaurantTable.findMany({
      where: includeInactive ? {} : { isActive: true },
      include: {
        qrCodes: true,
        orders: {
          where: {
            status: { in: ['NEW', 'ACCEPTED', 'CONFIRMED', 'PREPARING', 'READY', 'SERVED'] },
          },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        reservations: {
          where: { status: 'CONFIRMED' },
          orderBy: { reservationTime: 'asc' },
          take: 3,
        },
      },
      orderBy: { tableNumber: 'asc' },
    });

    return res.json({
      success: true,
      data: tables.map((t) => ({
        ...t,
        activeOrder: t.orders[0]
          ? {
              ...t.orders[0],
              totalAmount: Number(t.orders[0].totalAmount),
            }
          : null,
      })),
    });
  } catch (err) {
    next(err);
  }
}

async function createTable(req, res, next) {
  try {
    const parsed = tableSchema.parse(req.body);
    const restaurant = await prisma.restaurant.findFirst();
    if (!restaurant) {
      return res.status(400).json({ success: false, message: 'Restaurant not initialized.' });
    }

    const tableNumber = parsed.tableNumber.trim().toUpperCase();
    const existing = await prisma.restaurantTable.findUnique({
      where: {
        restaurantId_tableNumber: {
          restaurantId: restaurant.id,
          tableNumber,
        },
      },
    });

    if (existing) {
      return res.status(409).json({
        success: false,
        message: `Table ${tableNumber} already exists.`,
      });
    }

    const tableToken = generateSecureToken('TBL');

    const fullTable = await prisma.$transaction(async (tx) => {
      const table = await tx.restaurantTable.create({
        data: {
          restaurantId: restaurant.id,
          tableNumber,
          name: parsed.name.trim(),
          tableToken,
          capacity: parsed.capacity,
          floorZone: parsed.floorZone,
          status: parsed.status,
          isActive: parsed.isActive,
        },
      });

      if (parsed.autoGenerateQr !== false) {
        const lanIp = getLocalLanIp();
        const baseUrl = resolveLanTargetUrl(
          parsed.frontendBaseUrl || process.env.FRONTEND_URL || `http://${lanIp}:5173`
        );
        const code = generateSecureToken(`QR-${tableNumber}`);
        await tx.qrCode.create({
          data: {
            restaurantId: restaurant.id,
            tableId: table.id,
            code,
            label: `${tableNumber} - ${table.name}`,
            type: 'TABLE',
            targetUrl: buildTableTargetUrl(baseUrl, tableToken, code),
            isActive: true,
          },
        });
      }

      return tx.restaurantTable.findUnique({
        where: { id: table.id },
        include: { qrCodes: true },
      });
    });

    emitTableEvent('table:updated', fullTable);

    await logAudit({
      userId: req.user?.id,
      action: 'CREATE_TABLE',
      entityType: 'RestaurantTable',
      entityId: fullTable.id,
      details: { tableNumber: fullTable.tableNumber, capacity: fullTable.capacity },
      ipAddress: req.ip,
    });

    return res.status(201).json({
      success: true,
      message: 'Table created successfully',
      data: fullTable,
    });
  } catch (err) {
    next(err);
  }
}

async function updateTable(req, res, next) {
  try {
    const { id } = req.params;
    const { tableNumber, name, capacity, floorZone, status, isActive } = req.body;

    const existing = await prisma.restaurantTable.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Table not found.' });
    }

    const updated = await prisma.restaurantTable.update({
      where: { id },
      data: {
        ...(tableNumber !== undefined && { tableNumber: tableNumber.trim().toUpperCase() }),
        ...(name !== undefined && { name: name.trim() }),
        ...(capacity !== undefined && { capacity: Number(capacity) }),
        ...(floorZone !== undefined && { floorZone }),
        ...(status !== undefined && { status }),
        ...(isActive !== undefined && { isActive: Boolean(isActive) }),
        ...(!existing.tableToken && { tableToken: generateSecureToken('TBL') }),
      },
      include: { qrCodes: true },
    });

    emitTableEvent('table:updated', updated);

    await logAudit({
      userId: req.user?.id,
      action: 'UPDATE_TABLE',
      entityType: 'RestaurantTable',
      entityId: updated.id,
      details: { tableNumber: updated.tableNumber, status: updated.status, isActive: updated.isActive },
      ipAddress: req.ip,
    });

    return res.json({
      success: true,
      message: 'Table updated successfully',
      data: updated,
    });
  } catch (err) {
    next(err);
  }
}

async function deleteTable(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await prisma.restaurantTable.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Table not found.' });
    }

    await prisma.$transaction(async (tx) => {
      await tx.qrCode.deleteMany({ where: { tableId: id } });
      await tx.restaurantTable.delete({ where: { id } });
    });

    emitTableEvent('table:deleted', { id });

    await logAudit({
      userId: req.user?.id,
      action: 'DELETE_TABLE',
      entityType: 'RestaurantTable',
      entityId: id,
      details: { tableNumber: existing.tableNumber },
      ipAddress: req.ip,
    });

    return res.json({
      success: true,
      message: 'Table deleted successfully',
    });
  } catch (err) {
    next(err);
  }
}

async function getReservations(_req, res, next) {
  try {
    const reservations = await prisma.reservation.findMany({
      include: { table: true },
      orderBy: { reservationTime: 'asc' },
    });
    return res.json({ success: true, data: reservations });
  } catch (err) {
    next(err);
  }
}

async function createReservation(req, res, next) {
  try {
    const schema = z.object({
      tableId: z.string().optional().nullable(),
      customerName: z.string().min(1),
      customerPhone: z.string().min(4),
      customerEmail: z.string().optional().nullable(),
      guestCount: z.coerce.number().int().positive().default(2),
      reservationTime: z.string().min(1),
      notes: z.string().optional().nullable(),
    });

    const parsed = schema.parse(req.body);
    const restaurant = await prisma.restaurant.findFirst();

    let resolvedTableId = parsed.tableId || null;
    if (!resolvedTableId) {
      const candidate =
        (await prisma.restaurantTable.findFirst({
          where: {
            restaurantId: restaurant.id,
            isActive: true,
            status: 'AVAILABLE',
            capacity: { gte: parsed.guestCount },
          },
          orderBy: { capacity: 'asc' },
        })) ||
        (await prisma.restaurantTable.findFirst({
          where: { restaurantId: restaurant.id, isActive: true, status: 'AVAILABLE' },
          orderBy: { capacity: 'desc' },
        })) ||
        (await prisma.restaurantTable.findFirst({
          where: { restaurantId: restaurant.id, isActive: true },
          orderBy: { capacity: 'desc' },
        }));

      if (!candidate) {
        return res.status(400).json({
          success: false,
          message: 'No active tables are available for reservation.',
        });
      }
      resolvedTableId = candidate.id;
    }

    const reservation = await prisma.$transaction(async (tx) => {
      const created = await tx.reservation.create({
        data: {
          restaurantId: restaurant.id,
          tableId: resolvedTableId,
          customerName: parsed.customerName,
          customerPhone: parsed.customerPhone,
          customerEmail: parsed.customerEmail || null,
          guestCount: parsed.guestCount,
          reservationTime: new Date(parsed.reservationTime),
          status: 'CONFIRMED',
          notes: parsed.notes || null,
        },
        include: { table: true },
      });

      await tx.restaurantTable.update({
        where: { id: resolvedTableId },
        data: { status: 'RESERVED' },
      });

      return created;
    });

    return res.status(201).json({
      success: true,
      message: 'Reservation created successfully',
      data: reservation,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getTables,
  createTable,
  updateTable,
  deleteTable,
  getReservations,
  createReservation,
};
