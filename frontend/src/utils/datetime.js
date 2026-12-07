export const RESTAURANT_TIMEZONE = 'Asia/Phnom_Penh';
const PHNOM_PENH_OFFSET_MS = 7 * 60 * 60 * 1000;

/**
 * Returns today's YYYY-MM-DD calendar date in Asia/Phnom_Penh (UTC+7).
 */
export function getPhnomPenhTodayDateStr(now = new Date()) {
  const shifted = new Date(now.getTime() + PHNOM_PENH_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getPhnomPenhDateKey(dateInput) {
  if (!dateInput) return '';
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '';
  return getPhnomPenhTodayDateStr(date);
}

/**
 * Formats a date in Asia/Phnom_Penh (e.g., "Dec 3, 2026").
 */
export function formatPhnomPenhDate(dateInput) {
  if (!dateInput) return '—';
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: RESTAURANT_TIMEZONE,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

/**
 * Formats a time in Asia/Phnom_Penh (e.g., "6:00 PM").
 */
export function formatPhnomPenhTime(dateInput) {
  if (!dateInput) return '—';
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: RESTAURANT_TIMEZONE,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

/**
 * Formats full date + time in Asia/Phnom_Penh (e.g., "Dec 3, 2026, 6:00 PM").
 */
export function formatPhnomPenhDateTime(dateInput) {
  if (!dateInput) return '—';
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: RESTAURANT_TIMEZONE,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

/**
 * Formats a reserved dining slot clearly so staff distinguish reserved slot duration
 * from elapsed dining time: "6:00 PM – 7:30 PM (90-min reservation slot)".
 */
export function formatReservationSlot(startInput, durationMinutes = 90, endInput = null) {
  if (!startInput) return '—';
  const start = startInput instanceof Date ? startInput : new Date(startInput);
  if (Number.isNaN(start.getTime())) return '—';
  const mins = Number(durationMinutes) > 0 ? Number(durationMinutes) : 90;
  const end = endInput ? new Date(endInput) : new Date(start.getTime() + mins * 60 * 1000);
  const startLabel = formatPhnomPenhTime(start);
  const endLabel = Number.isNaN(end.getTime()) ? '' : formatPhnomPenhTime(end);
  if (!endLabel) return `${startLabel} (${mins}-min reservation slot)`;
  return `${startLabel} – ${endLabel} (${mins}-min reservation slot)`;
}
