import React, { useState, useEffect } from 'react';
import { Contact, Search, Mail, Phone, ShoppingBag, CalendarCheck, Power } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';

export default function CustomerManagementPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const canManageStatus = ['SUPER_ADMIN', 'ADMIN'].includes(user?.role);

  const fetchCustomers = async () => {
    setLoading(true);
    try {
      const res = await api.get('/auth/customers');
      setCustomers(res.data.data || []);
    } catch {
      toast.error('Failed to load customers');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCustomers();
  }, []);

  const handleToggleActive = async (c) => {
    try {
      await api.put(`/auth/users/${c.id}`, { isActive: !c.isActive });
      toast.success(`${c.fullName} ${!c.isActive ? 'activated' : 'deactivated'}`);
      fetchCustomers();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update customer');
    }
  };

  const filtered = customers.filter((c) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      c.fullName?.toLowerCase().includes(q) ||
      c.email?.toLowerCase().includes(q) ||
      (c.phone || '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-[#164B3B] dark:text-[#F8F5EE]">
          Customer Management
        </h1>
        <p className="text-xs text-slate-500">
          Registered customer profiles, dining history, reservations count, and lifetime spend.
        </p>
      </div>

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search customer name, email, or phone..."
          className="w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] py-2.5 pl-10 pr-4 text-xs font-semibold focus:border-[#C9A45C] focus:outline-none"
        />
      </div>

      {loading ? (
        <div className="py-12 text-center text-xs text-slate-400">Loading customers...</div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] p-12 text-center">
          <Contact className="mx-auto h-10 w-10 text-slate-300" />
          <p className="mt-2 text-sm font-bold text-slate-500">No customers found</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((c) => (
            <div
              key={c.id}
              className="flex flex-col justify-between rounded-2xl border border-[#C9A45C]/30 bg-white dark:bg-[#18211D] p-5 space-y-4 shadow-2xs"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-extrabold text-[#164B3B] dark:text-[#DFC180]">
                      {c.fullName}
                    </h3>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                      <Mail className="h-3 w-3" /> {c.email}
                    </p>
                    {c.phone && (
                      <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                        <Phone className="h-3 w-3" /> {c.phone}
                      </p>
                    )}
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                      c.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-700'
                    }`}
                  >
                    {c.isActive ? 'Active' : 'Inactive'}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#F8F5EE] dark:bg-[#111714] p-3 text-center text-xs">
                  <div>
                    <p className="text-[10px] text-slate-500 flex items-center justify-center gap-1">
                      <ShoppingBag className="h-3 w-3" /> Orders
                    </p>
                    <p className="font-extrabold">{c.ordersCount}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500 flex items-center justify-center gap-1">
                      <CalendarCheck className="h-3 w-3" /> Bookings
                    </p>
                    <p className="font-extrabold">{c.reservationsCount}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-slate-500">Spent</p>
                    <p className="font-extrabold text-[#164B3B] dark:text-[#DFC180]">
                      ${Number(c.totalSpent).toFixed(2)}
                    </p>
                  </div>
                </div>
              </div>

              {canManageStatus && (
                <button
                  type="button"
                  onClick={() => handleToggleActive(c)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-[#27352E] py-2 text-xs font-bold hover:bg-[#F8F5EE] dark:hover:bg-white/5"
                >
                  <Power className="h-3.5 w-3.5" />
                  <span>{c.isActive ? 'Deactivate Account' : 'Activate Account'}</span>
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
