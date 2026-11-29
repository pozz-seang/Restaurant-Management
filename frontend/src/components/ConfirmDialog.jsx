import React from 'react';
import { AlertTriangle, X } from 'lucide-react';

export default function ConfirmDialog({
  open,
  title = 'Confirm Action',
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  loading = false,
  onConfirm,
  onCancel,
}) {
  if (!open) return null;

  const confirmClasses =
    variant === 'danger'
      ? 'bg-rose-600 text-white hover:bg-rose-700'
      : 'bg-[#164B3B] text-[#F8F5EE] hover:bg-[#0F352A]';

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-[#202824]/65 p-4 backdrop-blur-xs animate-backdrop-in"
      onClick={(e) => {
        if (e.target === e.currentTarget && !loading) onCancel?.();
      }}
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-[#C9A45C]/35 bg-white dark:bg-[#18211D] shadow-2xl animate-modal-in">
        <div className="khmer-gold-trim h-1 w-full" />
        <div className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div
                className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  variant === 'danger'
                    ? 'bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400'
                    : 'bg-[#F8F5EE] text-[#164B3B] dark:bg-[#164B3B]/30 dark:text-[#C9A45C]'
                }`}
              >
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-[#202824] dark:text-[#F8F5EE]">
                  {title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {message}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={onCancel}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-6 flex items-center justify-end gap-2.5">
            <button
              type="button"
              disabled={loading}
              onClick={onCancel}
              className="rounded-xl border border-slate-200 dark:border-[#27352E] px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5"
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={onConfirm}
              className={`rounded-xl px-4 py-2 text-xs font-extrabold shadow-sm transition active:scale-[0.99] disabled:opacity-60 ${confirmClasses}`}
            >
              {loading ? 'Processing...' : confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
