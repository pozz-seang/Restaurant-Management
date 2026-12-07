import { RESTAURANT_CONFIG, normalizeKhmerDigits } from '../config/restaurantConfig';
import { getPhnomPenhTodayDateStr } from './datetime';

/**
 * Strips empty / "N/A" sentinel strings so forms never prefill placeholder garbage.
 */
export function cleanPhoneValue(raw) {
  const s = String(raw || '').trim();
  if (!s || /^n\/?a$/i.test(s)) return '';
  return s;
}

/**
 * Sanitizes live phone input: normalizes Khmer digits ០-៩ -> 0-9, preserves formatting
 * chars (+, space, -, parentheses), and strips all letters.
 */
export function sanitizePhoneTyping(raw = '') {
  const converted = normalizeKhmerDigits(raw);
  let out = '';
  for (let i = 0; i < converted.length; i += 1) {
    const ch = converted[i];
    if (/[0-9 \-()]/.test(ch)) {
      out += ch;
    } else if (ch === '+' && out.length === 0) {
      out += ch;
    }
  }
  return out.replace(/\s{2,}/g, ' ');
}

/**
 * Validates and formats a Cambodian phone number.
 * - Local numbers start with 0 and have 9–10 digits
 * - International numbers start with +855 (or 855) + 8–9 subscriber digits
 */
export function validateCambodianPhone(rawInput, { required = false } = {}) {
  const cleaned = cleanPhoneValue(normalizeKhmerDigits(rawInput || ''));
  if (!cleaned) {
    if (required) {
      return {
        valid: false,
        canonical: '',
        formatted: '',
        error: 'Phone number is required',
        errorKm: 'សូមបញ្ចូលលេខទូរស័ព្ទ',
      };
    }
    return { valid: true, canonical: '', formatted: '', error: null, errorKm: null };
  }

  if (/[a-zA-Z\u1780-\u17FF]/.test(cleaned)) {
    return {
      valid: false,
      canonical: '',
      formatted: cleaned,
      error: 'Digits only — letters are not allowed',
      errorKm: 'សូមបញ្ចូលតែលេខប៉ុណ្ណោះ (មិនអនុញ្ញាតអក្សរ)',
    };
  }

  const digits = cleaned.replace(/\D/g, '');
  let subscriber = '';
  if (digits.startsWith('855')) {
    subscriber = digits.slice(3).replace(/^0/, '');
  } else if (digits.startsWith('0')) {
    subscriber = digits.slice(1);
  } else {
    return {
      valid: false,
      canonical: '',
      formatted: cleaned,
      error: 'Must start with 0 (9–10 digits) or +855',
      errorKm: 'ត្រូវចាប់ផ្តើមដោយ 0 (៩–១០ ខ្ទង់) ឬ +855',
    };
  }

  if (subscriber.length < 8 || subscriber.length > 9 || /^0/.test(subscriber)) {
    return {
      valid: false,
      canonical: '',
      formatted: cleaned,
      error: 'Enter 9–10 digits (e.g. 012 345 678 or +855 12 345 678)',
      errorKm: 'សូមបញ្ចូលលេខទូរស័ព្ទ ៩–១០ ខ្ទង់ (ឧ. 012 345 678)',
    };
  }

  const canonical = `+855${subscriber}`;
  const local = `0${subscriber}`;
  const formatted = `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}`;
  return { valid: true, canonical, formatted, error: null, errorKm: null };
}

function parseHHMM(hhmm) {
  const [h, m] = String(hhmm || '07:00').split(':').map(Number);
  return h * 60 + m;
}

export function formatMinutesHHMM(totalMinutes) {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatMinutes12h(totalMinutes) {
  const h24 = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

function getCurrentPhnomPenhMinutes() {
  const shifted = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return shifted.getUTCHours() * 60 + shifted.getUTCMinutes();
}

/**
 * Generates booking time slots from OPEN_TIME to (CLOSE_TIME - durationMinutes) in BOOKING_SLOT_STEP_MIN steps.
 */
export function generateBookingSlots({ date, durationMinutes = 90 } = {}) {
  const openMin = parseHHMM(RESTAURANT_CONFIG.OPEN_TIME);
  const closeMin = parseHHMM(RESTAURANT_CONFIG.CLOSE_TIME);
  const step = RESTAURANT_CONFIG.BOOKING_SLOT_STEP_MIN;
  const maxArrivalMin = closeMin - (Number(durationMinutes) || 90);
  const isToday = date === getPhnomPenhTodayDateStr();
  const nowMin = getCurrentPhnomPenhMinutes();

  const slots = [];
  for (let m = openMin; m <= maxArrivalMin; m += step) {
    const value = formatMinutesHHMM(m);
    const disabled = isToday && m <= nowMin;
    slots.push({
      value,
      label: formatMinutes12h(m),
      minutes: m,
      disabled,
    });
  }
  return slots;
}

export function getDefaultBookingDateTime(durationMinutes = 90) {
  const today = getPhnomPenhTodayDateStr();
  const todaySlots = generateBookingSlots({ date: today, durationMinutes });
  const firstOpenToday = todaySlots.find((s) => !s.disabled);
  if (firstOpenToday) {
    return { date: today, time: firstOpenToday.value };
  }
  // If past closing hours today, default to tomorrow 18:30
  const tomorrow = getPhnomPenhTodayDateStr(new Date(Date.now() + 24 * 60 * 60 * 1000));
  return { date: tomorrow, time: '18:30' };
}

export function ensureValidBookingTime(date, currentTime, durationMinutes = 90) {
  const slots = generateBookingSlots({ date, durationMinutes });
  const exactValid = slots.find((s) => s.value === currentTime && !s.disabled);
  if (exactValid) return exactValid.value;
  const nextValid = slots.find((s) => !s.disabled);
  if (nextValid) return nextValid.value;
  return slots[0]?.value || RESTAURANT_CONFIG.OPEN_TIME;
}
