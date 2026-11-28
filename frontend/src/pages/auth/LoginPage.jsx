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
    desc: 'Menu, tables, QR codes, staff & reports',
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
  {
    label: 'Cashier',
    email: 'cashier@srekhmer.com',
    password: 'Password123!',
    desc: 'Orders, payments & receipts',
  },
];

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const [email, setEmail] = useState('admin@srekhmer.com');
  const [password, setPassword] = useState('Password123!');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const redirectForRole = (role) => {
    if (role === 'KITCHEN') navigate('/admin/kitchen');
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
        <Link to="/menu" className="inline-flex flex-col items-center gap-3 group">
          <div className="relative rounded-full p-1 bg-gradient-to-tr from-[#b88310] via-[#f4c44e] to-[#e5a91b] shadow-2xl shadow-black/40 transition group-hover:scale-105">
            <img
              src={PLACEHOLDER_ASSETS.logo}
              alt={RESTAURANT_BRAND.name}
              className="h-24 w-24 sm:h-28 sm:w-28 rounded-full object-cover bg-[#152246]"
            />
          </div>
          <div>
            <p className="font-khmer-moul text-xl sm:text-2xl text-[#f4c44e] drop-shadow-sm">
              {RESTAURANT_BRAND.khmerName}
            </p>
            <h1 className="mt-0.5 font-brand-serif text-2xl sm:text-3xl font-extrabold tracking-widest text-white">
              {RESTAURANT_BRAND.name}
            </h1>
            <p className="mt-1 text-[11px] font-bold uppercase tracking-[0.22em] text-[#f4c44e]/90">
              {RESTAURANT_BRAND.tagline}
            </p>
          </div>
        </Link>
      </div>

      {/* Modern Khmer Login Card */}
      <div className="mt-7 sm:mx-auto sm:w-full sm:max-w-lg">
        <div className="overflow-hidden rounded-3xl bg-white shadow-2xl border border-[#e5a91b]/30">
          <div className="khmer-gold-trim h-1.5 w-full" />

          <div className="p-6 sm:p-8 space-y-6">
            <div>
              <h2 className="text-xl font-extrabold text-[#152246]">
                Admin & Kitchen Sign In
              </h2>
              <p className="mt-1 text-xs font-semibold text-slate-500">
                Sign in with your SRE KHMER staff credentials or select a quick role below.
              </p>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#152246]">
                  Email Address
                </label>
                <div className="relative mt-1.5">
                  <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#152246]/50" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl border-2 border-slate-200 bg-[#faf8f3]/60 py-2.5 pl-10 pr-4 text-sm font-bold text-[#152246] focus:border-[#e5a91b] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#152246]">
                  Password
                </label>
                <div className="relative mt-1.5">
                  <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#152246]/50" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-xl border-2 border-slate-200 bg-[#faf8f3]/60 py-2.5 pl-10 pr-4 text-sm font-bold text-[#152246] focus:border-[#e5a91b] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#152246] py-3.5 text-sm font-extrabold text-[#f4c44e] shadow-lg shadow-[#152246]/25 hover:bg-[#213366] active:scale-[0.99] transition"
              >
                <span>{loading ? 'Signing in...' : 'Sign In to Management Portal'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            {/* Quick Demo Role Switcher */}
            <div className="border-t border-slate-200 pt-5">
              <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#152246]">
                <KeyRound className="h-3.5 w-3.5 text-[#b88310]" />
                <span>Quick Role Access (Password: Password123!)</span>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {DEMO_ACCOUNTS.map((acct) => (
                  <button
                    key={acct.email}
                    type="button"
                    onClick={() => handleQuickLogin(acct)}
                    className="flex flex-col rounded-xl border-2 border-slate-200 bg-[#faf8f3]/50 p-3 text-left transition hover:border-[#e5a91b] hover:bg-[#faf8f3]"
                  >
                    <span className="text-xs font-extrabold text-[#152246]">{acct.label}</span>
                    <span className="text-[11px] font-semibold text-slate-500">{acct.desc}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="border-t border-slate-100 pt-4 text-center">
              <Link
                to="/menu"
                className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#152246] hover:text-[#b88310]"
              >
                <span>Return to ស្រែខ្មែរ · SRE KHMER Customer Menu</span>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
