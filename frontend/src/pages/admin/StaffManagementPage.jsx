import React, { useState, useEffect } from 'react';
import {
  Users,
  Plus,
  Edit3,
  KeyRound,
  Power,
  Trash2,
  X,
  ShieldCheck,
  Search,
} from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import ConfirmDialog from '../../components/ConfirmDialog';

const EMPTY_FORM = {
  fullName: '',
  email: '',
  phone: '',
  password: '',
  roleName: 'KITCHEN',
  isActive: true,
};

export default function StaffManagementPage() {
  const { user: currentUser } = useAuth();
  const toast = useToast();
  const isSuperAdmin = currentUser?.role === 'SUPER_ADMIN';

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [resetTarget, setResetTarget] = useState(null);
  const [newPassword, setNewPassword] = useState('');

  const fetchUsers = async () => {
    setLoading(true);
    try {
      const res = await api.get('/auth/users');
      setUsers(res.data.data || []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load staff accounts');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const openCreate = () => {
    setEditingUser(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (u) => {
    setEditingUser(u);
    setForm({
      fullName: u.fullName || '',
      email: u.email || '',
      phone: u.phone || '',
      password: '',
      roleName: u.role || 'KITCHEN',
      isActive: u.isActive,
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingUser) {
        await api.put(`/auth/users/${editingUser.id}`, {
          fullName: form.fullName,
          email: form.email,
          phone: form.phone,
          roleName: form.roleName,
          isActive: form.isActive,
        });
        toast.success(`Updated ${form.fullName}`);
      } else {
        await api.post('/auth/users', form);
        toast.success(`Created staff account for ${form.fullName}`);
      }
      setModalOpen(false);
      fetchUsers();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save staff account');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (u) => {
    if (u.id === currentUser?.id) {
      toast.error('You cannot deactivate your own account.');
      return;
    }
    try {
      await api.put(`/auth/users/${u.id}`, { isActive: !u.isActive });
      toast.success(`${u.fullName} is now ${!u.isActive ? 'Active' : 'Inactive'}`);
      fetchUsers();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update status');
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    if (!resetTarget || newPassword.length < 6) {
      toast.error('Password must be at least 6 characters.');
      return;
    }
    try {
      await api.post(`/auth/users/${resetTarget.id}/reset-password`, { newPassword });
      toast.success(`Password reset for ${resetTarget.email}`);
      setResetTarget(null);
      setNewPassword('');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to reset password');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/auth/users/${deleteTarget.id}`);
      toast.success(`Deleted ${deleteTarget.fullName}`);
      setDeleteTarget(null);
      fetchUsers();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete user');
    }
  };

  const filteredUsers = users.filter((u) => {
    if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        u.fullName?.toLowerCase().includes(q) ||
        u.email?.toLowerCase().includes(q) ||
        u.role?.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const roleBadge = (role) => {
    if (role === 'SUPER_ADMIN') return 'bg-violet-100 text-violet-800';
    if (role === 'ADMIN') return 'bg-indigo-100 text-indigo-800';
    if (role === 'KITCHEN') return 'bg-amber-100 text-amber-800';
    if (role === 'CASHIER') return 'bg-emerald-100 text-emerald-800';
    return 'bg-slate-100 text-slate-700';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-serif text-2xl font-bold text-slate-900 dark:text-[#F8F5EE]">Staff Management</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Create staff accounts, assign Admin or Kitchen roles, activate/deactivate access, and reset passwords.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-violet-700"
        >
          <Plus className="h-4 w-4" />
          <span>Add Staff Account</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search staff by name or email..."
            className="w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] py-2.5 pl-10 pr-4 text-xs text-slate-900 dark:text-[#F8F5EE] focus:border-violet-600 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          {['ALL', 'ADMIN', 'KITCHEN', 'CASHIER', 'SUPER_ADMIN'].map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRoleFilter(r)}
              className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                roleFilter === r
                  ? 'bg-violet-600 text-white'
                  : 'bg-white dark:bg-[#18211D] border border-slate-200 dark:border-[#27352E] text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1E2A25]'
              }`}
            >
              {r.replace('_', ' ')}
            </button>
          ))}
        </div>
      </div>

      {/* Responsive Staff Cards Grid */}
      {loading ? (
        <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">Loading staff accounts...</div>
      ) : filteredUsers.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] p-12 text-center">
          <Users className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" />
          <p className="mt-2 text-sm font-bold text-slate-700 dark:text-slate-300">No staff accounts found</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredUsers.map((u) => {
            const lockedForCurrentUser = !isSuperAdmin && u.role === 'SUPER_ADMIN';
            return (
              <div
                key={u.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] p-5 shadow-2xs space-y-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate text-sm font-bold text-slate-900 dark:text-[#F8F5EE]">{u.fullName}</h3>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">{u.email}</p>
                      {u.phone && <p className="text-[11px] text-slate-400 mt-0.5">{u.phone}</p>}
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                        u.isActive
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                      }`}
                    >
                      {u.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </div>

                  <div className="mt-3 flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${roleBadge(
                        u.role
                      )}`}
                    >
                      <ShieldCheck className="h-3 w-3" />
                      {u.roleDisplayName || u.role}
                    </span>
                  </div>
                </div>

                {!lockedForCurrentUser && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-[#27352E] pt-3">
                    <button
                      type="button"
                      onClick={() => handleToggleActive(u)}
                      disabled={u.id === currentUser?.id}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-[#27352E] px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1E2A25] disabled:opacity-40"
                    >
                      <Power className="h-3.5 w-3.5" />
                      <span>{u.isActive ? 'Deactivate' : 'Activate'}</span>
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => openEdit(u)}
                        title="Edit Staff"
                        className="rounded-lg border border-slate-200 dark:border-[#27352E] p-1.5 text-slate-700 dark:text-slate-300 hover:bg-violet-50 dark:hover:bg-[#1E2A25] hover:text-violet-700 dark:hover:text-[#DFC180]"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setResetTarget(u);
                          setNewPassword('');
                        }}
                        title="Reset Password"
                        className="rounded-lg border border-slate-200 dark:border-[#27352E] p-1.5 text-violet-700 dark:text-[#DFC180] hover:bg-violet-50 dark:hover:bg-[#1E2A25]"
                      >
                        <KeyRound className="h-3.5 w-3.5" />
                      </button>
                      {u.id !== currentUser?.id && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(u)}
                          title="Delete Account"
                          className="rounded-lg border border-rose-200 dark:border-rose-900/60 p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Staff Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 p-0 sm:p-4 backdrop-blur-xs animate-backdrop-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#18211D] border border-slate-200 dark:border-[#27352E] p-6 shadow-2xl max-h-[80vh] overflow-y-auto animate-sheet-up">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-[#27352E] pb-3">
              <h2 className="font-serif text-lg font-bold text-slate-900 dark:text-[#F8F5EE]">
                {editingUser ? `Edit ${editingUser.fullName}` : 'Create Staff Account'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Full Name *</label>
                <input
                  type="text"
                  required
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F8F5EE] focus:border-violet-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Email Address *</label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F8F5EE] focus:border-violet-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Phone Number</label>
                <input
                  type="tel"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="+855 12 ..."
                  className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F8F5EE] focus:border-violet-600 focus:outline-none"
                />
              </div>

              {!editingUser && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Initial Password (min 6 chars) *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F8F5EE] focus:border-violet-600 focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">Role *</label>
                <select
                  value={form.roleName}
                  onChange={(e) => setForm({ ...form, roleName: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F8F5EE] focus:border-violet-600 focus:outline-none"
                >
                  <option value="ADMIN">ADMIN (Full Restaurant Management)</option>
                  <option value="KITCHEN">KITCHEN (Kitchen Display Only)</option>
                  <option value="CASHIER">CASHIER (Orders & Payments)</option>
                  {isSuperAdmin && <option value="SUPER_ADMIN">SUPER_ADMIN (System Owner)</option>}
                </select>
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                />
                Account Active
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 dark:border-[#27352E] px-4 py-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1E2A25]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-violet-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-violet-700"
                >
                  {saving ? 'Saving...' : editingUser ? 'Update Account' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 p-0 sm:p-4 backdrop-blur-xs animate-backdrop-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setResetTarget(null);
          }}
        >
          <div className="max-h-[80vh] w-full max-w-md overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#18211D] border border-slate-200 dark:border-[#27352E] p-6 shadow-2xl animate-sheet-up">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-[#27352E] pb-3">
              <h2 className="font-serif text-lg font-bold text-slate-900 dark:text-[#F8F5EE]">Reset Password</h2>
              <button type="button" onClick={() => setResetTarget(null)} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              Set a new password for <strong>{resetTarget.fullName}</strong> ({resetTarget.email}).
            </p>
            <form onSubmit={handleResetPassword} className="mt-4 space-y-4">
              <input
                type="password"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Enter new password (min 6 characters)"
                className="w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F8F5EE] focus:border-violet-600 focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="rounded-xl border border-slate-200 dark:border-[#27352E] px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#1E2A25]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-violet-600 px-5 py-2 text-xs font-bold text-white hover:bg-violet-700"
                >
                  Reset Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.fullName}?`}
        message={`This will permanently remove staff account ${deleteTarget?.email}.`}
        confirmLabel="Delete Account"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
