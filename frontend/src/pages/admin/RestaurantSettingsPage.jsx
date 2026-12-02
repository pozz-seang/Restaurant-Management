import React, { useState, useEffect } from 'react';
import {
  Save,
  Upload,
  Shield,
  Users,
  Plus,
  Trash2,
  CheckCircle2,
  FileText,
} from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import ConfirmDialog from '../../components/ConfirmDialog';

export default function RestaurantSettingsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  const [activeTab, setActiveTab] = useState('GENERAL');
  const [deleteUserTarget, setDeleteUserTarget] = useState(null);
  const [form, setForm] = useState({
    name: '',
    description: '',
    logoUrl: '',
    coverImageUrl: '',
    address: '',
    phone: '',
    email: '',
    currency: 'USD',
    currencySymbol: '$',
    taxPercentage: 0,
    serviceChargePercentage: 0,
    openingHours: '',
    language: 'en',
    menuVisible: true,
    orderingEnabled: true,
    allowTakeaway: true,
    allowDineIn: true,
    allowDelivery: true,
    defaultReservationDuration: 90,
    reservationBufferMinutes: 15,
    specialOfferTitle: '',
    specialOfferDescription: '',
    paymentProvider: 'SANDBOX',
    receiptFooter: '',
  });

  const [staffUsers, setStaffUsers] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState('');

  // New Staff User Form (Super Admin)
  const [newUser, setNewUser] = useState({
    fullName: '',
    email: '',
    password: '',
    phone: '',
    roleName: 'ADMIN',
  });

  const fetchSettings = async () => {
    try {
      const res = await api.get('/settings');
      const d = res.data.data;
      setForm({
        name: d.name || '',
        description: d.description || '',
        logoUrl: d.logoUrl || '',
        coverImageUrl: d.coverImageUrl || '',
        address: d.address || '',
        phone: d.phone || '',
        email: d.email || '',
        currency: d.settings?.currency || 'USD',
        currencySymbol: d.settings?.currencySymbol || '$',
        taxPercentage: d.settings?.taxPercentage ?? 8.5,
        serviceChargePercentage: d.settings?.serviceChargePercentage ?? 5.0,
        openingHours: d.settings?.openingHours || '',
        language: d.settings?.language || 'en',
        menuVisible: d.settings?.menuVisible ?? true,
        orderingEnabled: d.settings?.orderingEnabled ?? true,
        allowTakeaway: d.settings?.allowTakeaway ?? true,
        allowDineIn: d.settings?.allowDineIn ?? true,
        allowDelivery: d.settings?.allowDelivery ?? true,
        defaultReservationDuration: d.settings?.defaultReservationDuration ?? 90,
        reservationBufferMinutes: d.settings?.reservationBufferMinutes ?? 15,
        specialOfferTitle: d.settings?.specialOfferTitle || '',
        specialOfferDescription: d.settings?.specialOfferDescription || '',
        paymentProvider: d.settings?.paymentProvider || 'SANDBOX',
        receiptFooter: d.settings?.receiptFooter || '',
      });
    } catch (err) {
      console.error(err);
    }
  };

  const fetchSuperAdminData = async () => {
    if (!isSuperAdmin) return;
    try {
      const [usersRes, logsRes] = await Promise.all([
        api.get('/auth/users'),
        api.get('/auth/audit-logs?limit=50'),
      ]);
      setStaffUsers(usersRes.data.data || []);
      setAuditLogs(logsRes.data.data || []);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchSettings();
    fetchSuperAdminData();
  }, [isSuperAdmin]);

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSavedBanner('');
    try {
      await api.put('/settings', form);
      setSavedBanner('Restaurant configuration saved successfully.');
      toast.success('Restaurant settings saved');
      setTimeout(() => setSavedBanner(''), 4000);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    try {
      await api.post('/auth/users', newUser);
      setNewUser({ fullName: '', email: '', password: '', phone: '', roleName: 'ADMIN' });
      toast.success('Staff account created');
      fetchSuperAdminData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not create user');
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteUserTarget) return;
    try {
      await api.delete(`/auth/users/${deleteUserTarget.id}`);
      toast.success(`Removed ${deleteUserTarget.email}`);
      setDeleteUserTarget(null);
      fetchSuperAdminData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not delete user');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-serif text-2xl font-bold text-slate-900 dark:text-[#F8F5EE]">
            Restaurant Settings & Access Control
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Configure restaurant profile, tax & service charges, ordering rules, and RBAC staff accounts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setActiveTab('GENERAL')}
            className={`rounded-xl px-4 py-2 text-xs font-semibold ${
              activeTab === 'GENERAL'
                ? 'bg-slate-900 text-white dark:bg-[#C9A45C] dark:text-[#164B3B]'
                : 'bg-white dark:bg-[#18211D] border border-slate-200 dark:border-[#27352E] text-slate-700 dark:text-slate-300'
            }`}
          >
            Restaurant Configuration
          </button>
          {isSuperAdmin && (
            <>
              <button
                onClick={() => setActiveTab('USERS')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold ${
                  activeTab === 'USERS'
                    ? 'bg-slate-900 text-white dark:bg-[#C9A45C] dark:text-[#164B3B]'
                    : 'bg-white dark:bg-[#18211D] border border-slate-200 dark:border-[#27352E] text-slate-700 dark:text-slate-300'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span>Users & Roles</span>
              </button>
              <button
                onClick={() => setActiveTab('AUDIT')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold ${
                  activeTab === 'AUDIT'
                    ? 'bg-slate-900 text-white dark:bg-[#C9A45C] dark:text-[#164B3B]'
                    : 'bg-white dark:bg-[#18211D] border border-slate-200 dark:border-[#27352E] text-slate-700 dark:text-slate-300'
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                <span>Audit Logs</span>
              </button>
            </>
          )}
        </div>
      </div>

      {savedBanner && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/40 p-4 text-xs font-bold text-emerald-900 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          <span>{savedBanner}</span>
        </div>
      )}

      {activeTab === 'GENERAL' && (
        <form
          onSubmit={handleSaveSettings}
          className="rounded-2xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] p-6 shadow-2xs space-y-6"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Restaurant Name *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3.5 py-2 text-xs text-slate-900 dark:text-[#F8F5EE]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Opening Hours</label>
              <input
                type="text"
                value={form.openingHours}
                onChange={(e) => setForm({ ...form, openingHours: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3.5 py-2 text-xs text-slate-900 dark:text-[#F8F5EE]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Phone Number</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3.5 py-2 text-xs text-slate-900 dark:text-[#F8F5EE]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Contact Email</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3.5 py-2 text-xs text-slate-900 dark:text-[#F8F5EE]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Street Address</label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3.5 py-2 text-xs text-slate-900 dark:text-[#F8F5EE]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Logo Image URL</label>
              <input
                type="text"
                value={form.logoUrl}
                onChange={(e) => setForm({ ...form, logoUrl: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3.5 py-2 text-xs text-slate-900 dark:text-[#F8F5EE]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Cover Image URL</label>
              <input
                type="text"
                value={form.coverImageUrl}
                onChange={(e) => setForm({ ...form, coverImageUrl: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3.5 py-2 text-xs text-slate-900 dark:text-[#F8F5EE]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 border-t border-slate-100 dark:border-[#27352E] pt-4 sm:grid-cols-5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Currency</label>
              <input
                type="text"
                value={form.currency}
                onChange={(e) => setForm({ ...form, currency: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3 py-2 text-xs text-slate-900 dark:text-[#F8F5EE]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Symbol</label>
              <input
                type="text"
                value={form.currencySymbol}
                onChange={(e) => setForm({ ...form, currencySymbol: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3 py-2 text-xs text-slate-900 dark:text-[#F8F5EE]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Tax (%)</label>
              <input
                type="number"
                step="0.01"
                value={form.taxPercentage}
                onChange={(e) => setForm({ ...form, taxPercentage: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3 py-2 text-xs text-slate-900 dark:text-[#F8F5EE]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Service Charge (%)
              </label>
              <input
                type="number"
                step="0.01"
                value={form.serviceChargePercentage}
                onChange={(e) => setForm({ ...form, serviceChargePercentage: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3 py-2 text-xs text-slate-900 dark:text-[#F8F5EE]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Payment Provider</label>
              <select
                value={form.paymentProvider}
                onChange={(e) => setForm({ ...form, paymentProvider: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3 py-2 text-xs text-slate-900 dark:text-[#F8F5EE]"
              >
                <option value="SANDBOX">SANDBOX</option>
                <option value="STRIPE_TEST">STRIPE_TEST</option>
                <option value="PAYWAY_SANDBOX">PAYWAY_SANDBOX</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-6 border-t border-slate-100 dark:border-[#27352E] pt-4">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={form.menuVisible}
                onChange={(e) => setForm({ ...form, menuVisible: e.target.checked })}
              />
              Digital Menu Publicly Visible
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={form.orderingEnabled}
                onChange={(e) => setForm({ ...form, orderingEnabled: e.target.checked })}
              />
              Online Customer Ordering Enabled
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={form.allowDelivery}
                onChange={(e) => setForm({ ...form, allowDelivery: e.target.checked })}
              />
              Delivery Orders Enabled
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 border-t border-slate-100 dark:border-[#27352E] pt-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Default Reservation Duration (Minutes)
              </label>
              <input
                type="number"
                min={30}
                max={360}
                value={form.defaultReservationDuration}
                onChange={(e) =>
                  setForm({ ...form, defaultReservationDuration: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3.5 py-2 text-xs text-slate-900 dark:text-[#F8F5EE]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Table Turnover Buffer Time (Minutes)
              </label>
              <input
                type="number"
                min={0}
                max={120}
                value={form.reservationBufferMinutes}
                onChange={(e) =>
                  setForm({ ...form, reservationBufferMinutes: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3.5 py-2 text-xs text-slate-900 dark:text-[#F8F5EE]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Homepage Special Offer Title
              </label>
              <input
                type="text"
                value={form.specialOfferTitle}
                onChange={(e) => setForm({ ...form, specialOfferTitle: e.target.value })}
                placeholder="Khmer Heritage Lunch & Dinner Set"
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3.5 py-2 text-xs text-slate-900 dark:text-[#F8F5EE]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Homepage Special Offer Description
              </label>
              <input
                type="text"
                value={form.specialOfferDescription}
                onChange={(e) => setForm({ ...form, specialOfferDescription: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3.5 py-2 text-xs text-slate-900 dark:text-[#F8F5EE]"
              />
            </div>
          </div>

          <div className="flex justify-end border-t border-slate-100 dark:border-[#27352E] pt-4">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 dark:bg-[#164B3B] px-6 py-2.5 text-xs font-semibold text-white hover:bg-amber-600 dark:hover:bg-[#0F352A]"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? 'Saving...' : 'Save Restaurant Settings'}</span>
            </button>
          </div>
        </form>
      )}

      {activeTab === 'USERS' && isSuperAdmin && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <form
            onSubmit={handleCreateUser}
            className="rounded-2xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] p-6 shadow-2xs space-y-4"
          >
            <h2 className="font-serif text-lg font-bold text-slate-900 dark:text-[#F8F5EE]">Create Staff Account</h2>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Full Name *</label>
              <input
                type="text"
                required
                value={newUser.fullName}
                onChange={(e) => setNewUser({ ...newUser, fullName: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3 py-2 text-xs text-slate-900 dark:text-[#F8F5EE]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Email *</label>
              <input
                type="email"
                required
                value={newUser.email}
                onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3 py-2 text-xs text-slate-900 dark:text-[#F8F5EE]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Password *</label>
              <input
                type="password"
                required
                value={newUser.password}
                onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3 py-2 text-xs text-slate-900 dark:text-[#F8F5EE]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Assign Role *</label>
              <select
                value={newUser.roleName}
                onChange={(e) => setNewUser({ ...newUser, roleName: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3 py-2 text-xs text-slate-900 dark:text-[#F8F5EE]"
              >
                <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                <option value="ADMIN">ADMIN</option>
                <option value="CASHIER">CASHIER</option>
                <option value="KITCHEN">KITCHEN</option>
                <option value="CUSTOMER">CUSTOMER</option>
              </select>
            </div>
            <button
              type="submit"
              className="w-full rounded-xl bg-slate-900 dark:bg-[#164B3B] py-2.5 text-xs font-semibold text-white hover:bg-amber-600 dark:hover:bg-[#0F352A]"
            >
              Create Account
            </button>
          </form>

          <div className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] p-6 shadow-2xs">
            <h2 className="font-serif text-lg font-bold text-slate-900 dark:text-[#F8F5EE]">Active Users & Roles</h2>
            <div className="mt-4 divide-y divide-slate-100 dark:divide-[#27352E]">
              {staffUsers.map((u) => (
                <div key={u.id} className="flex items-center justify-between py-3 text-xs">
                  <div>
                    <p className="font-bold text-slate-900 dark:text-[#F8F5EE]">{u.fullName}</p>
                    <p className="text-slate-500 dark:text-slate-400">{u.email}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="rounded-full bg-slate-100 dark:bg-[#111714] px-3 py-1 font-bold text-slate-800 dark:text-slate-200">
                      {u.role}
                    </span>
                    {u.id !== user.id && (
                      <button
                        type="button"
                        onClick={() => setDeleteUserTarget(u)}
                        className="text-rose-600 hover:text-rose-700"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'AUDIT' && isSuperAdmin && (
        <div className="rounded-2xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] p-6 shadow-2xs">
          <h2 className="font-serif text-lg font-bold text-slate-900 dark:text-[#F8F5EE]">Security Audit Trail</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-[#27352E] text-[11px] font-bold uppercase text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="pb-2">Time</th>
                  <th className="pb-2">Actor</th>
                  <th className="pb-2">Action</th>
                  <th className="pb-2">Entity</th>
                  <th className="pb-2">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#27352E]">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 text-slate-500 dark:text-slate-400">
                      {new Date(log.createdAt).toLocaleString()}
                    </td>
                    <td className="py-2.5 font-medium text-slate-700 dark:text-slate-300">{log.user?.email || 'System'}</td>
                    <td className="py-2.5 font-bold text-slate-900 dark:text-[#F8F5EE]">{log.action}</td>
                    <td className="py-2.5 text-slate-700 dark:text-slate-300">{log.entityType}</td>
                    <td className="py-2.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={Boolean(deleteUserTarget)}
        title={`Remove ${deleteUserTarget?.email}?`}
        message="This staff account will be permanently deleted."
        confirmLabel="Delete Account"
        onConfirm={handleDeleteUser}
        onCancel={() => setDeleteUserTarget(null)}
      />
    </div>
  );
}
