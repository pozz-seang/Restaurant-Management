export function getOrderOriginMeta(order) {
  const origin =
    order?.orderOrigin ||
    (order?.orderType === 'TAKEAWAY'
      ? 'TAKEAWAY'
      : order?.orderType === 'DELIVERY'
      ? 'DELIVERY'
      : order?.tableId
      ? 'WALK_IN'
      : 'WALK_IN');

  switch (origin) {
    case 'QR_TABLE':
      return {
        code: 'QR_TABLE',
        label: 'QR Table Order',
        className:
          'bg-teal-100 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300 border border-teal-200 dark:border-teal-800/60',
      };
    case 'RESERVATION':
      return {
        code: 'RESERVATION',
        label: 'Reservation',
        className:
          'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200 dark:border-amber-800/60',
      };
    case 'TAKEAWAY':
      return {
        code: 'TAKEAWAY',
        label: 'Takeaway',
        className:
          'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300 border border-sky-200 dark:border-sky-800/60',
      };
    case 'DELIVERY':
      return {
        code: 'DELIVERY',
        label: 'Delivery',
        className:
          'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800/60',
      };
    case 'WALK_IN':
    default:
      return {
        code: 'WALK_IN',
        label: 'Walk-In / POS',
        className:
          'bg-slate-100 text-slate-700 dark:bg-slate-800/80 dark:text-slate-200 border border-slate-200 dark:border-slate-700',
      };
  }
}
