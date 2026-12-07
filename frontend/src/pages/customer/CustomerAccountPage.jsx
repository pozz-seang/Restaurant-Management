import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  User,
  Mail,
  Lock,
  Phone,
  Calendar,
  ShoppingBag,
  LogOut,
  CheckCircle2,
  XCircle,
  ArrowRight,
} from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import KhmerSectionHeader from '../../components/KhmerSectionHeader';
import ConfirmDialog from '../../components/ConfirmDialog';
import PhoneInput from '../../components/PhoneInput';
import { cleanPhoneValue, validateCambodianPhone } from '../../utils/validation';
import { formatUsdKhr } from '../../config/restaurantConfig';
import { formatPhnomPenhDateTime } from '../../utils/datetime';

export default function CustomerAccountPage() {
  const { user, login, registerCustomer, logout } = useAuth();
  const toast = useToast();

  const [mode, setMode] = useState('LOGIN'); // LOGIN | REGISTER
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [myReservations, setMyReservations] = useState([]);
  const [myOrders, setMyOrders] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);

  const fetchMyHistory = async () => {
    if (!user) return;
    setLoadingHistory(true);
    try {
      const [resvRes, ordRes] = await Promise.all([
        api.get('/reservations/my'),
        api.get('/orders/my'),
      ]);
      setMyReservations(resvRes.data.data || []);
      setMyOrders(ordRes.data.data || []);
    } catch {
      // ignore
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    if (user) {
      fetchMyHistory();
    }
  }, [user]);

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'LOGIN') {
        const logged = await login(form.email, form.password);
        toast.success(`Welcome back, ${logged.fullName}!`);
      } else {
        const phoneCheck = validateCambodianPhone(form.phone, { required: false });
        if (!phoneCheck.valid) {
          setError(`${phoneCheck.error} · ${phoneCheck.errorKm}`);
          setSubmitting(false);
          return;
        }
        const reg = await registerCustomer({
          ...form,
          phone: phoneCheck.canonical || '',
        });
        toast.success(`Welcome to SRE KHMER, ${reg.fullName}!`);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelReservation = async () => {
    if (!cancelTarget) return;
    try {
      await api.put(`/reservations/${cancelTarget.id}/status`, {
        status: 'CANCELLED',
        cancelReason: 'Cancelled by customer',
      });
      toast.success(`Reservation ${cancelTarget.reservationNumber} cancelled`);
      setCancelTarget(null);
      fetchMyHistory();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to cancel reservation');
    }
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-4 py-10">
        <div className="overflow-hidden rounded-3xl border border-[#C9A45C]/40 bg-white dark:bg-[#18211D] shadow-xl">
          <div className="khmer-gold-trim h-1.5 w-full" />
          <div className="p-6 sm:p-8 space-y-6">
            <div className="text-center">
              <p className="font-khmer-moul text-base text-[#164B3B] dark:text-[#DFC180]">
                គណនីភ្ញៀវ · SRE KHMER
              </p>
              <h1 className="mt-1 text-2xl font-extrabold text-[#202824] dark:text-[#F8F5EE]">
                {mode === 'LOGIN' ? 'Customer Sign In' : 'Create Guest Account'}
              </h1>
              <p className="mt-1 text-xs text-slate-500">
                Manage your table reservations and track your dining & takeaway orders.
              </p>
            </div>

            <div className="grid grid-cols-2 rounded-xl bg-[#F8F5EE] dark:bg-[#111714] p-1 text-xs font-extrabold">
              <button
                type="button"
                onClick={() => {
                  setMode('LOGIN');
                  setError('');
                }}
                className={`rounded-lg py-2 transition ${
                  mode === 'LOGIN'
                    ? 'bg-[#164B3B] text-[#F8F5EE]'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('REGISTER');
                  setError('');
                }}
                className={`rounded-lg py-2 transition ${
                  mode === 'REGISTER'
                    ? 'bg-[#164B3B] text-[#F8F5EE]'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Register
              </button>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-700">
                {error}
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-4">
              {mode === 'REGISTER' && (
                <>
                  <div>
                    <label className="block text-xs font-bold">Full Name *</label>
                    <div className="relative mt-1">
                      <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        required
                        value={form.fullName}
                        onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                        placeholder="Your full name"
                        className="w-full rounded-xl border-2 border-slate-200 dark:border-[#27352E] dark:bg-[#111714] py-2.5 pl-9 pr-3 text-sm font-semibold focus:border-[#C9A45C] focus:outline-none"
                      />
                    </div>
                  </div>
                  <PhoneInput
                    id="register-phone"
                    showIcon
                    required={false}
                    label="Phone Number"
                    value={form.phone}
                    onChange={(val) => setForm({ ...form, phone: val })}
                    placeholder="012 345 678 or +855 12 345 678"
                  />
                </>
              )}

              <div>
                <label className="block text-xs font-bold">Email Address *</label>
                <div className="relative mt-1">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="email"
                    required
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="customer@srekhmer.com"
                    className="w-full rounded-xl border-2 border-slate-200 dark:border-[#27352E] dark:bg-[#111714] py-2.5 pl-9 pr-3 text-sm font-semibold focus:border-[#C9A45C] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold">Password *</label>
                <div className="relative mt-1">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    placeholder="Minimum 6 characters"
                    className="w-full rounded-xl border-2 border-slate-200 dark:border-[#27352E] dark:bg-[#111714] py-2.5 pl-9 pr-3 text-sm font-semibold focus:border-[#C9A45C] focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#164B3B] py-3 text-sm font-extrabold text-[#F8F5EE] hover:bg-[#0F352A]"
              >
                <span>
                  {submitting
                    ? 'Please wait...'
                    : mode === 'LOGIN'
                    ? 'Sign In'
                    : 'Create Account'}
                </span>
                <ArrowRight className="h-4 w-4 text-[#C9A45C]" />
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 space-y-8">
      <KhmerSectionHeader
        khmerLabel="ប្រវត្តិការកក់ និងការកុម្ម៉ង់"
        title={`Welcome, ${user.fullName}`}
        subtitle={`${user.email}${cleanPhoneValue(user.phone) ? ` · ${cleanPhoneValue(user.phone)}` : ''}`}
        rightSlot={
          <button
            type="button"
            onClick={() => setSignOutConfirmOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-white dark:bg-[#18211D] px-4 py-2 text-xs font-extrabold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out</span>
          </button>
        }
      />

      {/* Personal Reservations */}
      <div className="rounded-3xl border border-[#C9A45C]/30 bg-white dark:bg-[#18211D] p-5 sm:p-6 shadow-2xs space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Calendar className="h-5 w-5 text-[#C9A45C]" />
            <h2 className="text-lg font-extrabold text-[#164B3B] dark:text-[#F8F5EE]">
              My Table Reservations
            </h2>
          </div>
          <Link
            to="/reserve"
            className="rounded-xl bg-[#164B3B] px-3.5 py-2 text-xs font-extrabold text-[#F8F5EE] hover:bg-[#0F352A]"
          >
            + New Booking
          </Link>
        </div>

        {loadingHistory ? (
          <p className="py-8 text-center text-xs text-slate-400">Loading reservations...</p>
        ) : myReservations.length === 0 ? (
          <div className="rounded-2xl bg-[#F8F5EE] dark:bg-[#111714] p-8 text-center text-xs text-slate-500">
            You have no table reservations yet. Book one on the Live Table Map!
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {myReservations.map((r) => (
              <div
                key={r.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 dark:border-[#27352E] p-4 text-xs space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono font-extrabold text-[#164B3B] dark:text-[#DFC180]">
                    {r.reservationNumber}
                  </span>
                  <span className="rounded-full bg-[#F8F5EE] dark:bg-[#111714] px-2.5 py-0.5 text-[10px] font-extrabold">
                    {r.status}
                  </span>
                </div>
                <p className="font-bold">
                  Table {r.table?.tableNumber} ({r.table?.name}) · {r.guestCount} Guests
                </p>
                <p className="text-slate-500">{new Date(r.reservationTime).toLocaleString()}</p>
                {r.status === 'CONFIRMED' && (
                  <button
                    type="button"
                    onClick={() => setCancelTarget(r)}
                    className="inline-flex w-fit items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-[11px] font-bold text-rose-600 hover:bg-rose-50"
                  >
                    <XCircle className="h-3.5 w-3.5" /> Cancel Booking
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Personal Orders */}
      <div className="rounded-3xl border border-[#C9A45C]/30 bg-white dark:bg-[#18211D] p-5 sm:p-6 shadow-2xs space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-5 w-5 text-[#C9A45C]" />
            <h2 className="text-lg font-extrabold text-[#164B3B] dark:text-[#F8F5EE]">
              My Orders
            </h2>
          </div>
          <Link
            to="/menu"
            className="rounded-xl bg-[#C9A45C] px-3.5 py-2 text-xs font-extrabold text-[#164B3B] hover:bg-[#DFC180]"
          >
            Order Food
          </Link>
        </div>

        {myOrders.length === 0 ? (
          <div className="rounded-2xl bg-[#F8F5EE] dark:bg-[#111714] p-8 text-center text-xs text-slate-500">
            No orders placed under this account yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {myOrders.map((o) => (
              <Link
                key={o.id}
                to={`/track/${o.trackingToken}`}
                className="rounded-2xl border border-slate-200 dark:border-[#27352E] p-4 text-xs space-y-1.5 hover:border-[#C9A45C]"
              >
                <div className="flex items-center justify-between">
                  <span className="font-extrabold text-[#164B3B] dark:text-[#DFC180]">
                    {o.orderNumber}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-extrabold text-emerald-700">
                    <CheckCircle2 className="h-3 w-3" /> {o.status}
                  </span>
                </div>
                <p className="text-slate-500 dark:text-slate-400">
                  {o.orderType} · {formatPhnomPenhDateTime(o.createdAt)}
                </p>
                <p className="text-sm font-extrabold text-[#164B3B] dark:text-[#DFC180]">
                  {formatUsdKhr(o.totalAmount, '$', o.exchangeRateKhr || 4100)}
                </p>
              </Link>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Cancel Reservation?"
        message={`Are you sure you want to cancel reservation ${cancelTarget?.reservationNumber}?`}
        messageKm="តើអ្នកប្រាកដថាចង់បោះបង់ការកក់តុនេះមែនទេ?"
        confirmLabel="Cancel Reservation"
        onConfirm={handleCancelReservation}
        onCancel={() => setCancelTarget(null)}
      />

      {/* [UI-13] Confirm before Sign Out */}
      <ConfirmDialog
        open={signOutConfirmOpen}
        title="Sign Out?"
        message={`Sign out of ${user.fullName}'s SRE KHMER account?`}
        messageKm="តើអ្នកពិតជាចង់ចាកចេញពីគណនីរបស់អ្នកមែនទេ?"
        confirmLabel="Sign Out"
        cancelLabel="Stay Signed In"
        variant="danger"
        onConfirm={async () => {
          setSignOutConfirmOpen(false);
          await logout();
        }}
        onCancel={() => setSignOutConfirmOpen(false)}
      />
    </div>
  );
}
