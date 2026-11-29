import React, { useState, useEffect, useCallback } from 'react';
import { Calendar, Clock, Users, RefreshCw, CheckCircle2 } from 'lucide-react';
import api from '../../services/api';
import { getSocket } from '../../services/socket';
import { useToast } from '../../context/ToastContext';
import InteractiveTableMap from '../../components/InteractiveTableMap';

export default function AdminLiveBookingPage() {
  const toast = useToast();
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [time, setTime] = useState(() => {
    const d = new Date(Date.now() + 3600000);
    return `${String(d.getHours()).padStart(2, '0')}:00`;
  });
  const [guestCount, setGuestCount] = useState(2);
  const [availabilityData, setAvailabilityData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedTable, setSelectedTable] = useState(null);

  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const fetchAvailability = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get(
        `/tables/availability?date=${encodeURIComponent(date)}&time=${encodeURIComponent(
          time
        )}&guests=${guestCount}`
      );
      setAvailabilityData(res.data.data);
    } catch {
      toast.error('Failed to load table availability');
    } finally {
      setLoading(false);
    }
  }, [date, time, guestCount]);

  useEffect(() => {
    fetchAvailability();
    const socket = getSocket();
    socket.on('booking:availability-changed', fetchAvailability);
    socket.on('table:updated', fetchAvailability);
    return () => {
      socket.off('booking:availability-changed', fetchAvailability);
      socket.off('table:updated', fetchAvailability);
    };
  }, [fetchAvailability]);

  const handleBook = async (e) => {
    e.preventDefault();
    if (!selectedTable) {
      toast.error('Please select an available table on the map');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post('/reservations', {
        tableId: selectedTable.id,
        date,
        time,
        guestCount: Number(guestCount),
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        notes: notes.trim() || null,
      });
      toast.success(`Booked ${res.data.data.reservationNumber} for ${selectedTable.tableNumber}`);
      setSelectedTable(null);
      setCustomerName('');
      setCustomerPhone('');
      setNotes('');
      fetchAvailability();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Booking failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-[#164B3B] dark:text-[#F8F5EE]">
            Live Table Booking Desk
          </h1>
          <p className="text-xs text-slate-500">
            Staff interactive floor map for walk-in and phone reservations with real-time conflict checking.
          </p>
        </div>
        <button
          type="button"
          onClick={fetchAvailability}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#164B3B] px-4 py-2.5 text-xs font-extrabold text-[#F8F5EE] hover:bg-[#0F352A]"
        >
          <RefreshCw className={`h-3.5 w-3.5 text-[#C9A45C] ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Map</span>
        </button>
      </div>

      {/* Controls */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] p-4 sm:grid-cols-3">
        <div>
          <label className="flex items-center gap-1 text-xs font-bold text-[#164B3B] dark:text-[#DFC180]">
            <Calendar className="h-3.5 w-3.5 text-[#C9A45C]" /> Date
          </label>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-3 py-2 text-xs font-bold"
          />
        </div>
        <div>
          <label className="flex items-center gap-1 text-xs font-bold text-[#164B3B] dark:text-[#DFC180]">
            <Clock className="h-3.5 w-3.5 text-[#C9A45C]" /> Arrival Time
          </label>
          <input
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-3 py-2 text-xs font-bold"
          />
        </div>
        <div>
          <label className="flex items-center gap-1 text-xs font-bold text-[#164B3B] dark:text-[#DFC180]">
            <Users className="h-3.5 w-3.5 text-[#C9A45C]" /> Guests
          </label>
          <input
            type="number"
            min={1}
            max={30}
            value={guestCount}
            onChange={(e) => setGuestCount(Number(e.target.value))}
            className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-3 py-2 text-xs font-bold"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <InteractiveTableMap
            tables={availabilityData?.tables || []}
            selectedTableId={selectedTable?.id || ''}
            onSelectTable={setSelectedTable}
            guestCount={guestCount}
            loading={loading}
          />
        </div>

        <form
          onSubmit={handleBook}
          className="lg:col-span-4 h-fit rounded-3xl border border-[#C9A45C]/40 bg-white dark:bg-[#18211D] p-5 space-y-4 shadow-sm"
        >
          <h3 className="text-base font-extrabold text-[#164B3B] dark:text-[#DFC180]">
            {selectedTable ? `Reserve ${selectedTable.tableNumber}` : 'Select a Green Table'}
          </h3>
          <div>
            <label className="block text-xs font-bold">Customer Name *</label>
            <input
              type="text"
              required
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Guest Name"
              className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-3 py-2 text-xs font-semibold"
            />
          </div>
          <div>
            <label className="block text-xs font-bold">Phone *</label>
            <input
              type="tel"
              required
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="+855 ..."
              className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-3 py-2 text-xs font-semibold"
            />
          </div>
          <div>
            <label className="block text-xs font-bold">Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Walk-in / phone call request..."
              className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-3 py-2 text-xs font-medium"
            />
          </div>
          <button
            type="submit"
            disabled={submitting || !selectedTable}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#164B3B] py-3 text-xs font-extrabold text-[#F8F5EE] hover:bg-[#0F352A] disabled:bg-slate-300"
          >
            <CheckCircle2 className="h-4 w-4 text-[#C9A45C]" />
            <span>{submitting ? 'Booking...' : 'Confirm Reservation'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
