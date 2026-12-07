/**
 * Shared helper to determine and update a table's next status when an order completes/voids
 * or a reservation ends/cancels, preventing inactive or actively booked tables from
 * incorrectly flipping back to AVAILABLE.
 */
async function syncTableStatusAfterRelease(
  tx,
  tableId,
  { excludeOrderId = null, excludeReservationId = null } = {}
) {
  if (!tableId) return null;

  const table = await tx.restaurantTable.findUnique({ where: { id: tableId } });
  if (!table) return null;

  // Inactive tables are never AVAILABLE
  if (!table.isActive) {
    if (table.status !== 'UNAVAILABLE') {
      return tx.restaurantTable.update({
        where: { id: tableId },
        data: { status: 'UNAVAILABLE' },
      });
    }
    return null;
  }

  const activeOrdersCount = await tx.order.count({
    where: {
      tableId,
      ...(excludeOrderId ? { id: { not: excludeOrderId } } : {}),
      status: { in: ['NEW', 'ACCEPTED', 'CONFIRMED', 'PREPARING', 'READY', 'SERVED'] },
    },
  });

  if (activeOrdersCount > 0) {
    if (table.status !== 'OCCUPIED') {
      return tx.restaurantTable.update({
        where: { id: tableId },
        data: { status: 'OCCUPIED' },
      });
    }
    return null;
  }

  const now = new Date();
  const soon = new Date(now.getTime() + 30 * 60 * 1000);

  const arrivedReservation = await tx.reservation.findFirst({
    where: {
      tableId,
      ...(excludeReservationId ? { id: { not: excludeReservationId } } : {}),
      status: 'ARRIVED',
    },
    select: { id: true },
  });

  let nextStatus = 'AVAILABLE';
  if (arrivedReservation) {
    nextStatus = 'OCCUPIED';
  } else {
    const dueReservation = await tx.reservation.findFirst({
      where: {
        tableId,
        ...(excludeReservationId ? { id: { not: excludeReservationId } } : {}),
        status: 'CONFIRMED',
        reservationTime: { lte: soon },
        endTime: { gte: now },
      },
      select: { id: true },
    });
    if (dueReservation) {
      nextStatus = 'RESERVED';
    }
  }

  if (table.status !== nextStatus) {
    return tx.restaurantTable.update({
      where: { id: tableId },
      data: { status: nextStatus },
    });
  }

  return null;
}

module.exports = {
  syncTableStatusAfterRelease,
};
