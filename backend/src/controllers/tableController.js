const crypto = require('crypto');
const { z } = require('zod');
const { prisma } = require('../config/db');
const {
  emitTableEvent,
  emitReservationEvent,
  emitNotificationToRoles,
} = require('../sockets/socketManager');
const { logAudit } = require('../utils/auditLogger');
const {
  generateSecureToken,
  getLocalLanIp,
  resolveLanTargetUrl,
  buildTableTargetUrl,
} = require('./qrCodeController');
const {
  getPhnomPenhDateKey,
  getPhnomPenhDayBounds,
  formatPhnomPenhDateTime,
} = require('../utils/timezone');
const { syncTableStatusAfterRelease } = require('../utils/tableState');
const {
  validateCambodianPhone,
  validateReservationWithinOperatingHours,
} = require('../utils/validation');

const VALID_TABLE_SHAPES = ['ROUND', 'SQUARE', 'RECTANGLE', 'VIP_BOOTH'];
const VALID_TABLE_STATUSES = ['AVAILABLE', 'OCCUPIED', 'RESERVED', 'CLEANING', 'UNAVAILABLE'];
const VALID_RESERVATION_STATUSES = ['CONFIRMED', 'ARRIVED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'];
const ACTIVE_RESERVATION_STATUSES = ['CONFIRMED', 'ARRIVED'];

const tableSchema = z.object({
  tableNumber: z.string().min(1, 'Table number is required'),
  name: z.string().min(1, 'Table name is required'),
  capacity: z.coerce.number().int().positive().default(4),
  floorZone: z.string().default('Main Hall'),
  tableShape: z.enum(VALID_TABLE_SHAPES).optional().default('RECTANGLE'),
  posX: z.coerce.number().int().optional().default(0),
  posY: z.coerce.number().int().optional().default(0),
  status: z.enum(VALID_TABLE_STATUSES).optional().default('AVAILABLE'),
  isActive: z.boolean().optional().default(true),
  autoGenerateQr: z.boolean().optional().default(true),
  frontendBaseUrl: z.string().optional(),
});

function generateReservationNumber() {
  const datePart = getPhnomPenhDateKey().replace(/-/g, '');
  const randPart = crypto.randomBytes(2).toString('hex').toUpperCase();
  const numPart = Math.floor(100 + Math.random() * 900);
  return `RES-${datePart}-${randPart}${numPart}`;
}

function parseReservationStart(input) {
  if (input.reservationTime) {
    const raw = String(input.reservationTime).trim();
    // If client passes naive YYYY-MM-DDTHH:mm without timezone, interpret in Asia/Phnom_Penh (+07:00)
    const normalized =
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(raw) ? `${raw}+07:00` : raw;
    const dt = new Date(normalized);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  if (input.date && input.time) {
    const timePart = input.time.length === 5 ? `${input.time}:00` : input.time;
    const dt = new Date(`${input.date}T${timePart}+07:00`);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  return null;
}

function doesReservationOverlap(existingRes, reqStart, reqEnd, defaultDuration, defaultBuffer) {
  const rStart = new Date(existingRes.reservationTime);
  const rDuration = existingRes.durationMinutes || defaultDuration;
  const rBuffer = existingRes.bufferMinutes ?? defaultBuffer;
  const rEnd = existingRes.endTime
    ? new Date(existingRes.endTime)
    : new Date(rStart.getTime() + rDuration * 60000);

  const blockedStart = new Date(rStart.getTime() - rBuffer * 60000);
  const blockedEnd = new Date(rEnd.getTime() + rBuffer * 60000);

  return blockedStart < reqEnd && blockedEnd > reqStart;
}

async function getTables(req, res, next) {
  try {
    const includeInactive = req.query.includeInactive !== 'false';
    const isStaff =
      req.user && ['SUPER_ADMIN', 'ADMIN', 'CASHIER'].includes(req.user.role);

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
          where: { status: { in: ACTIVE_RESERVATION_STATUSES } },
          orderBy: { reservationTime: 'asc' },
          take: 5,
        },
      },
      orderBy: { tableNumber: 'asc' },
    });

    return res.json({
      success: true,
      data: tables.map((t) => ({
        ...t,
        status: !t.isActive ? 'UNAVAILABLE' : t.status,
        activeOrder:
          isStaff && t.orders[0]
            ? {
                ...t.orders[0],
                totalAmount: Number(t.orders[0].totalAmount),
              }
            : null,
        orders: undefined,
        // Never leak customer PII in public table listings
        reservations: isStaff
          ? t.reservations
          : t.reservations.map((r) => ({
              id: r.id,
              reservationTime: r.reservationTime,
              endTime: r.endTime,
              durationMinutes: r.durationMinutes,
              bufferMinutes: r.bufferMinutes,
              status: r.status,
            })),
      })),
    });
  } catch (err) {
    next(err);
  }
}

