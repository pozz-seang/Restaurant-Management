/**
 * Single source of truth for SRE KHMER operational constants (Backend).
 */
const RESTAURANT_CONFIG = {
  OPEN_TIME: process.env.OPEN_TIME || '07:00',
  CLOSE_TIME: process.env.CLOSE_TIME || '22:00',
  BOOKING_SLOT_STEP_MIN: Number(process.env.BOOKING_SLOT_STEP_MIN) || 30,
  MAX_QTY_PER_ITEM: Number(process.env.MAX_QTY_PER_ITEM) || 50,
  KHR_PER_USD: Number(process.env.KHR_PER_USD) || 4100,
  KHR_ROUND_TO: Number(process.env.KHR_ROUND_TO) || 100,
  DEFAULT_MAP_CENTER: {
    lat: 11.5564,
    lng: 104.9282,
    label: 'Phnom Penh',
  },
  DINE_IN_QR_TTL_MINUTES: Number(process.env.DINE_IN_QR_TTL_MINUTES) || 240,
  ENABLE_SANDBOX_PAYMENT: process.env.ENABLE_SANDBOX_PAYMENT !== 'false',
};

function usdToKhr(usdAmount, rate = RESTAURANT_CONFIG.KHR_PER_USD, roundTo = RESTAURANT_CONFIG.KHR_ROUND_TO) {
  const num = Number(usdAmount) || 0;
  if (num <= 0) return 0;
  const raw = num * rate;
  return Math.round(raw / roundTo) * roundTo;
}

module.exports = {
  RESTAURANT_CONFIG,
  usdToKhr,
};
