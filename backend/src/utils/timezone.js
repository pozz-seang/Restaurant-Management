const TIMEZONE = 'Asia/Phnom_Penh';
const PHNOM_PENH_OFFSET_MS = 7 * 60 * 60 * 1000;

/**
 * Returns the YYYY-MM-DD calendar date key in Asia/Phnom_Penh (UTC+7).
 * @param {Date|string|number} [dateInput=new Date()]
 * @returns {string}
 */
function getPhnomPenhDateKey(dateInput = new Date()) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) {
    throw new Error('Invalid date provided to getPhnomPenhDateKey');
  }
  const shifted = new Date(date.getTime() + PHNOM_PENH_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Returns { start, end } Date objects representing 00:00:00.000 to 23:59:59.999
 * in Asia/Phnom_Penh (UTC+7) for a given YYYY-MM-DD date string.
 * @param {string} dateStr
 * @returns {{ start: Date, end: Date }}
 */
function getPhnomPenhDayBounds(dateStr) {
  const normalized = String(dateStr || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) {
    throw new Error(`Invalid YYYY-MM-DD date string: ${dateStr}`);
  }
  const start = new Date(`${normalized}T00:00:00.000+07:00`);
  const end = new Date(`${normalized}T23:59:59.999+07:00`);
  return { start, end };
}

/**
 * Returns { dateKey, start, end } for today in Asia/Phnom_Penh (UTC+7).
 * @param {Date} [now=new Date()]
 * @returns {{ dateKey: string, start: Date, end: Date }}
 */
function getPhnomPenhTodayRange(now = new Date()) {
  const dateKey = getPhnomPenhDateKey(now);
  const { start, end } = getPhnomPenhDayBounds(dateKey);
  return { dateKey, start, end };
}

/**
 * Returns an array of N YYYY-MM-DD keys ending today (inclusive) in Asia/Phnom_Penh.
 * @param {number} [days=7]
 * @param {Date} [now=new Date()]
 * @returns {string[]}
 */
function getPhnomPenhRecentDateKeys(days = 7, now = new Date()) {
  const todayKey = getPhnomPenhDateKey(now);
  const { start } = getPhnomPenhDayBounds(todayKey);
  const keys = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    const dayStart = new Date(start.getTime() - i * 24 * 60 * 60 * 1000);
    keys.push(getPhnomPenhDateKey(dayStart));
  }
  return keys;
}

/**
 * Builds a Prisma DateTime filter for startDate/endDate interpreted in Asia/Phnom_Penh (UTC+7).
 * @param {string} [startDate]
 * @param {string} [endDate]
 * @returns {{ gte?: Date, lte?: Date } | undefined}
 */
function buildPhnomPenhDateFilter(startDate, endDate) {
  if (!startDate && !endDate) return undefined;
  const filter = {};
  if (startDate) {
    const raw = String(startDate).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      filter.gte = getPhnomPenhDayBounds(raw).start;
    } else {
      const parsed = new Date(raw);
      if (!Number.isNaN(parsed.getTime())) filter.gte = parsed;
    }
  }
  if (endDate) {
    const raw = String(endDate).trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      filter.lte = getPhnomPenhDayBounds(raw).end;
    } else {
      const parsed = new Date(raw);
      if (!Number.isNaN(parsed.getTime())) filter.lte = parsed;
    }
  }
  return Object.keys(filter).length > 0 ? filter : undefined;
}

/**
 * Formats a date/timestamp in Asia/Phnom_Penh for human-readable messages.
 * @param {Date|string|number} dateInput
 * @returns {string}
 */
function formatPhnomPenhDate(dateInput) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: TIMEZONE,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

/**
 * Formats a time in Asia/Phnom_Penh (e.g. "6:00 PM").
 * @param {Date|string|number} dateInput
 * @returns {string}
 */
function formatPhnomPenhTime(dateInput) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: TIMEZONE,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

/**
 * Formats date and time together in Asia/Phnom_Penh with explicit UTC+7 clarity.
 * @param {Date|string|number} dateInput
 * @returns {string}
 */
function formatPhnomPenhDateTime(dateInput) {
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '';
  return `${formatPhnomPenhDate(date)}, ${formatPhnomPenhTime(date)}`;
}

module.exports = {
  TIMEZONE,
  PHNOM_PENH_OFFSET_MS,
  getPhnomPenhDateKey,
  getPhnomPenhDayBounds,
  getPhnomPenhTodayRange,
  getPhnomPenhRecentDateKeys,
  buildPhnomPenhDateFilter,
  formatPhnomPenhDate,
  formatPhnomPenhTime,
  formatPhnomPenhDateTime,
};