async function getTableAvailability(req, res, next) {
  try {
    const { date, time, reservationTime, guests, durationMinutes } = req.query;
    const guestCount = Math.max(1, Number(guests) || 2);

    const restaurant = await prisma.restaurant.findFirst({
      include: { settings: true },
    });
    if (!restaurant) {
      return res.status(400).json({ success: false, message: 'Restaurant not initialized.' });
    }

    const defaultDuration = restaurant.settings?.defaultReservationDuration || 90;
    const defaultBuffer = restaurant.settings?.reservationBufferMinutes ?? 15;
    const reqDuration = Math.max(30, Number(durationMinutes) || defaultDuration);

    let reqStart = parseReservationStart({ date, time, reservationTime });
    if (!reqStart) {
      reqStart = new Date(Date.now() + 3600000);
    }
    const reqEnd = new Date(reqStart.getTime() + reqDuration * 60000);

    // Check window +/- 12 hours around requested time for active reservations
    const windowStart = new Date(reqStart.getTime() - 12 * 3600000);
    const windowEnd = new Date(reqEnd.getTime() + 12 * 3600000);

    const [tables, activeReservations] = await Promise.all([
      prisma.restaurantTable.findMany({
        where: { restaurantId: restaurant.id },
        include: {
          orders: {
            where: {
              status: { in: ['NEW', 'ACCEPTED', 'CONFIRMED', 'PREPARING', 'READY', 'SERVED'] },
            },
            take: 1,
          },
        },
        orderBy: [{ floorZone: 'asc' }, { tableNumber: 'asc' }],
      }),
      prisma.reservation.findMany({
        where: {
          restaurantId: restaurant.id,
          status: { in: ACTIVE_RESERVATION_STATUSES },
          reservationTime: { gte: windowStart, lte: windowEnd },
        },
        select: {
          id: true,
          tableId: true,
          reservationTime: true,
          endTime: true,
          durationMinutes: true,
          bufferMinutes: true,
          status: true,
        },
      }),
    ]);

    const now = Date.now();
    const isNearCurrentTime = Math.abs(reqStart.getTime() - now) <= 45 * 60000;

    const availability = tables.map((t) => {
      const tableReservations = activeReservations.filter((r) => r.tableId === t.id);
      const conflictingRes = tableReservations.find((r) =>
        doesReservationOverlap(r, reqStart, reqEnd, defaultDuration, defaultBuffer)
      );

      let bookingStatus = 'AVAILABLE';
      let unavailableReason = null;

      if (!t.isActive || t.status === 'UNAVAILABLE') {
        bookingStatus = 'UNAVAILABLE';
        unavailableReason = 'Table is currently closed';
      } else if (isNearCurrentTime && t.status === 'CLEANING') {
        bookingStatus = 'UNAVAILABLE';
        unavailableReason = 'Table is being prepared';
      } else if (isNearCurrentTime && (t.status === 'OCCUPIED' || t.orders.length > 0)) {
        bookingStatus = 'OCCUPIED';
        unavailableReason = 'Currently occupied by dining guests';
      } else if (conflictingRes) {
        bookingStatus = conflictingRes.status === 'ARRIVED' ? 'OCCUPIED' : 'RESERVED';
        unavailableReason = 'Reserved for an overlapping time slot';
      } else if (t.capacity < guestCount) {
        bookingStatus = 'UNAVAILABLE';
        unavailableReason = `Seats ${t.capacity} (need ${guestCount})`;
      }

      return {
        id: t.id,
        tableNumber: t.tableNumber,
        name: t.name,
        capacity: t.capacity,
        floorZone: t.floorZone,
        tableShape: t.tableShape || 'RECTANGLE',
        posX: t.posX || 0,
        posY: t.posY || 0,
        currentStatus: t.status,
        isActive: t.isActive,
        bookingStatus,
        isBookable: bookingStatus === 'AVAILABLE',
        unavailableReason,
      };
    });

    return res.json({
      success: true,
      data: {
        requestedStart: reqStart.toISOString(),
        requestedEnd: reqEnd.toISOString(),
        durationMinutes: reqDuration,
        bufferMinutes: defaultBuffer,
        guestCount,
        tables: availability,
      },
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
          tableShape: parsed.tableShape,
          posX: parsed.posX,
          posY: parsed.posY,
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
    const { tableNumber, name, capacity, floorZone, tableShape, posX, posY, status, isActive } =
      req.body;

    const existing = await prisma.restaurantTable.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Table not found.' });
    }

    const nextIsActive = isActive !== undefined ? Boolean(isActive) : existing.isActive;
    let resolvedStatus =
      status !== undefined && VALID_TABLE_STATUSES.includes(status) ? status : existing.status;

    if (!nextIsActive) {
      resolvedStatus = 'UNAVAILABLE';
    } else if (isActive === true && status === undefined && existing.status === 'UNAVAILABLE') {
      resolvedStatus = 'AVAILABLE';
    }

    const updated = await prisma.restaurantTable.update({
      where: { id },
      data: {
        ...(tableNumber !== undefined && { tableNumber: tableNumber.trim().toUpperCase() }),
        ...(name !== undefined && { name: name.trim() }),
        ...(capacity !== undefined && { capacity: Number(capacity) }),
        ...(floorZone !== undefined && { floorZone }),
        ...(tableShape !== undefined && VALID_TABLE_SHAPES.includes(tableShape) && { tableShape }),
        ...(posX !== undefined && { posX: Number(posX) }),
        ...(posY !== undefined && { posY: Number(posY) }),
        status: resolvedStatus,
        isActive: nextIsActive,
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

async function getReservations(req, res, next) {
  try {
    const { search, date, status, tableId } = req.query;
    const where = {};

    if (status && status !== 'ALL') {
      where.status = status;
    }
    if (tableId && tableId !== 'ALL') {
      where.tableId = tableId;
    }
    if (date) {
      try {
        const { start, end } = getPhnomPenhDayBounds(date);
        where.reservationTime = { gte: start, lte: end };
      } catch (_) {
        // Ignore malformed date filter cleanly
      }
    }
    if (search && search.trim()) {
      const q = search.trim();
      where.OR = [
        { customerName: { contains: q, mode: 'insensitive' } },
        { customerPhone: { contains: q, mode: 'insensitive' } },
        { reservationNumber: { contains: q, mode: 'insensitive' } },
      ];
    }

    const reservations = await prisma.reservation.findMany({
      where,
      include: { table: true },
      orderBy: [{ reservationTime: 'asc' }, { createdAt: 'desc' }],
    });
    return res.json({ success: true, data: reservations });
  } catch (err) {
    next(err);
  }
}

async function getMyReservations(req, res, next) {
  try {
    const reservations = await prisma.reservation.findMany({
      where: { userId: req.user.id },
      include: { table: true },
      orderBy: { reservationTime: 'desc' },
    });
    return res.json({ success: true, data: reservations });
  } catch (err) {
    next(err);
  }
}

async function lookupReservation(req, res, next) {
  try {
    const { reservationNumber } = req.params;
    const { phone } = req.query;
    const cleanNum = String(reservationNumber || '').trim().toUpperCase();

    const reservation = await prisma.reservation.findUnique({
      where: { reservationNumber: cleanNum },
      include: { table: true },
    });

    if (!reservation) {
      return res.status(404).json({ success: false, message: 'Reservation not found.' });
    }

    const isStaff =
      req.user && ['SUPER_ADMIN', 'ADMIN', 'CASHIER'].includes(req.user.role);
    const isOwner = req.user && reservation.userId && reservation.userId === req.user.id;
    const phoneMatches =
      phone &&
      reservation.customerPhone.replace(/\D/g, '').endsWith(String(phone).replace(/\D/g, '').slice(-6));

    if (!isStaff && !isOwner && !phoneMatches) {
      return res.status(403).json({
        success: false,
        message: 'Please provide the phone number used for this reservation to view details.',
      });
    }

    return res.json({ success: true, data: reservation });
  } catch (err) {
    next(err);
  }
}

async function getReservationById(req, res, next) {
  try {
    const { id } = req.params;
    const reservation = await prisma.reservation.findUnique({
      where: { id },
      include: { table: true },
    });

    if (!reservation) {
      return res.status(404).json({ success: false, message: 'Reservation not found.' });
    }

    const isStaff =
      req.user && ['SUPER_ADMIN', 'ADMIN', 'CASHIER'].includes(req.user.role);
    const isOwner = req.user && reservation.userId && reservation.userId === req.user.id;
    if (!isStaff && !isOwner) {
      return res.status(403).json({ success: false, message: 'Access denied.' });
    }

    return res.json({ success: true, data: reservation });
  } catch (err) {
    next(err);
  }
}

async function createReservation(req, res, next) {
  try {
    const schema = z.object({
      tableId: z.string().optional().nullable(),
      customerName: z.string().trim().min(2, 'Customer name is required'),
      customerPhone: z.string().trim().min(4, 'Valid phone number is required'),
      customerEmail: z.string().email().optional().nullable().or(z.literal('')),
      guestCount: z.coerce.number().int().min(1).max(30).default(2),
      reservationTime: z.string().optional().nullable(),
      date: z.string().optional().nullable(),
      time: z.string().optional().nullable(),
      durationMinutes: z.coerce.number().int().min(30).max(360).optional(),
      notes: z.string().max(500).optional().nullable(),
    });

    const parsed = schema.parse(req.body);
    const phoneCheck = validateCambodianPhone(parsed.customerPhone, { required: true });
    if (!phoneCheck.valid) {
      return res.status(400).json({
        success: false,
        message: phoneCheck.error,
      });
    }

    const reqStart = parseReservationStart(parsed);
    if (!reqStart) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid reservation date and arrival time.',
      });
    }

    // Reject reservations more than 15 minutes in the past
    if (reqStart.getTime() < Date.now() - 15 * 60000) {
      return res.status(400).json({
        success: false,
        message: 'Reservation date and time must be in the future.',
      });
    }

    const restaurant = await prisma.restaurant.findFirst({
      include: { settings: true },
    });
    if (!restaurant) {
      return res.status(400).json({ success: false, message: 'Restaurant is not configured.' });
    }

    const durationMinutes =
      parsed.durationMinutes || restaurant.settings?.defaultReservationDuration || 90;

    const hoursCheck = validateReservationWithinOperatingHours(reqStart, durationMinutes);
    if (!hoursCheck.valid) {
      return res.status(400).json({
        success: false,
        message: hoursCheck.message,
      });
    }

    const bufferMinutes = restaurant.settings?.reservationBufferMinutes ?? 15;
    const reqEnd = new Date(reqStart.getTime() + durationMinutes * 60000);
    const isNearCurrentTime = Math.abs(reqStart.getTime() - Date.now()) <= 45 * 60000;

    // Step 1: Transaction with row-level lock (FOR UPDATE) to prevent concurrent double-bookings
    const reservation = await prisma.$transaction(async (tx) => {
      let candidateTable = null;

      if (parsed.tableId) {
        // Lock the specific table row in PostgreSQL / PGlite
        await tx.$queryRaw`SELECT id FROM "restaurant_tables" WHERE id = ${parsed.tableId} FOR UPDATE`;
        candidateTable = await tx.restaurantTable.findUnique({
          where: { id: parsed.tableId },
          include: {
            orders: {
              where: {
                status: { in: ['NEW', 'ACCEPTED', 'CONFIRMED', 'PREPARING', 'READY', 'SERVED'] },
              },
              take: 1,
            },
          },
        });

        if (!candidateTable) {
          const err = new Error('Selected table was not found.');
          err.statusCode = 404;
          throw err;
        }
        if (!candidateTable.isActive || candidateTable.status === 'UNAVAILABLE') {
          const err = new Error(`Table ${candidateTable.tableNumber} is currently unavailable for booking.`);
          err.statusCode = 409;
          throw err;
        }
        if (candidateTable.capacity < parsed.guestCount) {
          const err = new Error(
            `Table ${candidateTable.tableNumber} accommodates up to ${candidateTable.capacity} guests. Please select a larger table.`
          );
          err.statusCode = 400;
          throw err;
        }
        if (
          isNearCurrentTime &&
          (candidateTable.status === 'OCCUPIED' ||
            candidateTable.status === 'CLEANING' ||
            candidateTable.orders.length > 0)
        ) {
          const err = new Error(
            `Table ${candidateTable.tableNumber} is currently occupied right now. Please choose another table or a later time.`
          );
          err.statusCode = 409;
          throw err;
        }

        const existingForTable = await tx.reservation.findMany({
          where: {
            tableId: candidateTable.id,
            status: { in: ACTIVE_RESERVATION_STATUSES },
            reservationTime: {
              gte: new Date(reqStart.getTime() - 12 * 3600000),
              lte: new Date(reqEnd.getTime() + 12 * 3600000),
            },
          },
        });

        const hasConflict = existingForTable.some((r) =>
          doesReservationOverlap(r, reqStart, reqEnd, durationMinutes, bufferMinutes)
        );
        if (hasConflict) {
          const err = new Error(
            `Table ${candidateTable.tableNumber} is already reserved around this time. Please choose another table or time slot.`
          );
          err.statusCode = 409;
          throw err;
        }
      } else {
        // Auto-assign best-fit available table (locking restaurant tables)
        await tx.$queryRaw`SELECT id FROM "restaurant_tables" WHERE restaurant_id = ${restaurant.id} FOR UPDATE`;
        const allTables = await tx.restaurantTable.findMany({
          where: {
            restaurantId: restaurant.id,
            isActive: true,
            status: { not: 'UNAVAILABLE' },
            capacity: { gte: parsed.guestCount },
          },
          include: {
            orders: {
              where: {
                status: { in: ['NEW', 'ACCEPTED', 'CONFIRMED', 'PREPARING', 'READY', 'SERVED'] },
              },
              take: 1,
            },
          },
          orderBy: { capacity: 'asc' },
        });

        const windowReservations = await tx.reservation.findMany({
          where: {
            restaurantId: restaurant.id,
            status: { in: ACTIVE_RESERVATION_STATUSES },
            reservationTime: {
              gte: new Date(reqStart.getTime() - 12 * 3600000),
              lte: new Date(reqEnd.getTime() + 12 * 3600000),
            },
          },
        });

        candidateTable = allTables.find((t) => {
          if (
            isNearCurrentTime &&
            (t.status === 'OCCUPIED' || t.status === 'CLEANING' || t.orders.length > 0)
          ) {
            return false;
          }
          const tableRes = windowReservations.filter((r) => r.tableId === t.id);
          return !tableRes.some((r) =>
            doesReservationOverlap(r, reqStart, reqEnd, durationMinutes, bufferMinutes)
          );
        });

        if (!candidateTable) {
          const err = new Error(
            'No tables are available for the selected guest count and time window.'
          );
          err.statusCode = 409;
          throw err;
        }
      }

      const reservationNumber = generateReservationNumber();

      return tx.reservation.create({
        data: {
          restaurantId: restaurant.id,
          tableId: candidateTable.id,
          userId: req.user?.id || null,
          reservationNumber,
          customerName: parsed.customerName,
          customerPhone: phoneCheck.canonical || parsed.customerPhone,
          customerEmail: parsed.customerEmail ? parsed.customerEmail.trim() : null,
          guestCount: parsed.guestCount,
          reservationTime: reqStart,
          durationMinutes,
          bufferMinutes,
          endTime: reqEnd,
          status: 'CONFIRMED', // Automatic reservation approval
          notes: parsed.notes?.trim() || null,
        },
        include: { table: true },
      });
    });

    // Step 2: ONLY AFTER the reservation transaction commits, create notifications for Admin & Cashier
    const dateTimeFormatted = `${formatPhnomPenhDateTime(reservation.reservationTime)} (UTC+7)`;

    const notifMetadata = JSON.stringify({
      reservationId: reservation.id,
      reservationNumber: reservation.reservationNumber,
      tableId: reservation.tableId,
      tableNumber: reservation.table?.tableNumber,
      tableName: reservation.table?.name,
      customerName: reservation.customerName,
      customerPhone: reservation.customerPhone,
      guestCount: reservation.guestCount,
      reservationTime: reservation.reservationTime.toISOString(),
      durationMinutes: reservation.durationMinutes,
      timezone: 'Asia/Phnom_Penh',
      notes: reservation.notes,
    });

    const notifTitle = `New Table Reservation #${reservation.reservationNumber}`;
    const notifMessage = `${reservation.customerName} (${reservation.customerPhone}) booked Table ${reservation.table?.tableNumber} for ${reservation.guestCount} guest(s) at ${dateTimeFormatted}${
      reservation.notes ? ` · Note: ${reservation.notes}` : ''
    }`;

    const [adminNotif, cashierNotif] = await Promise.all([
      prisma.notification.create({
        data: {
          restaurantId: restaurant.id,
          targetRole: 'ADMIN',
          title: notifTitle,
          message: notifMessage,
          type: 'RESERVATION_NEW',
          reservationId: reservation.id,
          metadata: notifMetadata,
        },
      }),
      prisma.notification.create({
        data: {
          restaurantId: restaurant.id,
          targetRole: 'CASHIER',
          title: notifTitle,
          message: notifMessage,
          type: 'RESERVATION_NEW',
          reservationId: reservation.id,
          metadata: notifMetadata,
        },
      }),
    ]);

    emitReservationEvent('reservation:new', reservation);
    emitNotificationToRoles(['ADMIN', 'SUPER_ADMIN'], adminNotif);
    emitNotificationToRoles(['CASHIER'], cashierNotif);
    // Broadcast non-PII availability ping so live booking maps update immediately
    emitTableEvent('booking:availability-changed', {
      tableId: reservation.tableId,
      reservationTime: reservation.reservationTime,
      endTime: reservation.endTime,
    });

    await logAudit({
      userId: req.user?.id || null,
      action: 'CREATE_RESERVATION',
      entityType: 'Reservation',
      entityId: reservation.id,
      details: {
        reservationNumber: reservation.reservationNumber,
        tableNumber: reservation.table?.tableNumber,
        guestCount: reservation.guestCount,
        reservationTime: reservation.reservationTime,
      },
      ipAddress: req.ip,
    });

    return res.status(201).json({
      success: true,
      message: `Reservation ${reservation.reservationNumber} confirmed automatically!`,
      data: reservation,
    });
  } catch (err) {
    next(err);
  }
}

async function updateReservationStatus(req, res, next) {
  try {
    const { id } = req.params;
    const schema = z.object({
      status: z.enum(VALID_RESERVATION_STATUSES),
      cancelReason: z.string().max(300).optional().nullable(),
    });
    const parsed = schema.parse(req.body);

    const existing = await prisma.reservation.findUnique({
      where: { id },
      include: { table: true },
    });

    if (!existing) {
      return res.status(404).json({ success: false, message: 'Reservation not found.' });
    }

    const isStaff =
      req.user && ['SUPER_ADMIN', 'ADMIN', 'CASHIER'].includes(req.user.role);
    const isOwner = req.user && existing.userId && existing.userId === req.user.id;

    // Role permission enforcement: customers can only cancel their own CONFIRMED booking
    if (!isStaff) {
      if (!(isOwner && parsed.status === 'CANCELLED' && existing.status === 'CONFIRMED')) {
        return res.status(403).json({
          success: false,
          message: 'You are not authorized to change this reservation status.',
        });
      }
    }

    if (parsed.status === 'ARRIVED' && existing.table && !existing.table.isActive) {
      return res.status(400).json({
        success: false,
        message: 'Cannot check guests into an inactive table.',
      });
    }

    const now = new Date();
    const { updated, updatedTable } = await prisma.$transaction(async (tx) => {
      const resData = {
        status: parsed.status,
        ...(parsed.status === 'ARRIVED' && { arrivedAt: now }),
        ...(parsed.status === 'COMPLETED' && { completedAt: now }),
        ...(['CANCELLED', 'NO_SHOW'].includes(parsed.status) && {
          cancelledAt: now,
          cancelReason: parsed.cancelReason || null,
        }),
      };

      const resRecord = await tx.reservation.update({
        where: { id },
        data: resData,
        include: { table: true },
      });

      let tbl = null;
      if (parsed.status === 'ARRIVED') {
        tbl = await tx.restaurantTable.update({
          where: { id: resRecord.tableId },
          data: { status: 'OCCUPIED' },
        });
      } else if (['COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(parsed.status)) {
        tbl = await syncTableStatusAfterRelease(tx, resRecord.tableId, {
          excludeReservationId: resRecord.id,
        });
      }

      return { updated: resRecord, updatedTable: tbl };
    });

    if (updatedTable) {
      emitTableEvent('table:updated', updatedTable);
    }
    emitReservationEvent('reservation:updated', updated);
    emitTableEvent('booking:availability-changed', {
      tableId: updated.tableId,
      reservationTime: updated.reservationTime,
      endTime: updated.endTime,
    });

    await logAudit({
      userId: req.user?.id || null,
      action: 'UPDATE_RESERVATION_STATUS',
      entityType: 'Reservation',
      entityId: updated.id,
      details: {
        reservationNumber: updated.reservationNumber,
        from: existing.status,
        to: parsed.status,
      },
      ipAddress: req.ip,
    });

    return res.json({
      success: true,
      message: `Reservation ${updated.reservationNumber} marked as ${parsed.status}`,
      data: updated,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getTables,
  getTableAvailability,
  createTable,
  updateTable,
  deleteTable,
  getReservations,
  getMyReservations,
  lookupReservation,
  getReservationById,
  createReservation,
  updateReservationStatus,
};
