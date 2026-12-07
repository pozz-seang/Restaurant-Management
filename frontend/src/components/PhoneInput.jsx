import React, { useState } from 'react';
import { Phone } from 'lucide-react';
import { sanitizePhoneTyping, validateCambodianPhone } from '../utils/validation';

/**
 * Shared Cambodian phone input used across booking, checkout, lookup, and registration forms.
 * - Normalizes Khmer digits (០-៩) to ASCII while typing and blocks letters
 * - Formats spacing cleanly on blur when valid
 * - Shows bilingual inline error message
 */
export default function PhoneInput({
  value,
  onChange,
  required = false,
  label = 'Phone Number',
  placeholder = '012 345 678 or +855 12 345 678',
  className = '',
  inputClassName = '',
  showIcon = false,
  id,
  name = 'phone',
  externalError = '',
}) {
  const [touched, setTouched] = useState(false);

  const safeValue = !value || /^n\/?a$/i.test(String(value).trim()) ? '' : String(value);
  const validation = validateCambodianPhone(safeValue, { required });
  const showError = externalError || (touched && !validation.valid);

  const handleChange = (e) => {
    const sanitized = sanitizePhoneTyping(e.target.value);
    onChange(sanitized);
  };

  const handleBlur = () => {
    setTouched(true);
    const v = validateCambodianPhone(safeValue, { required });
    if (v.valid && v.formatted) {
      onChange(v.formatted);
    }
  };

  return (
    <div className={className}>
      {label && (
        <label htmlFor={id} className="block text-xs font-bold">
          {label} {required && '*'}
        </label>
      )}
      <div className="relative mt-1">
        {showIcon && (
          <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        )}
        <input
          id={id}
          name={name}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          required={required}
          value={safeValue}
          onChange={handleChange}
          onBlur={handleBlur}
          placeholder={placeholder}
          aria-invalid={showError ? 'true' : 'false'}
          className={`w-full rounded-xl border-2 bg-white dark:bg-[#111714] ${
            showIcon ? 'pl-9 pr-3' : 'px-3.5'
          } py-2.5 text-sm font-semibold focus:outline-none transition ${
            showError
              ? 'border-rose-400 focus:border-rose-500'
              : 'border-slate-200 dark:border-[#27352E] focus:border-[#C9A45C]'
          } ${inputClassName}`}
        />
      </div>
      {showError && (
        <p className="mt-1 text-[11px] font-bold text-rose-600 dark:text-rose-400">
          {externalError || validation.error}
          {!externalError && validation.errorKm && (
            <>
              {' · '}
              <span lang="km">{validation.errorKm}</span>
            </>
          )}
        </p>
      )}
    </div>
  );
}
