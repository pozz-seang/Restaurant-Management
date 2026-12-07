import React from 'react';
import {
  X,
  Calendar,
  Clock,
  Users,
  Phone,
  Mail,
  MapPin,
  MessageSquare,
  CheckCircle2,
  UserCheck,
  XCircle,
  AlertTriangle,
} from 'lucide-react';
import { formatPhnomPenhDate, formatReservationSlot } from '../utils/datetime';

const STATUS_BADGE = {
  CONFIRMED: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  ARRIVED: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  COMPLETED: 'bg-[#164B3B]/15 text-[#164B3B] dark:bg-emerald-900/40 dark:text-emerald-200',
  CANCELLED: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
  NO_SHOW: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

export default function ReservationDetailModal({
  reservation,
  onClose,
  onStatusChange,
  updating = false,
  canManage = false,
}) {
  if (!reservation) return null;

  return (
    <div
      className="fixed inset-0 z-[80] !mt-0 flex items-end sm:items-center justify-center bg-[#202824]/65 p-0 sm:p-4 backdrop-blur-sm animate-backdrop-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="w-full max-w-lg overflow-hidden rounded-t-3xl sm:rounded-2xl border border-[#C9A45C]/35 bg-white dark:bg-[#18211D] shadow-2xl animate-sheet-up max-h-[85vh] overflow-y-auto">
        <div className="khmer-gold-trim h-1.5 w-full" />
        <div className="p-5 sm:p-6 space-y-5">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 dark:border-[#27352E] pb-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-sm font-extrabold text-[#164B3B] dark:text-[#DFC180]">
                  {reservation.reservationNumber || 'RESERVATION'}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                    STATUS_BADGE[reservation.status] || 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {reservation.status}
                </span>
              </div>
              <h3 className="mt-1 text-lg font-extrabold text-[#202824] dark:text-[#F8F5EE]">
                {reservation.customerName}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
            <div className="rounded-xl bg-[#F8F5EE] dark:bg-[#111714] p-3 space-y-1.5">
              <div className="flex items-center gap-2 font-bold text-[#164B3B] dark:text-[#DFC180]">
                <Calendar className="h-3.5 w-3.5" />
                <span>Date & Reserved Slot (UTC+7)</span>
              </div>
              <p className="font-extrabold text-[#202824] dark:text-[#F8F5EE]">
                {formatPhnomPenhDate(reservation.reservationTime)}
              </p>
              <p className="inline-flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-300">
                <Clock className="h-3 w-3 shrink-0" />
                <span>
                  {formatReservationSlot(
                    reservation.reservationTime,
                    reservation.durationMinutes,
                    reservation.endTime
                  )}
                </span>
              </p>
            </div>

            <div className="rounded-xl bg-[#F8F5EE] dark:bg-[#111714] p-3 space-y-1.5">
              <div className="flex items-center gap-2 font-bold text-[#164B3B] dark:text-[#DFC180]">
                <MapPin className="h-3.5 w-3.5" />
                <span>Assigned Table</span>
              </div>
              <p className="font-extrabold text-[#202824] dark:text-[#F8F5EE]">
                {reservation.table
                  ? `${reservation.table.tableNumber} — ${reservation.table.name}`
                  : 'Assigned Table'}
              </p>
              <p className="inline-flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-300">
                <Users className="h-3 w-3" />
                {reservation.guestCount} Guest(s) ·{' '}
                {reservation.table?.floorZone || 'Main Dining'}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-[#27352E] p-3.5 space-y-2 text-xs">
            <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
              <Phone className="h-3.5 w-3.5 text-[#C9A45C]" />
              <span className="font-bold">Phone:</span>
              <span className="font-mono font-semibold">{reservation.customerPhone}</span>
            </div>
            {reservation.customerEmail && (
              <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                <Mail className="h-3.5 w-3.5 text-[#C9A45C]" />
                <span className="font-bold">Email:</span>
                <span>{reservation.customerEmail}</span>
              </div>
            )}
            {reservation.notes && (
              <div className="flex items-start gap-2 pt-1 text-slate-700 dark:text-slate-200">
                <MessageSquare className="h-3.5 w-3.5 mt-0.5 text-[#C9A45C] shrink-0" />
                <div>
                  <span className="font-bold">Special Requests: </span>
                  <span className="italic">{reservation.notes}</span>
                </div>
              </div>
            )}
          </div>

          {canManage && onStatusChange && (
            <div className="border-t border-slate-100 dark:border-[#27352E] pt-4 space-y-2">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
                Reservation Actions
              </p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {reservation.status === 'CONFIRMED' && (
                  <button
                    type="button"
                    disabled={updating}
                    onClick={() => onStatusChange(reservation.id, 'ARRIVED')}
                    className="inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-extrabold text-white hover:bg-emerald-700"
                  >
                    <UserCheck className="h-3.5 w-3.5" />
                    <span>Arrived</span>
                  </button>
                )}
                {['CONFIRMED', 'ARRIVED'].includes(reservation.status) && (
                  <button
                    type="button"
                    disabled={updating}
                    onClick={() => onStatusChange(reservation.id, 'COMPLETED')}
                    className="inline-flex items-center justify-center gap-1 rounded-xl bg-[#164B3B] px-3 py-2 text-xs font-extrabold text-[#F8F5EE] hover:bg-[#0F352A]"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Complete</span>
                  </button>
                )}
                {reservation.status === 'CONFIRMED' && (
                  <button
                    type="button"
                    disabled={updating}
                    onClick={() => onStatusChange(reservation.id, 'NO_SHOW')}
                    className="inline-flex items-center justify-center gap-1 rounded-xl bg-amber-500 px-3 py-2 text-xs font-extrabold text-white hover:bg-amber-600"
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                    <span>No-Show</span>
                  </button>
                )}
                {['CONFIRMED', 'ARRIVED'].includes(reservation.status) && (
                  <button
                    type="button"
                    disabled={updating}
                    onClick={() => onStatusChange(reservation.id, 'CANCELLED')}
                    className="inline-flex items-center justify-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-extrabold text-rose-700 hover:bg-rose-100"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    <span>Cancel</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
