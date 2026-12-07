import React, { useState, useEffect, useCallback } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  ShoppingBag,
  QrCode,
  Calendar,
  CheckCircle2,
  X,
  Users,
  User,
  Sun,
  Moon,
} from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import api from '../services/api';
import { RESTAURANT_BRAND, PLACEHOLDER_ASSETS } from '../config/assets';
import { getCustomerNavItems } from '../config/navigation';
import {
  formatUsdKhr,
  OPENING_HOURS_EN,
  OPENING_HOURS_KM,
} from '../config/restaurantConfig';
import PhoneInput from '../components/PhoneInput';
import CartDrawer from '../components/CartDrawer';
import {
  cleanPhoneValue,
  generateBookingSlots,
  validateCambodianPhone,
} from '../utils/validation';
import { formatPhnomPenhDateTime, getPhnomPenhTodayDateStr } from '../utils/datetime';

export default function CustomerLayout({ cartOpen, onOpenCart, onCloseCart }) {
  const {
    itemCount,
    subtotal,
    tableNumber,
    tableToken,
    setVerifiedTable,
    clearVerifiedTable,
    setQrCode,
    bookingSelection,
    updateBookingSelection,
  } = useCart();
  const { user } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();

  const [localCartOpen, setLocalCartOpen] = useState(false);
  const isCartControlled = typeof cartOpen === 'boolean';
  const effectiveCartOpen = isCartControlled ? cartOpen : localCartOpen;

  const handleOpenCart = () => {
    if (onOpenCart) onOpenCart();
    if (!isCartControlled) setLocalCartOpen(true);
  };

  const handleCloseCart = () => {
    if (onCloseCart) onCloseCart();
    if (!isCartControlled) setLocalCartOpen(false);
  };

  const handleClearTableBadge = () => {
    clearVerifiedTable();
    const params = new URLSearchParams(location.search);
    if (params.has('table') || params.has('qr')) {
      params.delete('table');
      params.delete('qr');
      const nextSearch = params.toString();
      navigate(`${location.pathname}${nextSearch ? `?${nextSearch}` : ''}`, { replace: true });
    }
  };

  const [restaurant, setRestaurant] = useState(null);
  const [bookingOpen, setBookingOpen] = useState(false);
  const [bookingSuccess, setBookingSuccess] = useState(null);
  const [bookingError, setBookingError] = useState('');
  const [submittingBooking, setSubmittingBooking] = useState(false);
  const [availableTables, setAvailableTables] = useState([]);
  const [loadingTables, setLoadingTables] = useState(false);

  const [bookingForm, setBookingForm] = useState({
    tableId: '',
    customerName: user?.fullName || '',
    customerPhone: cleanPhoneValue(user?.phone),
    customerEmail: user?.email || '',
    notes: '',
  });

  useEffect(() => {
    api
      .get('/settings')
      .then((res) => setRestaurant(res.data.data))
      .catch(() => {});
  }, []);

  // Capture ?table= or ?qr= on ANY customer route so deep-links/in-app tabs never drop table context [M-2]
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const tokenToVerify = params.get('table') || params.get('qr');
    if (!tokenToVerify) return;

    api
      .get(`/qr-codes/verify/${encodeURIComponent(tokenToVerify.trim())}`)
      .then((res) => {
        const verified = res.data.data;
        if (verified?.table) {
          setVerifiedTable({
            token: verified.tableToken || verified.table.tableToken || tokenToVerify.trim(),
            number: verified.table.tableNumber,
            name: verified.table.name,
            code: verified.code,
          });
        } else if (verified?.code) {
          setQrCode(verified.code);
        }
      })
      .catch(() => {
        // DigitalMenuPage shows detailed error banner when applicable
      });
  }, [location.search, setVerifiedTable, setQrCode]);

  useEffect(() => {
    if (user && user.role === 'CUSTOMER') {
      const cleaned = cleanPhoneValue(user.phone);
      setBookingForm((prev) => ({
        ...prev,
        customerName: prev.customerName || user.fullName || '',
        customerPhone: cleanPhoneValue(prev.customerPhone) || cleaned,
        customerEmail: prev.customerEmail || user.email || '',
      }));
    }
  }, [user]);

  const fetchModalAvailability = useCallback(async (date, time, guests, durationMinutes) => {
    setLoadingTables(true);
    try {
      const res = await api.get(
        `/tables/availability?date=${encodeURIComponent(date)}&time=${encodeURIComponent(
          time
        )}&guests=${Number(guests) || 2}&durationMinutes=${Number(durationMinutes) || 90}`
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
      fetchModalAvailability(
        bookingSelection.date,
        bookingSelection.time,
        bookingSelection.guestCount,
        bookingSelection.durationMinutes
      );
    }
  }, [
    bookingOpen,
    bookingSuccess,
    bookingSelection.date,
    bookingSelection.time,
    bookingSelection.guestCount,
    bookingSelection.durationMinutes,
    fetchModalAvailability,
  ]);

  const handleBookingSubmit = async (e) => {
    e.preventDefault();
    if (submittingBooking) return;
    setBookingError('');

    const phoneCheck = validateCambodianPhone(bookingForm.customerPhone, { required: true });
    if (!phoneCheck.valid) {
      setBookingError(`${phoneCheck.error} · ${phoneCheck.errorKm}`);
      return;
    }

    setSubmittingBooking(true);
    try {
      const res = await api.post('/tables/reservations', {
        tableId: bookingForm.tableId || null,
        customerName: bookingForm.customerName.trim(),
        customerPhone: phoneCheck.canonical,
        customerEmail: bookingForm.customerEmail.trim() || null,
        guestCount: Number(bookingSelection.guestCount),
        durationMinutes: Number(bookingSelection.durationMinutes),
        date: bookingSelection.date,
        time: bookingSelection.time,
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

  const modalTimeSlots = generateBookingSlots({
    date: bookingSelection.date,
    durationMinutes: bookingSelection.durationMinutes,
  });

  const openBookingModal = () => {
    setBookingSuccess(null);
    setBookingError('');
    setBookingOpen(true);
  };

  const brandName = restaurant?.name || RESTAURANT_BRAND.name;
  const navItems = getCustomerNavItems(user);
  const desktopNavItems = navItems.filter((item) => item.showInDesktop);
  const bottomBarItems = navItems.filter((item) => item.showInBottomBar);
  const isAccountActive = location.pathname.startsWith('/account');

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF9F5] dark:bg-[#111714] text-[#202824] dark:text-[#F8F5EE] pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:pb-12 transition-colors">
      {/* Slim Khmer Gold Cultural Accent Top Bar */}
      <div className="khmer-gold-trim h-1 w-full sticky top-0 z-40" />

      {/* Modern Khmer Customer Header (No Staff Portal Links) */}
      <header className="sticky top-1 z-30 border-b border-[#C9A45C]/30 bg-white/95 dark:bg-[#18211D]/95 backdrop-blur-md shadow-[0_2px_14px_rgba(22,75,59,0.06)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2 sm:px-6 sm:py-2.5">
          <Link to="/" className="flex items-center gap-2.5 sm:gap-3 min-w-0 shrink">
            <div className="rounded-full p-0.5 bg-gradient-to-tr from-[#A6833E] via-[#DFC180] to-[#C9A45C] shrink-0 shadow-sm">
              <img
                src={PLACEHOLDER_ASSETS.logo}
                alt={brandName}
                className="h-9 w-9 sm:h-11 sm:w-11 rounded-full object-cover bg-[#164B3B]"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-baseline gap-1.5 sm:gap-2 min-w-0">
                <span
                  lang="km"
                  className="font-khmer-body shrink-0 text-sm sm:text-base font-bold text-[#164B3B] dark:text-[#DFC180]"
                >
                  {RESTAURANT_BRAND.khmerName}
                </span>
                <span className="font-brand-serif truncate text-sm sm:text-lg font-extrabold tracking-wider text-[#A6833E] dark:text-[#C9A45C]">
                  {brandName}
                </span>
              </div>
              <span className="mt-0.5 hidden xl:block truncate text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {RESTAURANT_BRAND.tagline}
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {tableNumber && tableToken && (
              <div className="hidden lg:flex items-center gap-1.5 rounded-full bg-[#164B3B] border border-[#C9A45C]/50 pl-3 pr-1.5 py-1 text-xs font-extrabold text-[#F8F5EE] shadow-xs whitespace-nowrap">
                <QrCode className="h-3.5 w-3.5 text-[#C9A45C] shrink-0" />
                <span>Table {tableNumber}</span>
                <button
                  type="button"
                  onClick={handleClearTableBadge}
                  aria-label="Clear active table"
                  title="Leave table session"
                  className="ml-0.5 inline-flex h-5 w-5 items-center justify-center rounded-full text-[#F8F5EE]/80 hover:bg-white/15 hover:text-white transition"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}

            {/* Shared Desktop & Landscape/Tablet Nav (never wraps; icon-only compact below lg) */}
            <nav aria-label="Primary Navigation" className="hidden md:flex items-center gap-1 shrink-0">
              {desktopNavItems.map((item) => {
                const Icon = item.icon;
                const active = item.match(location.pathname);
                const btnClasses = `inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 lg:px-3 py-2 text-xs font-extrabold transition ${
                  active
                    ? 'bg-[#164B3B] text-[#F8F5EE] shadow-xs'
                    : 'text-[#202824] dark:text-[#F8F5EE] hover:bg-[#F8F5EE] dark:hover:bg-white/10'
                }`;

                if (item.action === 'OPEN_BOOKING_MODAL') {
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={openBookingModal}
                      title={item.label}
                      aria-label={item.label}
                      className={btnClasses}
                    >
                      <Icon className="h-4 w-4 shrink-0 text-[#C9A45C]" />
                      <span className="hidden lg:inline">{item.label}</span>
                    </button>
                  );
                }

                return (
                  <Link
                    key={item.id}
                    to={item.to}
                    title={item.label}
                    aria-label={item.label}
                    aria-current={active ? 'page' : undefined}
                    className={btnClasses}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active ? 'text-[#DFC180]' : 'text-[#C9A45C]'
                      }`}
                    />
                    <span className="hidden lg:inline">{item.label}</span>
                  </Link>
                );
              })}
            </nav>

            {/* Portrait Mobile Account / Sign In Icon Entry */}
            <Link
              to="/account"
              aria-label={user?.role === 'CUSTOMER' ? 'Account' : 'Sign In'}
              title={user?.role === 'CUSTOMER' ? `Account (${user.fullName})` : 'Sign In'}
              aria-current={isAccountActive ? 'page' : undefined}
              className={`md:hidden inline-flex h-11 w-11 items-center justify-center rounded-xl border transition ${
                isAccountActive
                  ? 'border-[#164B3B] bg-[#164B3B] text-[#DFC180]'
                  : 'border-slate-200 dark:border-[#27352E] text-[#164B3B] dark:text-[#DFC180] hover:bg-[#F8F5EE] dark:hover:bg-white/10'
              }`}
            >
              <User className="h-4 w-4" />
            </Link>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              title="Toggle theme"
              className="inline-flex h-11 w-11 md:h-10 md:w-10 items-center justify-center rounded-xl border border-slate-200 dark:border-[#27352E] text-[#164B3B] dark:text-[#DFC180] hover:bg-[#F8F5EE] dark:hover:bg-white/10 transition"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={handleOpenCart}
              aria-label={`Open cart (${itemCount} items)`}
              className="relative inline-flex min-h-[44px] md:min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#C9A45C] px-3 sm:px-3.5 py-2 text-xs font-extrabold text-[#164B3B] shadow-sm transition active:scale-95 hover:bg-[#DFC180]"
            >
              <ShoppingBag className="h-4 w-4 shrink-0" />
              <span className="hidden lg:inline">Cart</span>
              {itemCount > 0 && (
                <span className="rounded-full bg-[#164B3B] px-1.5 py-0.5 text-[11px] font-extrabold text-[#F8F5EE]">
                  {itemCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        <Outlet />
      </main>

      {/* Mobile Floating Sticky Cart Summary Bar */}
      {itemCount > 0 && (
        <div className="fixed bottom-[calc(4.1rem+env(safe-area-inset-bottom))] left-0 right-0 z-30 px-3.5 pb-2 md:hidden">
          <button
            type="button"
            onClick={handleOpenCart}
            className="flex min-h-[48px] w-full items-center justify-between rounded-2xl bg-[#164B3B] border border-[#C9A45C]/60 px-4 py-3 text-[#F8F5EE] shadow-xl active:scale-[0.99]"
          >
            <div className="flex items-center gap-2.5">
              <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-[#C9A45C] px-1.5 text-xs font-extrabold text-[#164B3B]">
                {itemCount}
              </span>
              <span className="text-sm font-extrabold">View Cart</span>
            </div>
            <span className="text-sm font-extrabold text-[#DFC180]">
              {formatUsdKhr(subtotal)}
            </span>
          </button>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar (5 uncramped slots, safe-area inset aware, >= 44px tap targets) */}
      <nav
        aria-label="Mobile Bottom Navigation"
        className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t border-[#C9A45C]/30 bg-white/95 dark:bg-[#18211D]/95 pt-1.5 pb-[max(0.45rem,env(safe-area-inset-bottom))] backdrop-blur-md shadow-[0_-2px_12px_rgba(22,75,59,0.06)] md:hidden"
      >
        {bottomBarItems.slice(0, 2).map((item) => {
          const Icon = item.icon;
          const active = item.match(location.pathname);
          return (
            <Link
              key={item.id}
              to={item.to}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-extrabold ${
                active ? 'text-[#164B3B] dark:text-[#DFC180]' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{item.mobileLabel}</span>
            </Link>
          );
        })}

        {bottomBarItems.slice(2, 3).map((item) => {
          const Icon = item.icon;
          const active = item.match(location.pathname);
          return (
            <Link
              key={item.id}
              to={item.to}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-extrabold ${
                active ? 'text-[#164B3B] dark:text-[#DFC180]' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{item.mobileLabel}</span>
            </Link>
          );
        })}

        <button
          type="button"
          onClick={handleOpenCart}
          className="relative flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-extrabold text-slate-600 dark:text-slate-300"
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

        {bottomBarItems.slice(3, 4).map((item) => {
          const Icon = item.icon;
          const active = item.match(location.pathname);
          return (
            <Link
              key={item.id}
              to={item.to}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-[44px] flex-1 flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-extrabold ${
                active ? 'text-[#164B3B] dark:text-[#DFC180]' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{item.mobileLabel}</span>
            </Link>
          );
        })}
      </nav>

      {/* Quick Table Reservation Modal (Includes Live Availability & Link to Full Floor Map) */}
      {bookingOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#202824]/65 p-0 sm:p-4 backdrop-blur-xs animate-backdrop-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setBookingOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#18211D] p-5 sm:p-6 shadow-2xl max-h-[88vh] overflow-y-auto no-scrollbar border-t-4 border-[#C9A45C] animate-sheet-up">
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
                      {formatPhnomPenhDateTime(bookingSuccess.reservationTime)} (UTC+7)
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

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-bold">Date *</label>
                    <input
                      type="date"
                      required
                      value={bookingSelection.date}
                      min={getPhnomPenhTodayDateStr()}
                      onChange={(e) => updateBookingSelection({ date: e.target.value })}
                      className="mt-1 w-full rounded-xl border-2 border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-2.5 py-2 text-xs font-semibold focus:border-[#C9A45C] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold">Time *</label>
                    <select
                      aria-label="Modal Arrival Time"
                      required
                      value={bookingSelection.time}
                      onChange={(e) => updateBookingSelection({ time: e.target.value })}
                      className="mt-1 w-full rounded-xl border-2 border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-2.5 py-2 text-xs font-semibold focus:border-[#C9A45C] focus:outline-none"
                    >
                      {modalTimeSlots.map((slot) => (
                        <option key={slot.value} value={slot.value} disabled={slot.disabled}>
                          {slot.label}
                          {slot.disabled ? ' (Past)' : ''}
                        </option>
                      ))}
                    </select>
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
                        value={bookingSelection.guestCount}
                        onChange={(e) =>
                          updateBookingSelection({ guestCount: Number(e.target.value) || 2 })
                        }
                        className="w-full rounded-xl border-2 border-slate-200 dark:border-[#27352E] dark:bg-[#111714] py-2 pl-8 pr-2 text-xs font-bold focus:border-[#C9A45C] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
                <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {OPENING_HOURS_EN} ·{' '}
                  <span lang="km" className="text-[#A6833E] dark:text-[#DFC180]">
                    {OPENING_HOURS_KM}
                  </span>
                </p>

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
                  <PhoneInput
                    id="modal-booking-phone"
                    required
                    label="Phone Number"
                    value={bookingForm.customerPhone}
                    onChange={(val) => setBookingForm({ ...bookingForm, customerPhone: val })}
                    placeholder="012 345 678 or +855 12 345 678"
                  />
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

      {/* Global Order Cart & Checkout Drawer (accessible from Home, Menu, Reserve, Orders, Account) */}
      <CartDrawer
        open={effectiveCartOpen}
        onClose={handleCloseCart}
        restaurant={restaurant}
      />
    </div>
  );
}
