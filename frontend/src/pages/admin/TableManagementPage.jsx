import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Plus,
  Users,
  Edit3,
  Trash2,
  QrCode,
  Calendar,
  Power,
  X,
  Clock,
  Save,
} from 'lucide-react';
import api from '../../services/api';
import { getSocket } from '../../services/socket';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../context/AuthContext';
import ConfirmDialog from '../../components/ConfirmDialog';

const STATUS_STYLES = {
  AVAILABLE: 'bg-emerald-50/80 border-emerald-300 text-emerald-950 dark:bg-emerald-950/30 dark:border-emerald-700 dark:text-emerald-100',
  OCCUPIED: 'bg-rose-50/80 border-rose-300 text-rose-950 dark:bg-rose-950/30 dark:border-rose-700 dark:text-rose-100',
  RESERVED: 'bg-amber-50/85 border-amber-300 text-amber-950 dark:bg-amber-950/30 dark:border-amber-700 dark:text-amber-100',
  CLEANING: 'bg-slate-100 border-slate-300 text-slate-700 dark:bg-slate-800/50 dark:border-slate-700 dark:text-slate-300',
  UNAVAILABLE: 'bg-slate-100 border-slate-300 text-slate-600 dark:bg-slate-800/50 dark:border-slate-700 dark:text-slate-400',
};

const BADGE_STYLES = {
  AVAILABLE: 'bg-emerald-600 text-white',
  OCCUPIED: 'bg-rose-600 text-white',
  RESERVED: 'bg-amber-500 text-white',
  CLEANING: 'bg-slate-600 text-white',
  UNAVAILABLE: 'bg-slate-500 text-white',
};

