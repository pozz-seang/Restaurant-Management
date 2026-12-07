import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Lock, Mail, ArrowRight, KeyRound } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { PLACEHOLDER_ASSETS, RESTAURANT_BRAND } from '../../config/assets';

const DEMO_ACCOUNTS = [
  {
    label: 'Admin Login',
    email: 'admin@srekhmer.com',
    password: 'Password123!',
    desc: 'Menu, tables, reservations, staff & reports',
  },
  {
    label: 'Cashier',
    email: 'cashier@srekhmer.com',
    password: 'Password123!',
    desc: 'POS bills, payments, reservations & receipts',
  },
  {
    label: 'Kitchen Staff',
    email: 'kitchen@srekhmer.com',
    password: 'Password123!',
    desc: 'Kitchen Display only (real-time orders)',
  },
  {
    label: 'Super Admin',
    email: 'superadmin@srekhmer.com',
    password: 'Password123!',
    desc: 'Owner access & system settings',
  },
];

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const redirectForRole = (role) => {
    if (role === 'KITCHEN') navigate('/admin/kitchen');
    else if (role === 'CASHIER') navigate('/admin/cashier');
    else if (role === 'CUSTOMER') navigate('/menu');
    else navigate('/admin/dashboard');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const loggedUser = await login(email, password);
      toast.success(`Welcome back, ${loggedUser.fullName}`);
      redirectForRole(loggedUser.role);
    } catch (err) {
      setError(err.response?.data?.message || 'Authentication failed. Check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickLogin = async (acct) => {
    setEmail(acct.email);
    setPassword(acct.password);
    setError('');
    setLoading(true);
    try {
      const loggedUser = await login(acct.email, acct.password);
      toast.success(`Signed in as ${loggedUser.fullName}`);
      redirectForRole(loggedUser.role);
    } catch (err) {
      setError(err.response?.data?.message || 'Quick login failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="khmer-lattice-bg min-h-screen flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8">
      {/* Cultural Khmer Brand Emblem Header */}
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <Link to="/" className="inline-flex flex-col items-center gap-3 group">
          <div className="relative rounded-full p-1 bg-gradient-to-tr from-[#A6833E] via-[#DFC180] to-[#C9A45C] shadow-2xl shadow-black/40 transition group-hover:scale-105">
            <img
              src={PLACEHOLDER_ASSETS.logo}
              alt={RESTAURANT_BRAND.name}
              className="h-24 w-24 sm:h-28 sm:w-28 rounded-full object-cover bg-[#0F352A]"
            />
          </div>
          <div>
            <p className="font-khmer-moul text-xl sm:text-2xl text-[#DFC180] drop-shadow-sm">
              {RESTAURANT_BRAND.khmerName}
            </p>
            <h1 className="mt-0.5 font-brand-serif text-2xl sm:text-3xl font-extrabold tracking-widest text-white">
              {RESTAURANT_BRAND.name}
            </h1>
            <p className="mt-1 text-[11px] font-bold uppercase tracking-[0.22em] text-[#DFC180]/90">
              {RESTAURANT_BRAND.tagline}
            </p>
          </div>
        </Link>
      </div>

      {/* Modern Khmer Login Card */}
      <div className="mt-7 sm:mx-auto sm:w-full sm:max-w-lg">
        <div className="overflow-hidden rounded-3xl bg-white shadow-2xl border border-[#C9A45C]/40">
          <div className="khmer-gold-trim h-1.5 w-full" />

          <div className="p-6 sm:p-8 space-y-6">
            <div>
              <h2 className="text-xl font-extrabold text-[#164B3B]">
                Staff & Management Sign In
              </h2>
              <p className="mt-1 text-xs font-semibold text-slate-500">
                Sign in with your SRE KHMER credentials or select a quick role below.
              </p>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} autoComplete="off" className="space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-xs font-bold uppercase tracking-wider text-[#164B3B]"
                >
                  Email Address
                </label>
                <div className="relative mt-1.5">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#164B3B]/50" />
                  <input
                    id="login-email"
                    type="email"
                    required
                    autoComplete="off"
                    placeholder="Enter your email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl border-2 border-slate-200 bg-[#FAF9F5] py-2.5 pl-10 pr-4 text-sm font-bold text-[#202824] focus:border-[#C9A45C] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-bold uppercase tracking-wider text-[#164B3B]"
                >
                  Password
                </label>
                <div className="relative mt-1.5">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#164B3B]/50" />
                  <input
                    id="login-password"
                    type="password"
                    required
                    autoComplete="new-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border-2 border-slate-200 bg-[#FAF9F5] py-2.5 pl-10 pr-4 text-sm font-bold text-[#202824] focus:border-[#C9A45C] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#164B3B] py-3.5 text-sm font-extrabold text-[#F8F5EE] shadow-lg shadow-[#164B3B]/25 hover:bg-[#0F352A] active:scale-[0.99] transition"
              >
                <span>{loading ? 'Signing in...' : 'Sign In to Portal'}</span>
                <ArrowRight className="h-4 w-4 text-[#C9A45C]" />
              </button>
            </form>

            {/* Quick Demo Role Switcher */}
            <div className="border-t border-slate-200 pt-5">
              <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#164B3B]">
                <KeyRound className="h-3.5 w-3.5 text-[#C9A45C]" />
                <span>Quick Role Access (Password: Password123!)</span>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {DEMO_ACCOUNTS.map((acct) => (
                  <button
                    key={acct.email}
                    type="button"
                    onClick={() => handleQuickLogin(acct)}
                    className="flex flex-col rounded-xl border-2 border-slate-200 bg-[#F8F5EE]/60 p-3 text-left transition hover:border-[#C9A45C] hover:bg-[#F8F5EE]"
                  >
                    <span className="text-xs font-extrabold text-[#164B3B]">{acct.label}</span>
                    <span className="text-[11px] font-semibold text-slate-500">{acct.desc}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="border-t border-slate-100 pt-4 text-center">
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#164B3B] hover:text-[#A6833E]"
              >
                <span>Return to ស្រែខ្មែរ · SRE KHMER Website</span>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
