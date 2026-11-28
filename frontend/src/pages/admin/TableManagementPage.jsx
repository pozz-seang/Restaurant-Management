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
} from 'lucide-react';
import api from '../../services/api';
import { getSocket } from '../../services/socket';
import { useToast } from '../../context/ToastContext';

const STATUS_STYLES = {
  AVAILABLE: 'bg-emerald-50/70 border-emerald-200 text-emerald-950',
  OCCUPIED: 'bg-violet-50/80 border-violet-300 text-violet-950',
  RESERVED: 'bg-indigo-50/80 border-indigo-200 text-indigo-950',
  CLEANING: 'bg-slate-100 border-slate-300 text-slate-700',
};

const BADGE_STYLES = {
  AVAILABLE: 'bg-emerald-600 text-white',
  OCCUPIED: 'bg-violet-600 text-white',
  RESERVED: 'bg-indigo-600 text-white',
  CLEANING: 'bg-slate-600 text-white',
};

export default function TableManagementPage() {
  const toast = useToast();
  const [tables, setTables] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeZone, setActiveZone] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [reservationModalOpen, setReservationModalOpen] = useState(false);
  const [editingTable, setEditingTable] = useState(null);

  const [form, setForm] = useState({
    tableNumber: '',
    name: '',
    capacity: 4,
    floorZone: 'Main Hall',
    status: 'AVAILABLE',
    isActive: true,
    autoGenerateQr: true,
  });

  const [resForm, setResForm] = useState({
    tableId: '',
    customerName: '',
    customerPhone: '',
    guestCount: 2,
    reservationTime: '',
    notes: '',
  });

  const fetchTables = async () => {
    setLoading(true);
    try {
      const [tblRes, resvRes] = await Promise.all([
        api.get('/tables?includeInactive=true'),
        api.get('/tables/reservations'),
      ]);
      setTables(tblRes.data.data || []);
      setReservations(resvRes.data.data || []);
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

  const handleQuickStatus = async (tbl, nextStatus) => {
    try {
      await api.put(`/tables/${tbl.id}`, { status: nextStatus });
      toast.info(`${tbl.tableNumber} marked as ${nextStatus}`);
      fetchTables();
    } catch (err) {
      toast.error('Failed to update status');
    }
  };

  const handleToggleActive = async (tbl) => {
    try {
      await api.put(`/tables/${tbl.id}`, { isActive: !tbl.isActive });
      toast.success(`${tbl.tableNumber} ${!tbl.isActive ? 'activated' : 'deactivated'}`);
      fetchTables();
    } catch (err) {
      toast.error('Failed to toggle table');
    }
  };

  const handleDeleteTable = async (tbl) => {
    if (!window.confirm(`Delete ${tbl.tableNumber} and its linked QR code?`)) return;
    try {
      await api.delete(`/tables/${tbl.id}`);
      toast.success(`Deleted ${tbl.tableNumber}`);
      fetchTables();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete table');
    }
  };

  const handleSaveReservation = async (e) => {
    e.preventDefault();
    try {
      await api.post('/tables/reservations', resForm);
      toast.success('Reservation saved');
      setReservationModalOpen(false);
      fetchTables();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to create reservation');
    }
  };

  const filteredTables = tables.filter(
    (t) => activeZone === 'ALL' || t.floorZone === activeZone
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-serif text-2xl font-bold text-slate-900">
            Table Management
          </h1>
          <p className="text-xs text-slate-500">
            Create tables, activate/deactivate seating, monitor live occupancy, and manage table QR links.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setResForm({
                tableId: tables[0]?.id || '',
                customerName: '',
                customerPhone: '',
                guestCount: 2,
                reservationTime: new Date(Date.now() + 3600000).toISOString().slice(0, 16),
                notes: '',
              });
              setReservationModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Calendar className="h-4 w-4 text-violet-600" />
            <span>New Reservation</span>
          </button>

          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-violet-700"
          >
            <Plus className="h-4 w-4" />
            <span>Add Table</span>
          </button>
        </div>
      </div>

      {/* Zone Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        {zones.map((z) => (
          <button
            key={z}
            type="button"
            onClick={() => setActiveZone(z)}
            className={`shrink-0 rounded-xl px-3.5 py-1.5 text-xs font-bold transition ${
              activeZone === z
                ? 'bg-violet-600 text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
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
          {filteredTables.map((tbl) => (
            <div
              key={tbl.id}
              className={`flex flex-col justify-between rounded-2xl border-2 p-5 transition shadow-2xs ${
                !tbl.isActive
                  ? 'bg-slate-100 border-slate-300 opacity-75'
                  : STATUS_STYLES[tbl.status] || STATUS_STYLES.AVAILABLE
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-serif text-xl font-bold">{tbl.tableNumber}</span>
                  <div className="flex items-center gap-1.5">
                    {!tbl.isActive && (
                      <span className="rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">
                        INACTIVE
                      </span>
                    )}
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                        BADGE_STYLES[tbl.status]
                      }`}
                    >
                      {tbl.status}
                    </span>
                  </div>
                </div>
                <p className="mt-1 text-xs font-semibold opacity-90">{tbl.name}</p>
                <p className="text-[11px] opacity-75">{tbl.floorZone}</p>

                <div className="mt-3 flex items-center gap-3 text-xs">
                  <span className="inline-flex items-center gap-1 font-medium">
                    <Users className="h-3.5 w-3.5" /> {tbl.capacity} seats
                  </span>
                  <Link
                    to="/admin/qr-codes"
                    className="inline-flex items-center gap-1 font-bold text-violet-700 hover:underline"
                  >
                    <QrCode className="h-3.5 w-3.5" /> {tbl.qrCodes?.length || 0} QR
                  </Link>
                </div>

                {tbl.activeOrder && (
                  <div className="mt-3 rounded-xl bg-white/90 p-2.5 text-xs text-slate-900 border border-violet-200">
                    <p className="font-bold">Active: {tbl.activeOrder.orderNumber}</p>
                    <p className="text-[11px] text-slate-600">
                      {tbl.activeOrder.status} · ${Number(tbl.activeOrder.totalAmount).toFixed(2)}
                    </p>
                  </div>
                )}
              </div>

              <div className="mt-4 space-y-2.5 border-t border-black/10 pt-3">
                <div className="grid grid-cols-4 gap-1">
                  {['AVAILABLE', 'OCCUPIED', 'RESERVED', 'CLEANING'].map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => handleQuickStatus(tbl, st)}
                      className={`rounded-lg py-1.5 text-[10px] font-bold transition ${
                        tbl.status === st
                          ? 'bg-slate-900 text-white'
                          : 'bg-white/80 text-slate-700 hover:bg-white'
                      }`}
                    >
                      {st.slice(0, 4)}
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-between gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleToggleActive(tbl)}
                    className="inline-flex items-center gap-1 rounded-lg bg-white/85 px-2.5 py-1.5 text-[11px] font-bold text-slate-800 hover:bg-white"
                  >
                    <Power className="h-3 w-3" />
                    {tbl.isActive ? 'Deactivate' : 'Activate'}
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(tbl)}
                      className="rounded-lg bg-white/85 p-1.5 text-slate-800 hover:bg-white"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteTable(tbl)}
                      className="rounded-lg bg-white/85 p-1.5 text-rose-600 hover:bg-white"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Reservations List */}
      {reservations.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xs">
          <h2 className="font-serif text-lg font-bold text-slate-900">Upcoming Reservations</h2>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {reservations.map((r) => (
              <div key={r.id} className="rounded-xl border border-slate-200 p-4 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900">
                    {r.table?.tableNumber} — {r.customerName}
                  </span>
                  <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-800">
                    {r.guestCount} Guests
                  </span>
                </div>
                <p className="text-slate-500">
                  {new Date(r.reservationTime).toLocaleString()} · {r.customerPhone}
                </p>
                {r.notes && <p className="italic text-slate-500">"{r.notes}"</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Create / Edit Table Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 p-0 sm:p-4 backdrop-blur-xs animate-backdrop-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setModalOpen(false);
          }}
        >
          <div className="max-h-[80vh] w-full max-w-md overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-2xl animate-sheet-up">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="font-serif text-lg font-bold text-slate-900">
                {editingTable ? `Edit ${editingTable.tableNumber}` : 'Create New Table'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTable} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Table Number *</label>
                  <input
                    type="text"
                    required
                    value={form.tableNumber}
                    onChange={(e) => setForm({ ...form, tableNumber: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Capacity *</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={form.capacity}
                    onChange={(e) => setForm({ ...form, capacity: Number(e.target.value) })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">Table Name *</label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Zone</label>
                  <input
                    type="text"
                    value={form.floorZone}
                    onChange={(e) => setForm({ ...form, floorZone: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="AVAILABLE">AVAILABLE</option>
                    <option value="OCCUPIED">OCCUPIED</option>
                    <option value="RESERVED">RESERVED</option>
                    <option value="CLEANING">CLEANING</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                />
                Table Active (Accepting QR Orders)
              </label>

              {!editingTable && (
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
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
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-violet-600 px-5 py-2 text-xs font-bold text-white hover:bg-violet-700"
                >
                  Save Table
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reservation Modal */}
      {reservationModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 p-0 sm:p-4 backdrop-blur-xs animate-backdrop-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setReservationModalOpen(false);
          }}
        >
          <div className="max-h-[80vh] w-full max-w-md overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-2xl animate-sheet-up">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="font-serif text-lg font-bold text-slate-900">Book Table Reservation</h2>
              <button
                type="button"
                onClick={() => setReservationModalOpen(false)}
                className="text-slate-400"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveReservation} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Table *</label>
                <select
                  required
                  value={resForm.tableId}
                  onChange={(e) => setResForm({ ...resForm, tableId: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                >
                  {tables.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.tableNumber} — {t.name} ({t.capacity} seats)
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Guest Name *</label>
                  <input
                    type="text"
                    required
                    value={resForm.customerName}
                    onChange={(e) => setResForm({ ...resForm, customerName: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Phone *</label>
                  <input
                    type="tel"
                    required
                    value={resForm.customerPhone}
                    onChange={(e) => setResForm({ ...resForm, customerPhone: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Guests</label>
                  <input
                    type="number"
                    min={1}
                    value={resForm.guestCount}
                    onChange={(e) => setResForm({ ...resForm, guestCount: Number(e.target.value) })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Date & Time *</label>
                  <input
                    type="datetime-local"
                    required
                    value={resForm.reservationTime}
                    onChange={(e) => setResForm({ ...resForm, reservationTime: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReservationModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-violet-600 px-5 py-2 text-xs font-bold text-white hover:bg-violet-700"
                >
                  Confirm
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