export default function TableManagementPage() {
  const toast = useToast();
  const { user } = useAuth();
  const canManageTables = ['SUPER_ADMIN', 'ADMIN'].includes(user?.role);
  const [tables, setTables] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeZone, setActiveZone] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTable, setEditingTable] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const [bookingConfig, setBookingConfig] = useState({
    defaultReservationDuration: 90,
    reservationBufferMinutes: 15,
  });
  const [savingConfig, setSavingConfig] = useState(false);

  const [form, setForm] = useState({
    tableNumber: '',
    name: '',
    capacity: 4,
    floorZone: 'Main Hall',
    tableShape: 'RECTANGLE',
    status: 'AVAILABLE',
    isActive: true,
    autoGenerateQr: true,
  });

  const fetchTables = async () => {
    setLoading(true);
    try {
      const [tblRes, setRes] = await Promise.all([
        api.get('/tables?includeInactive=true'),
        api.get('/settings'),
      ]);
      setTables(tblRes.data.data || []);
      const s = setRes.data.data?.settings;
      if (s) {
        setBookingConfig({
          defaultReservationDuration: s.defaultReservationDuration ?? 90,
          reservationBufferMinutes: s.reservationBufferMinutes ?? 15,
        });
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTables();
    const socket = getSocket();
    socket.on('table:updated', fetchTables);
    socket.on('order:new', fetchTables);
    return () => {
      socket.off('table:updated', fetchTables);
      socket.off('order:new', fetchTables);
    };
  }, []);

  const zones = ['ALL', ...Array.from(new Set(tables.map((t) => t.floorZone)))];

  const openCreate = () => {
    setEditingTable(null);
    const nextNum = String(tables.length + 1).padStart(2, '0');
    setForm({
      tableNumber: `T${nextNum}`,
      name: `Table ${nextNum}`,
      capacity: 4,
      floorZone: 'Main Hall',
      tableShape: 'RECTANGLE',
      status: 'AVAILABLE',
      isActive: true,
      autoGenerateQr: true,
    });
    setModalOpen(true);
  };

  const openEdit = (tbl) => {
    setEditingTable(tbl);
    setForm({
      tableNumber: tbl.tableNumber,
      name: tbl.name,
      capacity: tbl.capacity,
      floorZone: tbl.floorZone,
      tableShape: tbl.tableShape || 'RECTANGLE',
      status: tbl.status,
      isActive: tbl.isActive,
      autoGenerateQr: false,
    });
    setModalOpen(true);
  };

  const handleSaveTable = async (e) => {
    e.preventDefault();
    try {
      if (editingTable) {
        await api.put(`/tables/${editingTable.id}`, form);
        toast.success(`Updated ${form.tableNumber}`);
      } else {
        await api.post('/tables', {
          ...form,
          frontendBaseUrl: window.location.origin,
        });
        toast.success(`Created ${form.tableNumber} with secure QR code`);
      }
      setModalOpen(false);
      fetchTables();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save table');
    }
  };

  const handleSaveBookingConfig = async (e) => {
    e.preventDefault();
    setSavingConfig(true);
    try {
      await api.put('/settings', bookingConfig);
      toast.success('Reservation duration and buffer times updated');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update booking config');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleQuickStatus = async (tbl, nextStatus) => {
    try {
      await api.put(`/tables/${tbl.id}`, { status: nextStatus });
      toast.info(`${tbl.tableNumber} marked as ${nextStatus}`);
      fetchTables();
    } catch {
      toast.error('Failed to update status');
    }
  };

  const handleToggleActive = async (tbl) => {
    try {
      await api.put(`/tables/${tbl.id}`, { isActive: !tbl.isActive });
      toast.success(`${tbl.tableNumber} ${!tbl.isActive ? 'activated' : 'deactivated'}`);
      fetchTables();
    } catch {
      toast.error('Failed to toggle table');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.delete(`/tables/${deleteTarget.id}`);
      toast.success(`Deleted ${deleteTarget.tableNumber}`);
      setDeleteTarget(null);
      fetchTables();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete table');
    }
  };

  const filteredTables = tables.filter(
    (t) => activeZone === 'ALL' || t.floorZone === activeZone
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-[#164B3B] dark:text-[#F8F5EE]">
            Table & Floor Plan Management
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Manage tables, seating capacities, shapes, zones, availability, and reservation timing rules.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/admin/live-booking"
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#C9A45C]/50 bg-white dark:bg-[#18211D] px-3.5 py-2.5 text-xs font-extrabold text-[#164B3B] dark:text-[#DFC180] hover:bg-[#F8F5EE] dark:hover:bg-[#111714]"
          >
            <Calendar className="h-4 w-4 text-[#C9A45C]" />
            <span>Live Floor Map</span>
          </Link>

          {canManageTables ? (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#164B3B] px-4 py-2.5 text-xs font-extrabold text-[#F8F5EE] shadow-sm hover:bg-[#0F352A]"
            >
              <Plus className="h-4 w-4 text-[#C9A45C]" />
              <span>Add Table</span>
            </button>
          ) : (
            <span
              title="Only Admin / Super Admin can add or delete tables"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-[#27352E] bg-slate-100 dark:bg-[#111714] px-3.5 py-2 text-[11px] font-bold text-slate-500 dark:text-slate-400"
            >
              Cashier Mode (Live Status Only)
            </span>
          )}
        </div>
      </div>

      {/* Reservation Duration & Buffer Time Config (Admin / Super Admin only) */}
      {canManageTables && (
        <form
          onSubmit={handleSaveBookingConfig}
          className="flex flex-col gap-3 rounded-2xl border border-[#C9A45C]/30 bg-white dark:bg-[#18211D] p-4 sm:flex-row sm:items-end"
        >
          <div className="flex items-center gap-2 text-xs font-extrabold text-[#164B3B] dark:text-[#DFC180] sm:pb-2">
            <Clock className="h-4 w-4 text-[#C9A45C]" />
            <span>Booking Window Settings:</span>
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400">
              Default Duration (mins)
            </label>
            <input
              type="number"
              min={30}
              max={360}
              value={bookingConfig.defaultReservationDuration}
              onChange={(e) =>
                setBookingConfig({
                  ...bookingConfig,
                  defaultReservationDuration: Number(e.target.value),
                })
              }
              className="mt-1 w-32 rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] text-slate-900 dark:text-[#F8F5EE] px-3 py-1.5 text-xs font-bold"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-slate-500 dark:text-slate-400">
              Turnover Buffer (mins)
            </label>
            <input
              type="number"
              min={0}
              max={120}
              value={bookingConfig.reservationBufferMinutes}
              onChange={(e) =>
                setBookingConfig({
                  ...bookingConfig,
                  reservationBufferMinutes: Number(e.target.value),
                })
              }
              className="mt-1 w-32 rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] text-slate-900 dark:text-[#F8F5EE] px-3 py-1.5 text-xs font-bold"
            />
          </div>
          <button
            type="submit"
            disabled={savingConfig}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#C9A45C] px-4 py-2 text-xs font-extrabold text-[#164B3B] hover:bg-[#DFC180]"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{savingConfig ? 'Saving...' : 'Save Timing'}</span>
          </button>
        </form>
      )}

      {/* Zone Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        {zones.map((z) => (
          <button
            key={z}
            type="button"
            onClick={() => setActiveZone(z)}
            className={`shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-extrabold transition ${
              activeZone === z
                ? 'bg-[#164B3B] text-[#F8F5EE]'
                : 'bg-white dark:bg-[#18211D] border border-slate-200 dark:border-[#27352E]'
            }`}
          >
            {z === 'ALL' ? `All Tables (${tables.length})` : z}
          </button>
        ))}
      </div>

      {/* Floor Plan Cards */}
      {loading ? (
        <div className="py-12 text-center text-xs text-slate-500">Loading tables...</div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredTables.map((tbl) => {
            const effectiveStatus = !tbl.isActive ? 'UNAVAILABLE' : tbl.status;
            return (
              <div
                key={tbl.id}
                className={`flex flex-col justify-between rounded-2xl border-2 p-5 transition shadow-2xs ${
                  !tbl.isActive
                    ? 'bg-slate-100 border-slate-300 text-slate-700 opacity-85 dark:bg-slate-800/50 dark:border-slate-700 dark:text-slate-300'
                    : STATUS_STYLES[tbl.status] || STATUS_STYLES.AVAILABLE
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xl font-extrabold">{tbl.tableNumber}</span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                        !tbl.isActive
                          ? 'bg-rose-600 text-white'
                          : BADGE_STYLES[effectiveStatus] || BADGE_STYLES.AVAILABLE
                      }`}
                    >
                      {!tbl.isActive ? 'INACTIVE · UNAVAILABLE' : effectiveStatus}
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-bold opacity-90">{tbl.name}</p>
                  <p className="text-[11px] opacity-75">
                    {tbl.floorZone} · {tbl.tableShape || 'RECTANGLE'}
                  </p>

                  <div className="mt-3 flex items-center gap-3 text-xs">
                    <span className="inline-flex items-center gap-1 font-semibold">
                      <Users className="h-3.5 w-3.5" /> {tbl.capacity} seats
                    </span>
                    <Link
                      to="/admin/qr-codes"
                      className="inline-flex items-center gap-1 font-bold text-[#164B3B] dark:text-[#DFC180] hover:underline"
                    >
                      <QrCode className="h-3.5 w-3.5" /> {tbl.qrCodes?.length || 0} QR
                    </Link>
                  </div>

                  {tbl.activeOrder && (
                    <div className="mt-3 rounded-xl bg-white/90 dark:bg-[#111714] p-2.5 text-xs border border-[#C9A45C]/40">
                      <p className="font-bold">Active: {tbl.activeOrder.orderNumber}</p>
                      <p className="text-[11px] opacity-80">
                        {tbl.activeOrder.status} · ${Number(tbl.activeOrder.totalAmount).toFixed(2)}
                      </p>
                    </div>
                  )}
                </div>

                <div className="mt-4 space-y-2.5 border-t border-black/10 dark:border-white/10 pt-3">
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { key: 'AVAILABLE', label: 'Available' },
                      { key: 'OCCUPIED', label: 'Occupied' },
                      { key: 'RESERVED', label: 'Reserved' },
                      { key: 'UNAVAILABLE', label: 'Unavailable' },
                    ].map(({ key: st, label }) => (
                      <button
                        key={st}
                        type="button"
                        disabled={!tbl.isActive}
                        title={
                          !tbl.isActive
                            ? 'Activate this table before changing availability'
                            : `Set ${tbl.tableNumber} to ${label}`
                        }
                        onClick={() => handleQuickStatus(tbl, st)}
                        className={`rounded-lg py-1.5 px-2 text-[11px] font-bold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                          effectiveStatus === st
                            ? 'bg-[#164B3B] text-white'
                            : 'bg-white/80 dark:bg-black/20 hover:bg-white dark:hover:bg-black/40'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {canManageTables && (
                    <div className="flex items-center justify-between gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleToggleActive(tbl)}
                        className="inline-flex items-center gap-1 rounded-lg bg-white/85 dark:bg-black/20 px-2.5 py-1.5 text-[11px] font-bold hover:bg-white dark:hover:bg-black/40"
                      >
                        <Power className="h-3 w-3" />
                        {tbl.isActive ? 'Deactivate' : 'Activate'}
                      </button>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(tbl)}
                          title="Edit Table"
                          className="rounded-lg bg-white/85 dark:bg-black/20 p-1.5 hover:bg-white dark:hover:bg-black/40"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(tbl)}
                          title="Delete Table"
                          className="rounded-lg bg-white/85 dark:bg-black/20 p-1.5 text-rose-600 hover:bg-white dark:hover:bg-black/40"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Table Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 !mt-0 flex items-end sm:items-center justify-center bg-[#202824]/65 p-0 sm:p-4 backdrop-blur-sm animate-backdrop-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#18211D] p-6 shadow-2xl border-t-4 border-[#C9A45C] animate-sheet-up">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-[#27352E] pb-3">
              <h2 className="text-lg font-extrabold text-[#164B3B] dark:text-[#F8F5EE]">
                {editingTable ? `Edit ${editingTable.tableNumber}` : 'Create New Table'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTable} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold">Table Number *</label>
                  <input
                    type="text"
                    required
                    value={form.tableNumber}
                    onChange={(e) => setForm({ ...form, tableNumber: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-3 py-2 text-sm uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold">Capacity *</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={form.capacity}
                    onChange={(e) => setForm({ ...form, capacity: Number(e.target.value) })}
                    className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold">Table Name *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold">Zone</label>
                  <input
                    type="text"
                    value={form.floorZone}
                    onChange={(e) => setForm({ ...form, floorZone: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold">Shape</label>
                  <select
                    value={form.tableShape}
                    onChange={(e) => setForm({ ...form, tableShape: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-2 py-2 text-xs"
                  >
                    <option value="ROUND">Round</option>
                    <option value="SQUARE">Square</option>
                    <option value="RECTANGLE">Rectangle</option>
                    <option value="VIP_BOOTH">VIP Booth</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-2 py-2 text-xs"
                  >
                    <option value="AVAILABLE">AVAILABLE</option>
                    <option value="OCCUPIED">OCCUPIED</option>
                    <option value="RESERVED">RESERVED</option>
                    <option value="CLEANING">CLEANING</option>
                    <option value="UNAVAILABLE">UNAVAILABLE</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                />
                Table Active (Accepting Reservations & QR Orders)
              </label>

              {!editingTable && (
                <label className="flex items-center gap-2 text-xs font-semibold">
                  <input
                    type="checkbox"
                    checked={form.autoGenerateQr}
                    onChange={(e) => setForm({ ...form, autoGenerateQr: e.target.checked })}
                  />
                  Auto-generate unique secure QR code for this table
                </label>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-xl border border-slate-200 dark:border-[#27352E] px-4 py-2 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#164B3B] px-5 py-2 text-xs font-extrabold text-[#F8F5EE] hover:bg-[#0F352A]"
                >
                  Save Table
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.tableNumber}?`}
        message={`This will remove ${deleteTarget?.tableNumber} (${deleteTarget?.name}) and its linked QR code.`}
        confirmLabel="Delete Table"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
