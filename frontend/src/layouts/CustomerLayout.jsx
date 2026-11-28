import React, { useState, useEffect } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import {
  UtensilsCrossed,
  ShoppingBag,
  Clock,
  QrCode,
  Calendar,
  CheckCircle2,
  X,
  Users,
} from 'lucide-react';
import { useCart } from '../context/CartContext';
import { useToast } from '../context/ToastContext';
import api from '../services/api';
import { RESTAURANT_BRAND, PLACEHOLDER_ASSETS } from '../config/assets';

export default function CustomerLayout({ onOpenCart }) {
  const { itemCount, subtotal, tableNumber, tableToken } = useCart();
  const location = useLocation();
  const toast = useToast();

  const [restaurant, setRestaurant] = useState(null);
  const [bookingOpen, setBookingOpen] = useState(false);
  const [bookingSuccess, setBookingSuccess] = useState(null);
  const [bookingError, setBookingError] = useState('');
  const [submittingBooking, setSubmittingBooking] = useState(false);

  const [bookingForm, setBookingForm] = useState({
    customerName: '',
    customerPhone: '',
    customerEmail: '',
    guestCount: 2,
    reservationTime: new Date(Date.now() + 3600000).toISOString().slice(0, 16),
    notes: '',
  });

  useEffect(() => {
    api
      .get('/settings')
      .then((res) => setRestaurant(res.data.data))
      .catch(() => {});
  }, []);

  const handleBookingSubmit = async (e) => {
    e.preventDefault();
    setBookingError('');
    setSubmittingBooking(true);
    try {
      const res = await api.post('/tables/reservations', bookingForm);
      setBookingSuccess(res.data.data);
      toast.success('Table reservation confirmed!');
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
    <div className="min-h-screen flex flex-col bg-[#faf8f3] pb-28 md:pb-12">
      {/* Slim Khmer Harvest Gold Cultural Accent Top Bar */}
      <div className="khmer-gold-trim h-1 w-full sticky top-0 z-40" />

      {/* Modern Khmer Customer Header (No Staff Portal Links) */}
      <header className="sticky top-1 z-30 border-b border-[#e5a91b]/25 bg-white/95 backdrop-blur-md shadow-[0_2px_14px_rgba(21,34,70,0.06)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-2.5 sm:px-6">
          <Link to="/menu" className="flex items-center gap-3 min-w-0 group">
            <div className="rounded-full p-0.5 bg-gradient-to-tr from-[#b88310] via-[#f4c44e] to-[#e5a91b] shrink-0 shadow-sm">
              <img
                src={PLACEHOLDER_ASSETS.logo}
                alt={brandName}
                className="h-11 w-11 sm:h-12 sm:w-12 rounded-full object-cover bg-[#152246]"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-baseline gap-2">
                <span className="font-khmer-moul text-sm sm:text-base text-[#152246] leading-none">
                  {RESTAURANT_BRAND.khmerName}
                </span>
                <span className="font-brand-serif text-base sm:text-lg font-extrabold tracking-wider text-[#b88310] truncate">
                  {brandName}
                </span>
              </div>
              <span className="mt-0.5 block truncate text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-slate-500">
                {RESTAURANT_BRAND.tagline}
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            {tableNumber && tableToken && (
              <div className="flex items-center gap-1.5 rounded-full bg-[#152246] border border-[#e5a91b]/50 px-3 py-1 text-xs font-extrabold text-[#f4c44e] shadow-xs">
                <QrCode className="h-3.5 w-3.5 text-[#f4c44e] shrink-0" />
                <span>Table {tableNumber}</span>
              </div>
            )}

            <nav className="hidden md:flex items-center gap-1.5">
              <Link
                to="/menu"
                className={`rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                  location.pathname.startsWith('/menu') || location.pathname === '/'
                    ? 'bg-[#152246] text-[#f4c44e] shadow-xs'
                    : 'text-[#152246] hover:bg-[#faf8f3]'
                }`}
              >
                Menu
              </Link>
              <button
                type="button"
                onClick={openBookingModal}
                className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold text-[#152246] hover:bg-[#faf8f3] transition"
              >
                <Calendar className="h-3.5 w-3.5 text-[#b88310]" />
                <span>Book Table</span>
              </button>
              <Link
                to="/track"
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                  location.pathname.startsWith('/track')
                    ? 'bg-[#152246] text-[#f4c44e] shadow-xs'
                    : 'text-[#152246] hover:bg-[#faf8f3]'
                }`}
              >
                <Clock className="h-3.5 w-3.5 text-[#b88310]" />
                <span>Order Status</span>
              </Link>
            </nav>

            {onOpenCart && (
              <button
                type="button"
                onClick={onOpenCart}
                className="relative inline-flex items-center gap-1.5 rounded-xl bg-[#e5a91b] px-3.5 py-2 text-xs font-extrabold text-[#152246] shadow-sm transition active:scale-95 hover:bg-[#f4c44e]"
              >
                <ShoppingBag className="h-4 w-4" />
                <span className="hidden sm:inline">Cart</span>
                {itemCount > 0 && (
                  <span className="rounded-full bg-[#152246] px-1.5 py-0.5 text-[11px] font-extrabold text-[#f4c44e]">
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
            className="flex w-full items-center justify-between rounded-2xl bg-[#152246] border border-[#e5a91b]/50 px-4 py-3.5 text-white shadow-xl active:scale-[0.99]"
          >
            <div className="flex items-center gap-2.5">
              <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-[#e5a91b] px-1.5 text-xs font-extrabold text-[#152246]">
                {itemCount}
              </span>
              <span className="text-sm font-extrabold">View Order Cart</span>
            </div>
            <span className="text-sm font-extrabold text-[#f4c44e]">
              ${subtotal.toFixed(2)}
            </span>
          </button>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar (Customer Only) */}
      <div className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t border-[#e5a91b]/25 bg-white/95 py-2 backdrop-blur-md shadow-[0_-2px_12px_rgba(21,34,70,0.06)] md:hidden">
        <Link
          to="/menu"
          className={`flex flex-1 flex-col items-center gap-0.5 py-1 text-[11px] font-extrabold ${
            location.pathname.startsWith('/menu') || location.pathname === '/'
              ? 'text-[#152246]'
              : 'text-slate-400'
          }`}
        >
          <UtensilsCrossed className="h-5 w-5" />
          <span>Menu</span>
        </Link>

        <button
          type="button"
          onClick={onOpenCart}
          className="relative flex flex-1 flex-col items-center gap-0.5 py-1 text-[11px] font-extrabold text-slate-500"
        >
          <div className="relative">
            <ShoppingBag className="h-5 w-5" />
            {itemCount > 0 && (
              <span className="absolute -right-2 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#e5a91b] px-1 text-[9px] font-extrabold text-[#152246]">
                {itemCount}
              </span>
            )}
          </div>
          <span>Cart</span>
        </button>

        <button
          type="button"
          onClick={openBookingModal}
          className="flex flex-1 flex-col items-center gap-0.5 py-1 text-[11px] font-extrabold text-slate-500"
        >
          <Calendar className="h-5 w-5" />
          <span>Book Table</span>
        </button>

        <Link
          to="/track"
          className={`flex flex-1 flex-col items-center gap-0.5 py-1 text-[11px] font-extrabold ${
            location.pathname.startsWith('/track') ? 'text-[#152246]' : 'text-slate-400'
          }`}
        >
          <Clock className="h-5 w-5" />
          <span>Status</span>
        </Link>
      </div>

      {/* Table Reservation Modal */}
      {bookingOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0d1630]/65 p-0 sm:p-4 backdrop-blur-xs animate-backdrop-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setBookingOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-white p-5 sm:p-6 shadow-2xl max-h-[80vh] overflow-y-auto border-t-4 border-[#e5a91b] animate-sheet-up">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Calendar className="h-5 w-5 text-[#b88310]" />
                <h2 className="text-lg font-extrabold text-[#152246]">
                  Reserve a Dining Table
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setBookingOpen(false)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {bookingSuccess ? (
              <div className="py-6 text-center space-y-4">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                  <CheckCircle2 className="h-7 w-7" />
                </div>
                <div>
                  <h3 className="text-xl font-extrabold text-[#152246]">Table Reserved!</h3>
                  <p className="mt-1 text-xs font-semibold text-slate-600">
                    We look forward to welcoming you at {brandName},{' '}
                    <strong>{bookingSuccess.customerName}</strong>.
                  </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-[#faf8f3] p-4 text-left text-xs space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Table:</span>
                    <span className="font-extrabold text-[#152246]">
                      {bookingSuccess.table?.tableNumber} ({bookingSuccess.table?.name})
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Guests:</span>
                    <span className="font-extrabold text-[#152246]">
                      {bookingSuccess.guestCount} Guests
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Date & Time:</span>
                    <span className="font-extrabold text-[#152246]">
                      {new Date(bookingSuccess.reservationTime).toLocaleString()}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setBookingOpen(false)}
                  className="w-full rounded-xl bg-[#152246] py-3 text-xs font-extrabold text-[#f4c44e] hover:bg-[#213366]"
                >
                  Back to Menu
                </button>
              </div>
            ) : (
              <form onSubmit={handleBookingSubmit} className="mt-4 space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-bold text-[#152246]">Your Name *</label>
                    <input
                      type="text"
                      required
                      value={bookingForm.customerName}
                      onChange={(e) =>
                        setBookingForm({ ...bookingForm, customerName: e.target.value })
                      }
                      placeholder="Full Name"
                      className="mt-1 w-full rounded-xl border-2 border-slate-200 px-3.5 py-2.5 text-sm font-semibold focus:border-[#e5a91b] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#152246]">Phone Number *</label>
                    <input
                      type="tel"
                      required
                      value={bookingForm.customerPhone}
                      onChange={(e) =>
                        setBookingForm({ ...bookingForm, customerPhone: e.target.value })
                      }
                      placeholder="+855 12 ..."
                      className="mt-1 w-full rounded-xl border-2 border-slate-200 px-3.5 py-2.5 text-sm font-semibold focus:border-[#e5a91b] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#152246]">Guests *</label>
                    <div className="relative mt-1">
                      <Users className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="number"
                        min={1}
                        max={20}
                        required
                        value={bookingForm.guestCount}
                        onChange={(e) =>
                          setBookingForm({
                            ...bookingForm,
                            guestCount: Number(e.target.value),
                          })
                        }
                        className="w-full rounded-xl border-2 border-slate-200 py-2.5 pl-9 pr-3 text-sm font-bold focus:border-[#e5a91b] focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#152246]">Date & Time *</label>
                    <input
                      type="datetime-local"
                      required
                      value={bookingForm.reservationTime}
                      onChange={(e) =>
                        setBookingForm({
                          ...bookingForm,
                          reservationTime: e.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-xl border-2 border-slate-200 px-3 py-2.5 text-sm font-semibold focus:border-[#e5a91b] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#152246]">
                    Special Requests (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={bookingForm.notes}
                    onChange={(e) => setBookingForm({ ...bookingForm, notes: e.target.value })}
                    placeholder="Garden patio, baby chair, celebration..."
                    className="mt-1 w-full rounded-xl border-2 border-slate-200 px-3.5 py-2 text-sm font-medium focus:border-[#e5a91b] focus:outline-none"
                  />
                </div>

                {bookingError && (
                  <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-bold text-rose-700">
                    {bookingError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submittingBooking}
                  className="w-full rounded-xl bg-[#152246] py-3.5 text-sm font-extrabold text-[#f4c44e] shadow-md hover:bg-[#213366] active:scale-[0.99] disabled:bg-slate-400"
                >
                  {submittingBooking ? 'Confirming Reservation...' : 'Confirm Table Booking'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
