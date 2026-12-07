const { RESTAURANT_CONFIG } = require('../config/restaurantConfig');
const { PHNOM_PENH_OFFSET_MS } = require('./timezone');

/**
 * Normalizes Khmer digits (U+17E0..U+17E9) to ASCII digits 0-9.
 */
function normalizeKhmerDigits(input = '') {
  return String(input).replace(/[\u17E0-\u17E9]/g, (ch) =>
    String(ch.charCodeAt(0) - 0x17e0)
  );
}

/**
 * Parses and validates a Cambodian phone number.
 * Accepts local format starting with 0 (9-10 digits) or +855 / 855 followed by 8-9 digits.
 * Returns { valid, canonical, display, error }.
 */
function validateCambodianPhone(rawInput, { required = false } = {}) {
  const normalized = normalizeKhmerDigits(rawInput || '').trim();
  if (!normalized || /^n\/?a$/i.test(normalized)) {
    if (required) {
      return {
        valid: false,
        canonical: null,
        display: '',
        error: 'Phone number is required.',
      };
    }
    return { valid: true, canonical: null, display: '', error: null };
  }

  // Reject any letters
  if (/[a-zA-Z\u1780-\u17FF]/.test(normalized)) {
    return {
      valid: false,
      canonical: null,
      display: normalized,
      error: 'Phone number must contain digits only (letters are not allowed).',
    };
  }

  const digits = normalized.replace(/\D/g, '');
  let subscriberDigits = '';

  if (digits.startsWith('855')) {
    subscriberDigits = digits.slice(3).replace(/^0/, '');
  } else if (digits.startsWith('0')) {
    subscriberDigits = digits.slice(1);
  } else {
    return {
      valid: false,
      canonical: null,
      display: normalized,
      error: 'Cambodian phone numbers must start with 0 (9–10 digits) or +855.',
    };
  }

  // Cambodian subscriber numbers after 0 / +855 are 8 or 9 digits (total 9-10 local digits)
  if (subscriberDigits.length < 8 || subscriberDigits.length > 9 || /^0/.test(subscriberDigits)) {
    return {
      valid: false,
      canonical: null,
      display: normalized,
      error: 'Please enter a valid 9–10 digit Cambodian phone number (e.g. 012 345 678).',
    };
  }

  const canonical = `+855${subscriberDigits}`;
  const local = `0${subscriberDigits}`;
  const display =
    local.length === 9
      ? `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`
      : `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;

  return { valid: true, canonical, display, error: null };
}

function parseTimeToMinutes(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
}

/**
 * Validates that a reservation start Date and durationMinutes fall cleanly within
 * OPEN_TIME..CLOSE_TIME in Asia/Phnom_Penh (UTC+7).
 */
function validateReservationWithinOperatingHours(reqStart, durationMinutes) {
  const openMinutes = parseTimeToMinutes(RESTAURANT_CONFIG.OPEN_TIME);
  const closeMinutes = parseTimeToMinutes(RESTAURANT_CONFIG.CLOSE_TIME);

  const shifted = new Date(reqStart.getTime() + PHNOM_PENH_OFFSET_MS);
  const startMinutes = shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
  const endMinutes = startMinutes + Number(durationMinutes || 90);

  if (startMinutes < openMinutes || endMinutes > closeMinutes) {
    const latestArrivalMin = closeMinutes - Number(durationMinutes || 90);
    const latestH = String(Math.floor(latestArrivalMin / 60)).padStart(2, '0');
    const latestM = String(latestArrivalMin % 60).padStart(2, '0');
    return {
      valid: false,
      message: `Reservations are available daily between ${RESTAURANT_CONFIG.OPEN_TIME} and ${RESTAURANT_CONFIG.CLOSE_TIME}. For ${durationMinutes} mins, latest arrival is ${latestH}:${latestM}.`,
    };
  }

  return { valid: true, message: null };
}

module.exports = {
  normalizeKhmerDigits,
  validateCambodianPhone,
  validateReservationWithinOperatingHours,
};
