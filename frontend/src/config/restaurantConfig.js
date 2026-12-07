/**
 * Single source of truth for SRE KHMER operational constants (Frontend).
 * Edit values here and reuse everywhere (hero, booking, cart, map, currency).
 */
export const RESTAURANT_CONFIG = {
  OPEN_TIME: '07:00',
  CLOSE_TIME: '22:00',
  BOOKING_SLOT_STEP_MIN: 30,
  MAX_QTY_PER_ITEM: 50,
  KHR_PER_USD: 4100,
  KHR_ROUND_TO: 100,
  DEFAULT_MAP_CENTER: [11.5564, 104.9282], // Phnom Penh
  DEFAULT_MAP_CENTER_OBJ: { lat: 11.5564, lng: 104.9282 },
  DINE_IN_QR_TTL_MS: 4 * 60 * 60 * 1000, // 4 hours dining window
  ENABLE_SANDBOX_PAYMENT: import.meta.env.VITE_ENABLE_SANDBOX_PAYMENT !== 'false',
};

export const OPENING_HOURS_EN = 'Open daily 7:00 AM – 10:00 PM';
// TODO: Native Khmer speaker review recommended for bilingual UI strings
export const OPENING_HOURS_KM = 'បើកជារៀងរាល់ថ្ងៃ ៧:០០ ព្រឹក – ១០:០០ យប់';

/**
 * Normalizes Khmer digits (០-៩) to ASCII digits (0-9).
 */
export function normalizeKhmerDigits(input = '') {
  return String(input).replace(/[\u17E0-\u17E9]/g, (ch) =>
    String(ch.charCodeAt(0) - 0x17e0)
  );
}

/**
 * Converts USD to KHR rounded to KHR_ROUND_TO (default nearest 100 KHR).
 */
export function usdToKhr(
  usdAmount,
  rate = RESTAURANT_CONFIG.KHR_PER_USD,
  roundTo = RESTAURANT_CONFIG.KHR_ROUND_TO
) {
  const num = Number(usdAmount) || 0;
  if (num <= 0) return 0;
  const raw = num * rate;
  return Math.round(raw / roundTo) * roundTo;
}

/**
 * Formats USD + KHR cleanly with ASCII digits and thousands separators:
 * e.g. "$9.50 · ៛39,000"
 */
export function formatUsdKhr(usdAmount, currencySymbol = '$', rate = RESTAURANT_CONFIG.KHR_PER_USD) {
  let symbol = currencySymbol;
  let effectiveRate = rate;
  if (typeof currencySymbol === 'number') {
    effectiveRate = currencySymbol;
    symbol = '$';
  }
  const usd = Number(usdAmount) || 0;
  const khr = usdToKhr(usd, effectiveRate);
  return `${symbol || '$'}${usd.toFixed(2)} · ៛${khr.toLocaleString('en-US')}`;
}

export function formatKhrOnly(usdAmount, rate = RESTAURANT_CONFIG.KHR_PER_USD) {
  const khr = usdToKhr(usdAmount, rate);
  return `៛${khr.toLocaleString('en-US')}`;
}

export function formatExchangeRateNote(rate = RESTAURANT_CONFIG.KHR_PER_USD) {
  return `1 USD = ${Number(rate).toLocaleString('en-US')} ៛`;
}
