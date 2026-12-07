import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Search,
  Calendar,
  RefreshCw,
  Eye,
  UserCheck,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  MapPin,
  Users,
} from 'lucide-react';
import api from '../../services/api';
import { getSocket } from '../../services/socket';
import { useToast } from '../../context/ToastContext';
import ReservationDetailModal from '../../components/ReservationDetailModal';
import ConfirmDialog from '../../components/ConfirmDialog';
import { formatPhnomPenhDate, formatReservationSlot } from '../../utils/datetime';

const STATUS_TABS = ['ALL', 'CONFIRMED', 'ARRIVED', 'COMPLETED', 'NO_SHOW', 'CANCELLED'];

const STATUS_BADGE = {
  CONFIRMED: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  ARRIVED: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  COMPLETED: 'bg-[#164B3B]/15 text-[#164B3B] dark:bg-emerald-900/40 dark:text-emerald-200',
  CANCELLED: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
  NO_SHOW: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
};

export default function ReservationsPage() {
  const toast = useToast();
  const [reservations, setReservations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [selectedReservation, setSelectedReservation] = useState(null);
  const [updating, setUpdating] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null); // { reservation, nextStatus, label }

  const fetchReservations = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (dateFilter) params.set('date', dateFilter);
      if (search.trim()) params.set('search', search.trim());

      const res = await api.get(`/reservations?${params.toString()}`);
      setReservations(res.data.data || []);
    } catch {
      toast.error('Failed to load reservations');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, dateFilter, search]);

  useEffect(() => {
    fetchReservations();
    const socket = getSocket();
    socket.on('reservation:new', fetchReservations);
    socket.on('reservation:updated', fetchReservations);
    return () => {
      socket.off('reservation:new', fetchReservations);
      socket.off('reservation:updated', fetchReservations);
    };
  }, [fetchReservations]);

  const handleStatusUpdate = async (resId, nextStatus) => {
    setUpdating(true);
    try {
      const res = await api.put(`/reservations/${resId}/status`, { status: nextStatus });
      toast.success(`Reservation updated to ${nextStatus}`);
      if (selectedReservation?.id === resId) {
        setSelectedReservation(res.data.data);
      }
      setConfirmAction(null);
      fetchReservations();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update reservation status');
    } finally {
      setUpdating(false);
    }
  };

  const counts = reservations.reduce(
    (acc, r) => {
      acc[r.status] = (acc[r.status] || 0) + 1;
      return acc;
    },
    { CONFIRMED: 0, ARRIVED: 0, COMPLETED: 0, NO_SHOW: 0, CANCELLED: 0 }
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-[#164B3B] dark:text-[#F8F5EE]">
            Reservation Management
          </h1>
          <p className="text-xs text-slate-500">
            Track live bookings, check in arriving guests, and handle completed, cancelled, or no-show reservations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/admin/live-booking"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#C9A45C] px-4 py-2.5 text-xs font-extrabold text-[#164B3B] hover:bg-[#DFC180]"
          >
            <MapPin className="h-4 w-4" />
            <span>New Live Booking</span>
          </Link>
          <button
            type="button"
            onClick={fetchReservations}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#164B3B] px-4 py-2.5 text-xs font-extrabold text-[#F8F5EE] hover:bg-[#0F352A]"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-[#C9A45C] ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-[#C9A45C]/30 bg-white dark:bg-[#18211D] p-4">
          <p className="text-[11px] font-bold uppercase text-slate-500">Confirmed</p>
          <p className="mt-1 text-2xl font-extrabold text-amber-600">{counts.CONFIRMED}</p>
        </div>
        <div className="rounded-2xl border border-[#C9A45C]/30 bg-white dark:bg-[#18211D] p-4">
          <p className="text-[11px] font-bold uppercase text-slate-500">Arrived / Seated</p>
          <p className="mt-1 text-2xl font-extrabold text-emerald-600">{counts.ARRIVED}</p>
        </div>
        <div className="rounded-2xl border border-[#C9A45C]/30 bg-white dark:bg-[#18211D] p-4">
          <p className="text-[11px] font-bold uppercase text-slate-500">Completed</p>
          <p className="mt-1 text-2xl font-extrabold text-[#164B3B] dark:text-[#DFC180]">
            {counts.COMPLETED}
          </p>
        </div>
        <div className="rounded-2xl border border-[#C9A45C]/30 bg-white dark:bg-[#18211D] p-4">
          <p className="text-[11px] font-bold uppercase text-slate-500">No-Show / Cancelled</p>
          <p className="mt-1 text-2xl font-extrabold text-rose-600">
            {counts.NO_SHOW + counts.CANCELLED}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] p-4 space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by customer name, phone, or RES-#..."
              className="w-full rounded-xl border border-slate-200 dark:border-[#27352E] dark:bg-[#111714] py-2 pl-10 pr-4 text-xs font-semibold focus:border-[#C9A45C] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2">
            <div className="flex flex-1 items-center gap-2 rounded-xl border border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-3 py-2 text-xs">
              <Calendar className="h-4 w-4 text-[#C9A45C] shrink-0" />
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="w-full bg-transparent text-xs font-semibold focus:outline-none"
              />
            </div>
            {dateFilter && (
              <button
                type="button"
                onClick={() => setDateFilter('')}
                className="rounded-xl border border-slate-200 dark:border-[#27352E] px-3 py-2 text-xs font-bold"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          {STATUS_TABS.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition ${
                statusFilter === st
                  ? 'bg-[#164B3B] text-[#F8F5EE]'
                  : 'bg-[#F8F5EE] dark:bg-[#111714] text-slate-600 dark:text-slate-300'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Mobile Cards */}
      <div className="space-y-3 md:hidden">
        {loading ? (
          <p className="py-10 text-center text-xs text-slate-400">Loading reservations...</p>
        ) : reservations.length === 0 ? (
          <p className="py-10 text-center text-xs text-slate-400">No reservations found.</p>
        ) : (
          reservations.map((r) => (
            <div
              key={r.id}
              className="rounded-2xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="font-mono text-xs font-extrabold text-[#164B3B] dark:text-[#DFC180]">
                    {r.reservationNumber || 'RES'}
                  </span>
                  <h3 className="text-sm font-extrabold">{r.customerName}</h3>
                  <p className="text-xs text-slate-500">{r.customerPhone}</p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                    STATUS_BADGE[r.status] || 'bg-slate-100'
                  }`}
                >
                  {r.status}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <span>
                  Table {r.table?.tableNumber} · {r.guestCount} Guests
                </span>
                <span>
                  {formatPhnomPenhDate(r.reservationTime)} ·{' '}
                  {formatReservationSlot(r.reservationTime, r.durationMinutes, r.endTime)}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 dark:border-[#27352E] pt-3">
                <button
                  type="button"
                  onClick={() => setSelectedReservation(r)}
                  className="rounded-lg border border-slate-200 dark:border-[#27352E] px-3 py-1.5 text-xs font-bold"
                >
                  Details
                </button>
                {r.status === 'CONFIRMED' && (
                  <button
                    type="button"
                    onClick={() => handleStatusUpdate(r.id, 'ARRIVED')}
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white"
                  >
                    Mark Arrived
                  </button>
                )}
                {['CONFIRMED', 'ARRIVED'].includes(r.status) && (
                  <button
                    type="button"
                    onClick={() => handleStatusUpdate(r.id, 'COMPLETED')}
                    className="rounded-lg bg-[#164B3B] px-3 py-1.5 text-xs font-bold text-white"
                  >
                    Complete
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Desktop Table */}
      <div className="hidden md:block overflow-hidden rounded-2xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8F5EE] dark:bg-[#111714] border-b border-slate-200 dark:border-[#27352E] text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="py-3.5 px-4">Reservation #</th>
                <th className="py-3.5 px-4">Customer</th>
                <th className="py-3.5 px-4">Table & Guests</th>
                <th className="py-3.5 px-4">Arrival Time</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#27352E]">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    Loading reservations...
                  </td>
                </tr>
              ) : reservations.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    No reservations match your filters.
                  </td>
                </tr>
              ) : (
                reservations.map((r) => (
                  <tr key={r.id} className="hover:bg-[#F8F5EE]/50 dark:hover:bg-white/5">
                    <td className="py-3.5 px-4 font-mono font-extrabold text-[#164B3B] dark:text-[#DFC180]">
                      {r.reservationNumber || r.id.slice(0, 8)}
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="font-extrabold">{r.customerName}</p>
                      <p className="text-[11px] text-slate-500">{r.customerPhone}</p>
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="font-bold">
                        {r.table?.tableNumber} — {r.table?.name}
                      </p>
                      <p className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                        <Users className="h-3 w-3" /> {r.guestCount} guests
                      </p>
                    </td>
                    <td className="py-3.5 px-4 font-semibold">
                      <span className="block">{formatPhnomPenhDate(r.reservationTime)}</span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400">
                        {formatReservationSlot(r.reservationTime, r.durationMinutes, r.endTime)}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                          STATUS_BADGE[r.status] || 'bg-slate-100'
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedReservation(r)}
                          title="View Details"
                          className="rounded-lg border border-slate-200 dark:border-[#27352E] p-1.5 hover:bg-slate-100 dark:hover:bg-white/10"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        {r.status === 'CONFIRMED' && (
                          <button
                            type="button"
                            onClick={() => handleStatusUpdate(r.id, 'ARRIVED')}
                            title="Mark Customer Arrived"
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                          >
                            <UserCheck className="h-3.5 w-3.5" /> Arrived
                          </button>
                        )}
                        {['CONFIRMED', 'ARRIVED'].includes(r.status) && (
                          <button
                            type="button"
                            onClick={() => handleStatusUpdate(r.id, 'COMPLETED')}
                            title="Mark Completed"
                            className="inline-flex items-center gap-1 rounded-lg bg-[#164B3B] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#0F352A]"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> Complete
                          </button>
                        )}
                        {r.status === 'CONFIRMED' && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmAction({
                                reservation: r,
                                nextStatus: 'NO_SHOW',
                                title: 'Mark as No-Show?',
                                message: `Mark ${r.customerName} (${r.reservationNumber}) as a no-show and release Table ${r.table?.tableNumber}?`,
                              })
                            }
                            title="Mark No-Show"
                            className="rounded-lg border border-amber-300 p-1.5 text-amber-700 hover:bg-amber-50"
                          >
                            <AlertTriangle className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {['CONFIRMED', 'ARRIVED'].includes(r.status) && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmAction({
                                reservation: r,
                                nextStatus: 'CANCELLED',
                                title: 'Cancel Reservation?',
                                message: `Cancel reservation ${r.reservationNumber} for ${r.customerName}?`,
                              })
                            }
                            title="Cancel Reservation"
                            className="rounded-lg border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ReservationDetailModal
        reservation={selectedReservation}
        onClose={() => setSelectedReservation(null)}
        onStatusChange={handleStatusUpdate}
        updating={updating}
        canManage
      />

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={confirmAction?.title}
        message={confirmAction?.message}
        confirmLabel="Confirm"
        loading={updating}
        onConfirm={() =>
          handleStatusUpdate(confirmAction.reservation.id, confirmAction.nextStatus)
        }
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
