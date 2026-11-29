import React, { useState, useEffect, useCallback } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  UtensilsCrossed,
  ShoppingBag,
  Clock,
  QrCode,
  Calendar,
  CheckCircle2,
  X,
  Users,
  Home,
  User,
  Sun,
  Moon,
  MapPin,
} from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import api from '../services/api';
import { RESTAURANT_BRAND, PLACEHOLDER_ASSETS } from '../config/assets';

export default function CustomerLayout({ onOpenCart }) {
  const { itemCount, subtotal, tableNumber, tableToken } = useCart();
  const { user } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();

  const [restaurant, setRestaurant] = useState(null);
  const [bookingOpen, setBookingOpen] = useState(false);
  const [bookingSuccess, setBookingSuccess] = useState(null);
  const [bookingError, setBookingError] = useState('');
  const [submittingBooking, setSubmittingBooking] = useState(false);
  const [availableTables, setAvailableTables] = useState([]);
  const [loadingTables, setLoadingTables] = useState(false);

  const defaultDate = new Date(Date.now() + 3600000).toISOString().slice(0, 10);
  const defaultTime = (() => {
    const d = new Date(Date.now() + 3600000);
    return `${String(d.getHours()).padStart(2, '0')}:00`;
  })();

  const [bookingForm, setBookingForm] = useState({
    tableId: '',
    customerName: user?.fullName || '',
    customerPhone: user?.phone || '',
    customerEmail: user?.email || '',
    guestCount: 2,
    date: defaultDate,
    time: defaultTime,
    notes: '',
  });

  useEffect(() => {
    api
      .get('/settings')
      .then((res) => setRestaurant(res.data.data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (user && user.role === 'CUSTOMER') {
      setBookingForm((prev) => ({
        ...prev,
        customerName: prev.customerName || user.fullName || '',
        customerPhone: prev.customerPhone || user.phone || '',
        customerEmail: prev.customerEmail || user.email || '',
      }));
    }
  }, [user]);

  const fetchModalAvailability = useCallback(async (date, time, guests) => {
    setLoadingTables(true);
    try {
      const res = await api.get(
        `/tables/availability?date=${encodeURIComponent(date)}&time=${encodeURIComponent(
          time
        )}&guests=${Number(guests) || 2}`
      );
      const list = res.data.data?.tables || [];
      setAvailableTables(list);
      setBookingForm((prev) => {
        const stillValid = list.some((t) => t.id === prev.tableId && t.isBookable);
        if (stillValid) return prev;
        const firstAvailable = list.find((t) => t.isBookable);
        return { ...prev, tableId: firstAvailable?.id || '' };
      });
    } catch {
      // ignore if offline
    } finally {
      setLoadingTables(false);
    }
  }, []);

  useEffect(() => {
    if (bookingOpen && !bookingSuccess) {
      fetchModalAvailability(bookingForm.date, bookingForm.time, bookingForm.guestCount);
    }
  }, [bookingOpen, bookingSuccess, bookingForm.date, bookingForm.time, bookingForm.guestCount, fetchModalAvailability]);

  const handleBookingSubmit = async (e) => {
    e.preventDefault();
    setBookingError('');
    setSubmittingBooking(true);
    try {
      const res = await api.post('/tables/reservations', {
        tableId: bookingForm.tableId || null,
        customerName: bookingForm.customerName,
        customerPhone: bookingForm.customerPhone,
        customerEmail: bookingForm.customerEmail || null,
        guestCount: Number(bookingForm.guestCount),
        date: bookingForm.date,
        time: bookingForm.time,
        notes: bookingForm.notes,
      });
      setBookingSuccess(res.data.data);
      toast.success(`Reservation ${res.data.data.reservationNumber || ''} confirmed!`);
    } catch (err) {
      const msg =
        err.response?.data?.message || 'Unable to complete table reservation. Please try again.';
      setBookingError(msg);
      toast.error(msg);
    } finally {
      setSubmittingBooking(false);
    }
  };

  const openBookingModal = () => {
    setBookingSuccess(null);
    setBookingError('');
    setBookingOpen(true);
  };

  const brandName = restaurant?.name || RESTAURANT_BRAND.name;

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF9F5] dark:bg-[#111714] text-[#202824] dark:text-[#F8F5EE] pb-28 md:pb-12 transition-colors">
      {/* Slim Khmer Gold Cultural Accent Top Bar */}
      <div className="khmer-gold-trim h-1 w-full sticky top-0 z-40" />

      {/* Modern Khmer Customer Header (No Staff Portal Links) */}
      <header className="sticky top-1 z-30 border-b border-[#C9A45C]/30 bg-white/95 dark:bg-[#18211D]/95 backdrop-blur-md shadow-[0_2px_14px_rgba(22,75,59,0.06)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
          <Link to="/" className="flex items-center gap-3 min-w-0 group">
            <div className="rounded-full p-0.5 bg-gradient-to-tr from-[#A6833E] via-[#DFC180] to-[#C9A45C] shrink-0 shadow-sm">
              <img
                src={PLACEHOLDER_ASSETS.logo}
                alt={brandName}
                className="h-10 w-10 sm:h-11 sm:w-11 rounded-full object-cover bg-[#164B3B]"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-baseline gap-2">
                <span className="font-khmer-moul text-sm sm:text-base text-[#164B3B] dark:text-[#DFC180] leading-none">
                  {RESTAURANT_BRAND.khmerName}
                </span>
                <span className="font-brand-serif text-base sm:text-lg font-extrabold tracking-wider text-[#A6833E] dark:text-[#C9A45C] truncate">
                  {brandName}
                </span>
              </div>
              <span className="mt-0.5 block truncate text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {RESTAURANT_BRAND.tagline}
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-1.5 sm:gap-2.5">
            {tableNumber && tableToken && (
              <div className="hidden sm:flex items-center gap-1.5 rounded-full bg-[#164B3B] border border-[#C9A45C]/50 px-3 py-1 text-xs font-extrabold text-[#F8F5EE] shadow-xs">
                <QrCode className="h-3.5 w-3.5 text-[#C9A45C] shrink-0" />
                <span>Table {tableNumber}</span>
              </div>
            )}

            <nav className="hidden md:flex items-center gap-1">
              <Link
                to="/"
                className={`rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
                  location.pathname === '/'
                    ? 'bg-[#164B3B] text-[#F8F5EE] shadow-xs'
                    : 'text-[#202824] dark:text-[#F8F5EE] hover:bg-[#F8F5EE] dark:hover:bg-white/10'
                }`}
              >
                Home
              </Link>
              <Link
                to="/menu"
                className={`rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
                  location.pathname.startsWith('/menu')
                    ? 'bg-[#164B3B] text-[#F8F5EE] shadow-xs'
                    : 'text-[#202824] dark:text-[#F8F5EE] hover:bg-[#F8F5EE] dark:hover:bg-white/10'
                }`}
              >
                Menu
              </Link>
              <Link
                to="/reserve"
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
                  location.pathname.startsWith('/reserve')
                    ? 'bg-[#164B3B] text-[#F8F5EE] shadow-xs'
                    : 'text-[#202824] dark:text-[#F8F5EE] hover:bg-[#F8F5EE] dark:hover:bg-white/10'
                }`}
              >
                <MapPin className="h-3.5 w-3.5 text-[#C9A45C]" />
                <span>Live Table Map</span>
              </Link>
              <button
                type="button"
                onClick={openBookingModal}
                className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold text-[#202824] dark:text-[#F8F5EE] hover:bg-[#F8F5EE] dark:hover:bg-white/10 transition"
              >
                <Calendar className="h-3.5 w-3.5 text-[#C9A45C]" />
                <span>Book Table</span>
              </button>
              <Link
                to="/track"
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
                  location.pathname.startsWith('/track')
                    ? 'bg-[#164B3B] text-[#F8F5EE] shadow-xs'
                    : 'text-[#202824] dark:text-[#F8F5EE] hover:bg-[#F8F5EE] dark:hover:bg-white/10'
                }`}
              >
                <Clock className="h-3.5 w-3.5 text-[#C9A45C]" />
                <span>Orders</span>
              </Link>
              <Link
                to="/account"
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
                  location.pathname.startsWith('/account')
                    ? 'bg-[#164B3B] text-[#F8F5EE] shadow-xs'
                    : 'text-[#202824] dark:text-[#F8F5EE] hover:bg-[#F8F5EE] dark:hover:bg-white/10'
                }`}
              >
                <User className="h-3.5 w-3.5 text-[#C9A45C]" />
                <span>{user?.role === 'CUSTOMER' ? user.fullName.split(' ')[0] : 'Account'}</span>
              </Link>
            </nav>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="rounded-xl border border-slate-200 dark:border-[#27352E] p-2 text-[#164B3B] dark:text-[#DFC180] hover:bg-[#F8F5EE] dark:hover:bg-white/10 transition"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {onOpenCart && (
              <button
                type="button"
                onClick={onOpenCart}
                className="relative inline-flex items-center gap-1.5 rounded-xl bg-[#C9A45C] px-3.5 py-2 text-xs font-extrabold text-[#164B3B] shadow-sm transition active:scale-95 hover:bg-[#DFC180]"
              >
                <ShoppingBag className="h-4 w-4" />
                <span className="hidden sm:inline">Cart</span>
                {itemCount > 0 && (
                  <span className="rounded-full bg-[#164B3B] px-1.5 py-0.5 text-[11px] font-extrabold text-[#F8F5EE]">
                    {itemCount}
                  </span>
                )}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        <Outlet />
      </main>

      {/* Mobile Floating Sticky Cart Summary Bar */}
      {itemCount > 0 && onOpenCart && (
        <div className="fixed bottom-16 left-0 right-0 z-30 px-3.5 pb-2.5 md:hidden">
          <button
            type="button"
            onClick={onOpenCart}
            className="flex w-full items-center justify-between rounded-2xl bg-[#164B3B] border border-[#C9A45C]/60 px-4 py-3.5 text-[#F8F5EE] shadow-xl active:scale-[0.99]"
          >
            <div className="flex items-center gap-2.5">
              <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-[#C9A45C] px-1.5 text-xs font-extrabold text-[#164B3B]">
                {itemCount}
              </span>
              <span className="text-sm font-extrabold">View Order Cart</span>
            </div>
            <span className="text-sm font-extrabold text-[#DFC180]">
              ${subtotal.toFixed(2)}
            </span>
          </button>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar (Customer Only) */}
      <div className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t border-[#C9A45C]/30 bg-white/95 dark:bg-[#18211D]/95 py-2 backdrop-blur-md shadow-[0_-2px_12px_rgba(22,75,59,0.06)] md:hidden">
        <Link
          to="/"
          className={`flex flex-1 flex-col items-center gap-0.5 py-1 text-[10px] font-extrabold ${
            location.pathname === '/' ? 'text-[#164B3B] dark:text-[#DFC180]' : 'text-slate-400'
          }`}
        >
          <Home className="h-5 w-5" />
          <span>Home</span>
        </Link>

        <Link
          to="/menu"
          className={`flex flex-1 flex-col items-center gap-0.5 py-1 text-[10px] font-extrabold ${
            location.pathname.startsWith('/menu')
              ? 'text-[#164B3B] dark:text-[#DFC180]'
              : 'text-slate-400'
          }`}
        >
          <UtensilsCrossed className="h-5 w-5" />
          <span>Menu</span>
        </Link>

        <Link
          to="/reserve"
          className={`flex flex-1 flex-col items-center gap-0.5 py-1 text-[10px] font-extrabold ${
            location.pathname.startsWith('/reserve')
              ? 'text-[#164B3B] dark:text-[#DFC180]'
              : 'text-slate-400'
          }`}
        >
          <Calendar className="h-5 w-5" />
          <span>Reserve</span>
        </Link>

        <button
          type="button"
          onClick={onOpenCart}
          className="relative flex flex-1 flex-col items-center gap-0.5 py-1 text-[10px] font-extrabold text-slate-500 dark:text-slate-300"
        >
          <div className="relative">
            <ShoppingBag className="h-5 w-5" />
            {itemCount > 0 && (
              <span className="absolute -right-2 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#C9A45C] px-1 text-[9px] font-extrabold text-[#164B3B]">
                {itemCount}
              </span>
            )}
          </div>
          <span>Cart</span>
        </button>

        <Link
          to="/track"
          className={`flex flex-1 flex-col items-center gap-0.5 py-1 text-[10px] font-extrabold ${
            location.pathname.startsWith('/track')
              ? 'text-[#164B3B] dark:text-[#DFC180]'
              : 'text-slate-400'
          }`}
        >
          <Clock className="h-5 w-5" />
          <span>Status</span>
        </Link>
      </div>

      {/* Quick Table Reservation Modal (Includes Live Availability & Link to Full Floor Map) */}
      {bookingOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#202824]/65 p-0 sm:p-4 backdrop-blur-xs animate-backdrop-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setBookingOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#18211D] p-5 sm:p-6 shadow-2xl max-h-[88vh] overflow-y-auto border-t-4 border-[#C9A45C] animate-sheet-up">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-[#27352E] pb-3">
              <div className="flex items-center gap-2">
                <Calendar className="h-5 w-5 text-[#C9A45C]" />
                <h2 className="text-lg font-extrabold text-[#164B3B] dark:text-[#F8F5EE]">
                  Reserve a Dining Table
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setBookingOpen(false)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {bookingSuccess ? (
              <div className="py-5 text-center space-y-4">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                  <CheckCircle2 className="h-7 w-7" />
                </div>
                <div>
                  <span className="inline-block rounded-full bg-emerald-100 px-3 py-0.5 text-[11px] font-extrabold text-emerald-800">
                    CONFIRMED · AUTO-APPROVED
                  </span>
                  <h3 className="mt-2 text-xl font-extrabold text-[#164B3B] dark:text-[#F8F5EE]">
                    Table Reserved!
                  </h3>
                  <p className="mt-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Reservation <strong>{bookingSuccess.reservationNumber}</strong> is confirmed for{' '}
                    <strong>{bookingSuccess.customerName}</strong>.
                  </p>
                </div>
                <div className="rounded-2xl border border-[#C9A45C]/35 bg-[#F8F5EE] dark:bg-[#111714] p-4 text-left text-xs space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Reservation #:</span>
                    <span className="font-mono font-extrabold text-[#164B3B] dark:text-[#DFC180]">
                      {bookingSuccess.reservationNumber}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Table:</span>
                    <span className="font-extrabold">
                      {bookingSuccess.table?.tableNumber} ({bookingSuccess.table?.name})
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Guests:</span>
                    <span className="font-extrabold">{bookingSuccess.guestCount} Guests</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Date & Time:</span>
                    <span className="font-extrabold">
                      {new Date(bookingSuccess.reservationTime).toLocaleString()}
                    </span>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setBookingOpen(false)}
                    className="flex-1 rounded-xl bg-[#164B3B] py-3 text-xs font-extrabold text-[#F8F5EE] hover:bg-[#0F352A]"
                  >
                    Done
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBookingOpen(false);
                      navigate('/reserve');
                    }}
                    className="flex-1 rounded-xl border border-[#C9A45C] py-3 text-xs font-extrabold text-[#164B3B] dark:text-[#DFC180]"
                  >
                    View Floor Map
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleBookingSubmit} className="mt-4 space-y-4">
                <div className="flex items-center justify-between rounded-xl bg-[#F8F5EE] dark:bg-[#111714] px-3.5 py-2.5 text-xs">
                  <span className="font-semibold text-slate-600 dark:text-slate-300">
                    Want the visual cinema-style seat map?
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setBookingOpen(false);
                      navigate('/reserve');
                    }}
                    className="font-extrabold text-[#164B3B] dark:text-[#DFC180] underline"
                  >
                    Open Live Floor Map →
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-xs font-bold">Date *</label>
                    <input
                      type="date"
                      required
                      value={bookingForm.date}
                      min={new Date().toISOString().slice(0, 10)}
                      onChange={(e) => setBookingForm({ ...bookingForm, date: e.target.value })}
                      className="mt-1 w-full rounded-xl border-2 border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-2.5 py-2 text-xs font-semibold focus:border-[#C9A45C] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold">Time *</label>
                    <input
                      type="time"
                      required
                      value={bookingForm.time}
                      onChange={(e) => setBookingForm({ ...bookingForm, time: e.target.value })}
                      className="mt-1 w-full rounded-xl border-2 border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-2.5 py-2 text-xs font-semibold focus:border-[#C9A45C] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold">Guests *</label>
                    <div className="relative mt-1">
                      <Users className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="number"
                        min={1}
                        max={20}
                        required
                        value={bookingForm.guestCount}
                        onChange={(e) =>
                          setBookingForm({ ...bookingForm, guestCount: Number(e.target.value) })
                        }
                        className="w-full rounded-xl border-2 border-slate-200 dark:border-[#27352E] dark:bg-[#111714] py-2 pl-8 pr-2 text-xs font-bold focus:border-[#C9A45C] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1">
                    Select Available Table {loadingTables ? '(Checking...)' : '*'}
                  </label>
                  <div className="grid grid-cols-2 gap-2 max-h-36 overflow-y-auto pr-1">
                    {availableTables.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        disabled={!t.isBookable}
                        onClick={() => setBookingForm({ ...bookingForm, tableId: t.id })}
                        className={`rounded-xl border p-2 text-left text-[11px] transition ${
                          bookingForm.tableId === t.id
                            ? 'border-[#C9A45C] bg-[#164B3B] text-[#F8F5EE]'
                            : t.isBookable
                            ? 'border-emerald-300 bg-emerald-50/70 text-emerald-950 hover:border-[#164B3B] dark:bg-emerald-950/30 dark:text-emerald-100'
                            : 'border-slate-200 bg-slate-100 text-slate-400 cursor-not-allowed dark:bg-slate-800/40'
                        }`}
                      >
                        <div className="flex items-center justify-between font-extrabold">
                          <span>{t.tableNumber}</span>
                          <span>{t.capacity} seats</span>
                        </div>
                        <p className="truncate opacity-80">
                          {t.isBookable ? t.floorZone : t.unavailableReason || t.bookingStatus}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-bold">Your Name *</label>
                    <input
                      type="text"
                      required
                      value={bookingForm.customerName}
                      onChange={(e) =>
                        setBookingForm({ ...bookingForm, customerName: e.target.value })
                      }
                      placeholder="Full Name"
                      className="mt-1 w-full rounded-xl border-2 border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-3 py-2 text-sm font-semibold focus:border-[#C9A45C] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold">Phone Number *</label>
                    <input
                      type="tel"
                      required
                      value={bookingForm.customerPhone}
                      onChange={(e) =>
                        setBookingForm({ ...bookingForm, customerPhone: e.target.value })
                      }
                      placeholder="+855 12 ..."
                      className="mt-1 w-full rounded-xl border-2 border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-3 py-2 text-sm font-semibold focus:border-[#C9A45C] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold">Special Requests (Optional)</label>
                  <textarea
                    rows={2}
                    value={bookingForm.notes}
                    onChange={(e) => setBookingForm({ ...bookingForm, notes: e.target.value })}
                    placeholder="Garden patio, baby chair, birthday setup..."
                    className="mt-1 w-full rounded-xl border-2 border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-3 py-2 text-sm font-medium focus:border-[#C9A45C] focus:outline-none"
                  />
                </div>

                {bookingError && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-bold text-rose-700">
                    {bookingError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submittingBooking || !bookingForm.tableId}
                  className="w-full rounded-xl bg-[#164B3B] py-3.5 text-sm font-extrabold text-[#F8F5EE] shadow-md hover:bg-[#0F352A] active:scale-[0.99] disabled:bg-slate-400"
                >
                  {submittingBooking ? 'Confirming Reservation...' : 'Confirm Instant Table Booking'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
