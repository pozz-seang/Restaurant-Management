import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Calendar,
  Clock,
  Users,
  CheckCircle2,
  Search,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UtensilsCrossed,
} from 'lucide-react';
import api from '../../services/api';
import { getSocket } from '../../services/socket';
import { useAuth } from '../../context/AuthContext';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import KhmerSectionHeader from '../../components/KhmerSectionHeader';
import InteractiveTableMap from '../../components/InteractiveTableMap';
import PhoneInput from '../../components/PhoneInput';
import {
  cleanPhoneValue,
  generateBookingSlots,
  validateCambodianPhone,
} from '../../utils/validation';
import { getPhnomPenhTodayDateStr, formatPhnomPenhDate, formatReservationSlot } from '../../utils/datetime';
import { OPENING_HOURS_EN, OPENING_HOURS_KM, RESTAURANT_CONFIG } from '../../config/restaurantConfig';

const QUICK_TIME_SLOTS = [
  '11:00',
  '12:00',
  '13:00',
  '17:30',
  '18:30',
  '19:30',
  '20:30',
];
const DEVICE_BOOKING_PROFILE_KEY = 'rms_recent_booking_guest';

export default function LiveBookingPage() {
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const { bookingSelection, updateBookingSelection } = useCart();
  const toast = useToast();

  const date = bookingSelection.date;
  const time = bookingSelection.time;
  const guestCount = bookingSelection.guestCount;
  const durationMinutes = bookingSelection.durationMinutes;

  const setDate = (nextDate) => updateBookingSelection({ date: nextDate });
  const setTime = (nextTime) => updateBookingSelection({ time: nextTime });
  const setGuestCount = (nextGuests) => updateBookingSelection({ guestCount: Number(nextGuests) || 2 });
  const setDurationMinutes = (nextDuration) =>
    updateBookingSelection({ durationMinutes: Number(nextDuration) || 90 });

  const [restaurant, setRestaurant] = useState(null);
  const [availabilityData, setAvailabilityData] = useState(null);
  const [loadingMap, setLoadingMap] = useState(true);
  const [selectedTable, setSelectedTable] = useState(null);

  const [customerName, setCustomerName] = useState(user?.fullName || '');
  const [customerPhone, setCustomerPhone] = useState(cleanPhoneValue(user?.phone));
  const [customerEmail, setCustomerEmail] = useState(user?.email || '');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [bookingError, setBookingError] = useState('');
  const [confirmedReservation, setConfirmedReservation] = useState(null);

  // Recent guest quick-fill stored locally on this device
  const [savedDeviceGuest, setSavedDeviceGuest] = useState(() => {
    try {
      const raw = localStorage.getItem(DEVICE_BOOKING_PROFILE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  // Lookup existing reservation state [UI-11]
  const [lookupNumber, setLookupNumber] = useState('');
  const [lookupPhone, setLookupPhone] = useState('');
  const [lookupResult, setLookupResult] = useState(null);
  const [lookupError, setLookupError] = useState('');
  const [hasSearchedLookup, setHasSearchedLookup] = useState(false);
  const [searchingLookup, setSearchingLookup] = useState(false);

  // Sync URL params once on mount if provided from HomePage
  useEffect(() => {
    const paramDate = searchParams.get('date');
    const paramTime = searchParams.get('time');
    const paramGuests = searchParams.get('guests');
    if (paramDate || paramTime || paramGuests) {
      updateBookingSelection({
        ...(paramDate ? { date: paramDate } : {}),
        ...(paramTime ? { time: paramTime } : {}),
        ...(paramGuests ? { guestCount: Number(paramGuests) || 2 } : {}),
      });
    }
  }, []);

  useEffect(() => {
    api
      .get('/settings')
      .then((res) => setRestaurant(res.data.data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (user && user.role === 'CUSTOMER') {
      const cleaned = cleanPhoneValue(user.phone);
      setCustomerName((prev) => prev || user.fullName || '');
      setCustomerPhone((prev) => cleanPhoneValue(prev) || cleaned);
      setCustomerEmail((prev) => prev || user.email || '');
    }
  }, [user]);

  const timeSlots = generateBookingSlots({ date, durationMinutes });

  const fetchAvailability = useCallback(async () => {
    setLoadingMap(true);
    try {
      const res = await api.get(
        `/tables/availability?date=${encodeURIComponent(date)}&time=${encodeURIComponent(
          time
        )}&guests=${guestCount}&durationMinutes=${durationMinutes}`
      );
      const data = res.data.data;
      setAvailabilityData(data);
      if (data?.tables) {
        setSelectedTable((prev) => {
          if (!prev) return null;
          const updated = data.tables.find((t) => t.id === prev.id);
          return updated && updated.isBookable ? updated : null;
        });
      }
    } catch (err) {
      toast.error('Failed to load live table availability');
    } finally {
      setLoadingMap(false);
    }
  }, [date, time, guestCount, durationMinutes]);

  useEffect(() => {
    fetchAvailability();
  }, [fetchAvailability]);

  useEffect(() => {
    const socket = getSocket();
    const refresh = () => fetchAvailability();
    socket.on('booking:availability-changed', refresh);
    socket.on('table:updated', refresh);
    return () => {
      socket.off('booking:availability-changed', refresh);
      socket.off('table:updated', refresh);
    };
  }, [fetchAvailability]);

  const handleConfirmBooking = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setBookingError('');

    if (!selectedTable) {
      setBookingError('Please select an available green table on the floor map.');
      return;
    }

    const phoneValidation = validateCambodianPhone(customerPhone, { required: true });
    if (!phoneValidation.valid) {
      setBookingError(`${phoneValidation.error} · ${phoneValidation.errorKm}`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.post('/tables/reservations', {
        tableId: selectedTable.id,
        date,
        time,
        durationMinutes,
        guestCount: Number(guestCount),
        customerName: customerName.trim(),
        customerPhone: phoneValidation.canonical,
        customerEmail: customerEmail.trim() || null,
        notes: notes.trim() || null,
      });

      const created = res.data.data;
      try {
        const profile = {
          name: customerName.trim(),
          phone: phoneValidation.formatted || customerPhone.trim(),
        };
        localStorage.setItem(DEVICE_BOOKING_PROFILE_KEY, JSON.stringify(profile));
        setSavedDeviceGuest(profile);
      } catch {
        // ignore storage restrictions
      }
      setConfirmedReservation(created);
      setSelectedTable(null);
      toast.success(`Reservation ${created.reservationNumber} confirmed!`);
      fetchAvailability();
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } catch (err) {
      const msg =
        err.response?.data?.message ||
        'Could not complete reservation. The table may have just been booked by another guest.';
      setBookingError(msg);
      toast.error(msg);
      fetchAvailability();
    } finally {
      setSubmitting(false);
    }
  };

  const handleLookup = async (e) => {
    e.preventDefault();
    setHasSearchedLookup(true);
    setLookupError('');
    setLookupResult(null);
    const phoneValidation = validateCambodianPhone(lookupPhone, { required: true });
    if (!phoneValidation.valid) {
      setLookupError(phoneValidation.error);
      return;
    }
    setSearchingLookup(true);
    try {
      const res = await api.get(
        `/reservations/lookup/${encodeURIComponent(lookupNumber.trim())}?phone=${encodeURIComponent(
          phoneValidation.canonical || lookupPhone.trim()
        )}`
      );
      setLookupResult(res.data.data);
    } catch (err) {
      setLookupError(err.response?.data?.message || 'Reservation not found.');
    } finally {
      setSearchingLookup(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 pt-6 pb-24 md:pb-10 sm:px-6 space-y-8">
      <KhmerSectionHeader
        khmerLabel="ការកក់តុផ្ទាល់ · ច្បាស់លាស់ និងរហ័ស"
        title="Live Table Booking"
        subtitle="Select your date, arrival time, and guests to pick your exact table on our interactive floor map. Bookings are automatically approved."
        rightSlot={
          <button
            type="button"
            onClick={fetchAvailability}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#C9A45C]/45 bg-white dark:bg-[#18211D] px-3.5 py-2 text-xs font-extrabold text-[#164B3B] dark:text-[#DFC180] hover:bg-[#F8F5EE]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingMap ? 'animate-spin' : ''}`} />
            <span>Refresh Availability</span>
          </button>
        }
      />

      {/* Confirmed Booking Ticket */}
      {confirmedReservation && (
        <div className="overflow-hidden rounded-3xl border-2 border-emerald-500 bg-white dark:bg-[#18211D] shadow-xl animate-content-fade">
          <div className="bg-[#164B3B] px-6 py-4 text-[#F8F5EE] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-7 w-7 text-[#C9A45C]" />
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#DFC180]">
                  Automatic Reservation Approved
                </p>
                <h3 className="text-lg font-extrabold">
                  Booking Confirmed — {confirmedReservation.reservationNumber}
                </h3>
              </div>
            </div>
            <span className="rounded-full bg-emerald-500 px-3 py-1 text-xs font-extrabold text-white">
              {confirmedReservation.status}
            </span>
          </div>

          <div className="p-6 grid grid-cols-1 gap-4 sm:grid-cols-4 text-xs">
            <div className="rounded-2xl bg-[#F8F5EE] dark:bg-[#111714] p-3.5">
              <p className="text-slate-500">Table</p>
              <p className="mt-0.5 text-sm font-extrabold text-[#164B3B] dark:text-[#DFC180]">
                {confirmedReservation.table?.tableNumber} · {confirmedReservation.table?.name}
              </p>
            </div>
            <div className="rounded-2xl bg-[#F8F5EE] dark:bg-[#111714] p-3.5">
              <p className="text-slate-500">Arrival Date & Time</p>
              <p className="mt-0.5 text-sm font-extrabold">
                {new Date(confirmedReservation.reservationTime).toLocaleString()}
              </p>
            </div>
            <div className="rounded-2xl bg-[#F8F5EE] dark:bg-[#111714] p-3.5">
              <p className="text-slate-500">Party & Guest</p>
              <p className="mt-0.5 text-sm font-extrabold">
                {confirmedReservation.guestCount} Guests · {confirmedReservation.customerName}
              </p>
            </div>
            <div className="flex flex-col justify-center gap-2">
              <Link
                to="/menu"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#164B3B] py-2.5 text-xs font-extrabold text-[#F8F5EE] hover:bg-[#0F352A]"
              >
                <UtensilsCrossed className="h-3.5 w-3.5 text-[#C9A45C]" />
                <span>Preview Menu</span>
              </Link>
              <button
                type="button"
                onClick={() => setConfirmedReservation(null)}
                className="text-xs font-bold text-slate-500 hover:underline"
              >
                Book another table
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Step 1: Date, Time & Guest Controls */}
      <div className="rounded-3xl border border-[#C9A45C]/30 bg-white dark:bg-[#18211D] p-5 sm:p-6 shadow-2xs space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#164B3B] dark:text-[#DFC180]">
              <Calendar className="h-3.5 w-3.5 text-[#C9A45C]" />
              <span>1. Select Date</span>
            </label>
            <input
              type="date"
              value={date}
              min={getPhnomPenhTodayDateStr()}
              onChange={(e) => setDate(e.target.value)}
              className="mt-1.5 w-full rounded-xl border-2 border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-3.5 py-2.5 text-sm font-bold focus:border-[#C9A45C] focus:outline-none"
            />
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#164B3B] dark:text-[#DFC180]">
              <Clock className="h-3.5 w-3.5 text-[#C9A45C]" />
              <span>2. Arrival Time</span>
            </label>
            <select
              aria-label="Arrival Time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="mt-1.5 w-full rounded-xl border-2 border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3.5 py-2.5 text-sm font-bold focus:border-[#C9A45C] focus:outline-none"
            >
              {timeSlots.map((slot) => (
                <option key={slot.value} value={slot.value} disabled={slot.disabled}>
                  {slot.label} ({slot.value}){slot.disabled ? ' — Past' : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#164B3B] dark:text-[#DFC180]">
              <Users className="h-3.5 w-3.5 text-[#C9A45C]" />
              <span>3. Number of Guests</span>
            </label>
            <select
              value={guestCount}
              onChange={(e) => setGuestCount(Number(e.target.value))}
              className="mt-1.5 w-full rounded-xl border-2 border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3.5 py-2.5 text-sm font-bold focus:border-[#C9A45C] focus:outline-none"
            >
              {[1, 2, 3, 4, 5, 6, 7, 8, 10, 12].map((n) => (
                <option key={n} value={n}>
                  {n} {n === 1 ? 'Guest' : 'Guests'}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-extrabold uppercase tracking-wider text-[#164B3B] dark:text-[#DFC180]">
              Dining Duration
            </label>
            <select
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value))}
              className="mt-1.5 w-full rounded-xl border-2 border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3.5 py-2.5 text-sm font-bold focus:border-[#C9A45C] focus:outline-none"
            >
              <option value={60}>60 Minutes</option>
              <option value={90}>90 Minutes (Standard)</option>
              <option value={120}>120 Minutes</option>
              <option value={180}>180 Minutes (Celebration)</option>
            </select>
          </div>
        </div>

        {/* Operating Hours Bilingual Helper & Quick Arrival Time Pills [UI-9] */}
        <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
              Quick times:
            </span>
            {QUICK_TIME_SLOTS.map((slotVal) => {
              const slotObj = timeSlots.find((s) => s.value === slotVal);
              const isUnavailable = !slotObj || slotObj.disabled;
              return (
                <button
                  key={slotVal}
                  type="button"
                  disabled={isUnavailable}
                  onClick={() => !isUnavailable && setTime(slotVal)}
                  className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-extrabold transition disabled:opacity-40 disabled:cursor-not-allowed ${
                    time === slotVal
                      ? 'bg-[#164B3B] text-[#F8F5EE]'
                      : 'bg-[#F8F5EE] dark:bg-[#111714] text-[#202824] dark:text-slate-300 hover:bg-[#C9A45C]/25'
                  }`}
                >
                  {slotObj?.label || slotVal}
                </button>
              );
            })}
          </div>

          <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            {OPENING_HOURS_EN} ·{' '}
            <span lang="km" className="text-[#A6833E] dark:text-[#DFC180]">
              {OPENING_HOURS_KM}
            </span>
          </p>
        </div>
      </div>

      {/* Step 2 & 3: Interactive Table Map + Right Sidebar (Summary, Check Reservation, Good to know) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <InteractiveTableMap
            tables={availabilityData?.tables || []}
            selectedTableId={selectedTable?.id || ''}
            onSelectTable={(t) => setSelectedTable(t)}
            guestCount={guestCount}
            loading={loadingMap}
          />
        </div>

        <div className="lg:col-span-4 space-y-5">
          <div className="rounded-3xl border-2 border-[#C9A45C]/40 bg-white dark:bg-[#18211D] p-5 sm:p-6 shadow-lg space-y-5">
            <div className="border-b border-slate-100 dark:border-[#27352E] pb-3">
              <span className="inline-flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wider text-[#A6833E] dark:text-[#DFC180]">
                <Sparkles className="h-3.5 w-3.5 text-[#C9A45C]" />
                Booking Summary
              </span>
              <h3 className="mt-0.5 text-lg font-extrabold text-[#164B3B] dark:text-[#F8F5EE]">
                {selectedTable
                  ? `${selectedTable.tableNumber} — ${selectedTable.name}`
                  : 'Select a Green Table'}
              </h3>
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {date} at {time} · {guestCount} Guest(s) · {durationMinutes} mins
              </p>
            </div>

            {selectedTable && (
              <div className="rounded-2xl bg-[#F8F5EE] dark:bg-[#111714] p-3 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">Zone:</span>
                  <span className="font-extrabold">{selectedTable.floorZone}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Seating Capacity:</span>
                  <span className="font-extrabold">{selectedTable.capacity} Seats</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Buffer Protected:</span>
                  <span className="font-extrabold text-emerald-700 dark:text-emerald-400">
                    {availabilityData?.bufferMinutes ?? 15} mins
                  </span>
                </div>
              </div>
            )}

            {savedDeviceGuest && (!customerName || !customerPhone) && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[#C9A45C]/35 bg-[#F8F5EE] dark:bg-[#111714] px-3 py-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setCustomerName(savedDeviceGuest.name);
                    setCustomerPhone(savedDeviceGuest.phone);
                  }}
                  className="text-left font-bold text-[#164B3B] dark:text-[#DFC180] hover:underline"
                >
                  Use recent: {savedDeviceGuest.name} ({savedDeviceGuest.phone})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    localStorage.removeItem(DEVICE_BOOKING_PROFILE_KEY);
                    setSavedDeviceGuest(null);
                  }}
                  className="shrink-0 font-bold text-slate-400 hover:text-rose-500"
                >
                  Forget
                </button>
              </div>
            )}

            <form onSubmit={handleConfirmBooking} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold">Your Full Name *</label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="e.g. Sokha Dara"
                  className="mt-1 w-full rounded-xl border-2 border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-3.5 py-2.5 text-sm font-semibold focus:border-[#C9A45C] focus:outline-none"
                />
              </div>

              <PhoneInput
                id="booking-summary-phone"
                required
                label="Phone Number"
                value={customerPhone}
                onChange={setCustomerPhone}
                placeholder="012 345 678 or +855 12 345 678"
              />

              <div>
                <label className="block text-xs font-bold">Email (Optional)</label>
                <input
                  type="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="mt-1 w-full rounded-xl border-2 border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-3.5 py-2.5 text-sm font-semibold focus:border-[#C9A45C] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold">Special Requests</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Window seat, birthday dessert, high chair..."
                  className="mt-1 w-full rounded-xl border-2 border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-3.5 py-2 text-sm font-medium focus:border-[#C9A45C] focus:outline-none"
                />
              </div>

              {bookingError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 dark:bg-rose-950/40 dark:border-rose-800 p-3 text-xs font-bold text-rose-700 dark:text-rose-300">
                  {bookingError}
                </div>
              )}

              <div className="flex items-center gap-2 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>Instant confirmation — no admin approval wait required.</span>
              </div>

              <button
                type="submit"
                disabled={submitting || !selectedTable}
                className="w-full min-h-[48px] rounded-2xl bg-[#164B3B] py-3.5 text-sm font-extrabold text-[#F8F5EE] shadow-md transition hover:bg-[#0F352A] active:scale-[0.99] disabled:bg-slate-300 disabled:text-slate-500"
              >
                {submitting
                  ? 'Confirming Booking...'
                  : selectedTable
                  ? `Confirm Table ${selectedTable.tableNumber}`
                  : 'Select a Table on Map First'}
              </button>
            </form>
          </div>

          {/* [UI-11a] Compact Check Existing Reservation Card in Right Column */}
          <div className="rounded-3xl border border-[#C9A45C]/30 bg-white dark:bg-[#18211D] p-5 shadow-2xs space-y-3.5">
            <div>
              <h3 className="text-sm font-extrabold text-[#164B3B] dark:text-[#F8F5EE]">
                Check Existing Reservation
              </h3>
              <p lang="km" className="text-[11px] font-bold text-[#A6833E] dark:text-[#DFC180]">
                ពិនិត្យមើលការកក់តុរបស់អ្នក
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Enter your Reservation # and phone number to check status.
              </p>
            </div>

            <form onSubmit={handleLookup} className="space-y-2.5">
              <input
                type="text"
                required
                value={lookupNumber}
                onChange={(e) => {
                  setLookupNumber(e.target.value);
                  if (hasSearchedLookup) setHasSearchedLookup(false);
                }}
                placeholder="Reservation # (e.g. RES-...)"
                className="w-full rounded-xl border-2 border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-3.5 py-2 text-xs font-bold uppercase focus:border-[#C9A45C] focus:outline-none"
              />
              <PhoneInput
                id="lookup-res-phone"
                required
                label=""
                value={lookupPhone}
                onChange={(val) => {
                  setLookupPhone(val);
                  if (hasSearchedLookup) setHasSearchedLookup(false);
                }}
                placeholder="Phone number used for booking"
                inputClassName="text-xs py-2"
              />
              <button
                type="submit"
                disabled={searchingLookup}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#C9A45C] px-4 py-2.5 text-xs font-extrabold text-[#164B3B] hover:bg-[#DFC180] disabled:opacity-60"
              >
                <Search className="h-3.5 w-3.5" />
                <span>{searchingLookup ? 'Checking...' : 'Check Status'}</span>
              </button>
            </form>

            {hasSearchedLookup && lookupError && (
              <p className="text-xs font-bold text-rose-600 dark:text-rose-400">{lookupError}</p>
            )}

            {lookupResult && (
              <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800 bg-[#F8F5EE] dark:bg-[#111714] p-3.5 text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-extrabold text-[#164B3B] dark:text-[#DFC180]">
                    {lookupResult.reservationNumber}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
                      lookupResult.status === 'CANCELLED' || lookupResult.status === 'NO_SHOW'
                        ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                        : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                    }`}
                  >
                    {lookupResult.status}
                  </span>
                </div>
                <p className="font-semibold">
                  {lookupResult.customerName} · Table {lookupResult.table?.tableNumber} (
                  {lookupResult.guestCount} guests)
                </p>
                <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  {formatPhnomPenhDate(lookupResult.reservationTime)} ·{' '}
                  {formatReservationSlot(
                    lookupResult.reservationTime,
                    lookupResult.durationMinutes,
                    lookupResult.endTime
                  )}
                </p>
              </div>
            )}
          </div>

          {/* [UI-11b] Compact Good to know card */}
          <div className="rounded-3xl border border-[#C9A45C]/25 bg-[#F8F5EE] dark:bg-[#18211D] p-5 text-xs space-y-2.5">
            <h3 className="text-sm font-extrabold text-[#164B3B] dark:text-[#DFC180]">
              Good to know · <span lang="km">ព័ត៌មានបន្ថែម</span>
            </h3>
            <ul className="space-y-1.5 text-slate-600 dark:text-slate-300 font-medium list-disc pl-4">
              <li>
                <strong>Hours:</strong> {OPENING_HOURS_EN} (slots every {RESTAURANT_CONFIG.BOOKING_SLOT_STEP_MIN} mins).
              </li>
              <li>
                <strong>Instant Confirmation:</strong> Valid tables lock immediately without manual approval.
              </li>
              <li>
                <strong>Modify or Cancel:</strong> Sign in via{' '}
                <Link to="/account" className="font-bold text-[#164B3B] dark:text-[#DFC180] underline">
                  Account
                </Link>{' '}
                to cancel an upcoming booking, or call the restaurant directly.
              </li>
              <li>
                <strong>Contact:</strong> {restaurant?.phone || 'TODO: Add restaurant phone in Settings'}
                {restaurant?.email ? ` · ${restaurant.email}` : ''}
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
