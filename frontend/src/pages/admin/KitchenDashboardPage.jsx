import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  ChefHat,
  Clock,
  CheckCircle2,
  Flame,
  Bell,
  RefreshCw,
  AlertTriangle,
  Volume2,
  VolumeX,
  Utensils,
  Package,
  Search,
  Plus,
  Minus,
} from 'lucide-react';
import api from '../../services/api';
import { getSocket } from '../../services/socket';
import { useToast } from '../../context/ToastContext';
import { playChime } from '../../utils/sound';

export default function KitchenDashboardPage() {
  const toast = useToast();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState('ACTIVE');
  const [liveAlert, setLiveAlert] = useState('');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [updatingOrderId, setUpdatingOrderId] = useState(null);
  const [, setTick] = useState(0);
  const soundEnabledRef = useRef(true);

  // [CH-2] Kitchen Workspace Tab + Ingredient Stock State
  const [workspaceTab, setWorkspaceTab] = useState('QUEUE'); // 'QUEUE' | 'STOCK'
  const [ingredients, setIngredients] = useState([]);
  const [stockSummary, setStockSummary] = useState({ total: 0, lowCount: 0, outCount: 0, alertCount: 0 });
  const [stockLoading, setStockLoading] = useState(false);
  const [stockSearch, setStockSearch] = useState('');
  const [stockFilter, setStockFilter] = useState('ALL'); // 'ALL' | 'LOW' | 'OUT'
  const [adjustingId, setAdjustingId] = useState(null);
  const [showAddIngredient, setShowAddIngredient] = useState(false);
  const [newIngForm, setNewIngForm] = useState({
    name: '',
    nameKh: '',
    category: 'Protein',
    unit: 'kg',
    quantity: '',
    lowStockThreshold: '5',
  });
  const [restockTarget, setRestockTarget] = useState(null);
  const [restockValue, setRestockValue] = useState('');

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  // Live preparation timer refresh every 15s
  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 15000);
    return () => clearInterval(timer);
  }, []);

  const fetchKitchenOrders = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/orders');
      setOrders(res.data.data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchIngredients = useCallback(async () => {
    setStockLoading(true);
    try {
      const params = new URLSearchParams();
      if (stockFilter !== 'ALL') params.set('filter', stockFilter);
      if (stockSearch.trim()) params.set('search', stockSearch.trim());
      const res = await api.get(`/ingredients?${params.toString()}`);
      setIngredients(res.data.data || []);
      if (res.data.summary) setStockSummary(res.data.summary);
    } catch (err) {
      console.error(err);
    } finally {
      setStockLoading(false);
    }
  }, [stockFilter, stockSearch]);

  useEffect(() => {
    fetchKitchenOrders();
    fetchIngredients();
    const socket = getSocket();
    socket.emit('join:kitchen');

    const onNewOrder = (newOrder) => {
      const locationLabel = newOrder.table
        ? `Table ${newOrder.table.tableNumber}`
        : newOrder.orderType;
      setLiveAlert(`NEW ORDER RECEIVED: #${newOrder.orderNumber} (${locationLabel})`);
      toast.info(`New kitchen order #${newOrder.orderNumber} — ${locationLabel}`, 6000);
      if (soundEnabledRef.current) {
        playChime('order');
      }
      fetchKitchenOrders();
      setTimeout(() => setLiveAlert(''), 10000);
    };

    const onUpdatedOrder = () => {
      fetchKitchenOrders();
    };

    const onInventoryUpdated = () => {
      fetchIngredients();
    };

    socket.on('order:new', onNewOrder);
    socket.on('order:updated', onUpdatedOrder);
    socket.on('inventory:updated', onInventoryUpdated);

    return () => {
      socket.off('order:new', onNewOrder);
      socket.off('order:updated', onUpdatedOrder);
      socket.off('inventory:updated', onInventoryUpdated);
    };
  }, [fetchKitchenOrders, fetchIngredients]);

  const handleStatusUpdate = async (orderId, nextStatus) => {
    if (updatingOrderId) return;
    setUpdatingOrderId(orderId);
    try {
      await api.put(`/orders/${orderId}/status`, { status: nextStatus });
      toast.success(
        nextStatus === 'READY'
          ? 'Dish marked Ready to Serve!'
          : `Order moved to ${nextStatus}`
      );
      await fetchKitchenOrders();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update order status');
      fetchKitchenOrders();
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const handleAdjustStock = async (itemId, payload) => {
    setAdjustingId(itemId);
    try {
      const res = await api.post(`/ingredients/${itemId}/adjust`, payload);
      toast.success(res.data.message);
      setRestockTarget(null);
      await fetchIngredients();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to adjust stock');
    } finally {
      setAdjustingId(null);
    }
  };

  const handleCreateIngredient = async (e) => {
    e.preventDefault();
    try {
      await api.post('/ingredients', {
        name: newIngForm.name,
        nameKh: newIngForm.nameKh || null,
        category: newIngForm.category,
        unit: newIngForm.unit,
        quantity: Number(newIngForm.quantity || 0),
        lowStockThreshold: Number(newIngForm.lowStockThreshold || 5),
      });
      toast.success('Ingredient added to kitchen inventory.');
      setNewIngForm({
        name: '',
        nameKh: '',
        category: 'Protein',
        unit: 'kg',
        quantity: '',
        lowStockThreshold: '5',
      });
      setShowAddIngredient(false);
      await fetchIngredients();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not add ingredient');
    }
  };

  const activeCount = orders.filter((o) =>
    ['NEW', 'ACCEPTED', 'CONFIRMED', 'PREPARING', 'READY'].includes(o.status)
  ).length;
  const newCount = orders.filter((o) => o.status === 'NEW').length;

  const displayedOrders = orders.filter((o) => {
    if (filterStatus === 'ACTIVE') {
      return ['NEW', 'ACCEPTED', 'CONFIRMED', 'PREPARING', 'READY'].includes(o.status);
    }
    if (filterStatus === 'ACCEPTED') {
      return o.status === 'ACCEPTED' || o.status === 'CONFIRMED';
    }
    if (filterStatus === 'PREVIOUS') {
      return ['SERVED', 'COMPLETED', 'CANCELLED'].includes(o.status);
    }
    return o.status === filterStatus;
  });

  const getElapsedMinutes = (createdAt) => {
    const diffMs = Date.now() - new Date(createdAt).getTime();
    return Math.max(0, Math.floor(diffMs / 60000));
  };

  return (
    <div className="space-y-6">
      {/* KDS Header */}
      <div className="flex flex-col gap-4 rounded-2xl bg-[#164B3B] border border-[#C9A45C]/40 p-5 text-[#F8F5EE] shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#C9A45C] text-[#164B3B] shadow-md">
              <ChefHat className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold">SRE KHMER Kitchen Display</h1>
              <p className="text-xs text-[#DFC180]">
                NEW → ACCEPTED → PREPARING → READY → SERVED · {activeCount} active · {newCount} new
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const next = !soundEnabled;
                setSoundEnabled(next);
                if (next) playChime('order');
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold transition ${
                soundEnabled
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'bg-[#0F352A] text-slate-300'
              }`}
            >
              {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              <span>{soundEnabled ? 'Sound Alert ON' : 'Muted'}</span>
            </button>

            <button
              type="button"
              onClick={() => playChime('order')}
              className="rounded-xl bg-[#0F352A] px-3 py-2 text-xs font-semibold text-[#F8F5EE] hover:bg-black/30"
            >
              Test Bell
            </button>

            <button
              type="button"
              onClick={fetchKitchenOrders}
              className="rounded-xl bg-[#0F352A] p-2 text-[#DFC180] hover:bg-black/30"
              title="Refresh Tickets"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Workspace Mode + Workflow Filter Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setWorkspaceTab('QUEUE')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                workspaceTab === 'QUEUE'
                  ? 'bg-[#C9A45C] text-[#164B3B]'
                  : 'bg-[#0F352A] text-[#F8F5EE] hover:bg-black/25'
              }`}
            >
              <ChefHat className="h-4 w-4" />
              <span>Kitchen Queue ({activeCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setWorkspaceTab('STOCK')}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
                workspaceTab === 'STOCK'
                  ? 'bg-[#C9A45C] text-[#164B3B]'
                  : 'bg-[#0F352A] text-[#F8F5EE] hover:bg-black/25'
              }`}
            >
              <Package className="h-4 w-4" />
              <span>Ingredient Stock</span>
              {stockSummary.alertCount > 0 && (
                <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                  {stockSummary.alertCount} Low
                </span>
              )}
            </button>
          </div>
        </div>

        {workspaceTab === 'QUEUE' && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar border-t border-white/10 pt-3">
            {[
              { key: 'ACTIVE', label: `Active Queue (${activeCount})` },
              { key: 'NEW', label: `New (${newCount})` },
              { key: 'ACCEPTED', label: 'Accepted' },
              { key: 'PREPARING', label: 'Preparing' },
              { key: 'READY', label: 'Ready' },
              { key: 'PREVIOUS', label: 'Served & Past' },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilterStatus(tab.key)}
                className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
                  filterStatus === tab.key
                    ? 'bg-[#C9A45C] text-[#164B3B]'
                    : 'bg-[#0F352A]/80 text-[#F8F5EE]/85 hover:bg-[#0F352A]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* [CH-2] Low Stock Alert Banner */}
      {stockSummary.alertCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs text-amber-950 dark:text-amber-100">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0" />
            <div>
              <p className="font-extrabold">
                Low Stock Alert · <span lang="km">ជូនដំណឹងស្តុកគ្រឿងផ្សំទាប</span>
              </p>
              <p className="font-semibold opacity-90">
                {stockSummary.outCount} out of stock, {stockSummary.lowCount} running low. Check ingredients to avoid menu shortages.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setWorkspaceTab('STOCK');
              setStockFilter('LOW');
            }}
            className="min-h-[38px] rounded-xl bg-[#164B3B] px-3.5 py-1.5 text-xs font-extrabold text-[#F8F5EE] hover:bg-[#0F352A]"
          >
            View Low Stock ({stockSummary.alertCount})
          </button>
        </div>
      )}

      {/* Prominent New Order Alert Banner */}
      {liveAlert && (
        <div className="flex items-center gap-3 rounded-2xl bg-[#C9A45C] px-5 py-4 text-sm font-extrabold text-[#164B3B] shadow-lg">
          <Bell className="h-5 w-5 animate-bounce shrink-0" />
          <span>{liveAlert}</span>
        </div>
      )}

      {workspaceTab === 'STOCK' ? (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] p-4">
            <div className="flex flex-1 flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={stockSearch}
                  onChange={(e) => setStockSearch(e.target.value)}
                  placeholder="Search ingredient (Khmer / English)..."
                  className="w-full rounded-xl border border-slate-200 dark:border-[#27352E] dark:bg-[#111714] py-2 pl-9 pr-3 text-xs font-semibold focus:border-[#C9A45C] focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-1.5">
                {[
                  { key: 'ALL', label: `All (${stockSummary.total})` },
                  { key: 'LOW', label: `Low / Out (${stockSummary.alertCount})` },
                  { key: 'OUT', label: `Out (${stockSummary.outCount})` },
                ].map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setStockFilter(f.key)}
                    className={`rounded-xl px-3 py-2 text-xs font-extrabold transition ${
                      stockFilter === f.key
                        ? 'bg-[#164B3B] text-[#F8F5EE]'
                        : 'border border-slate-200 dark:border-[#27352E] text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowAddIngredient((v) => !v)}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#C9A45C] px-4 py-2 text-xs font-extrabold text-[#164B3B] hover:bg-[#DFC180]"
            >
              <Plus className="h-4 w-4" />
              <span>Add Ingredient</span>
            </button>
          </div>

          {showAddIngredient && (
            <form
              onSubmit={handleCreateIngredient}
              className="rounded-2xl border border-[#C9A45C]/40 bg-white dark:bg-[#18211D] p-4 grid grid-cols-1 gap-3 sm:grid-cols-6"
            >
              <input
                type="text"
                required
                value={newIngForm.name}
                onChange={(e) => setNewIngForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="Ingredient name *"
                className="sm:col-span-2 rounded-xl border border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-3 py-2 text-xs font-semibold"
              />
              <input
                type="text"
                value={newIngForm.nameKh}
                onChange={(e) => setNewIngForm((p) => ({ ...p, nameKh: e.target.value }))}
                placeholder="Khmer name (ឈ្មោះខ្មែរ)"
                className="sm:col-span-2 rounded-xl border border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-3 py-2 text-xs font-semibold"
              />
              <input
                type="text"
                required
                value={newIngForm.unit}
                onChange={(e) => setNewIngForm((p) => ({ ...p, unit: e.target.value }))}
                placeholder="Unit (kg/L/pcs)"
                className="rounded-xl border border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-3 py-2 text-xs font-semibold"
              />
              <input
                type="number"
                step="0.1"
                min="0"
                required
                value={newIngForm.quantity}
                onChange={(e) => setNewIngForm((p) => ({ ...p, quantity: e.target.value }))}
                placeholder="Qty *"
                className="rounded-xl border border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-3 py-2 text-xs font-semibold"
              />
              <input
                type="text"
                value={newIngForm.category}
                onChange={(e) => setNewIngForm((p) => ({ ...p, category: e.target.value }))}
                placeholder="Category"
                className="sm:col-span-2 rounded-xl border border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-3 py-2 text-xs font-semibold"
              />
              <input
                type="number"
                step="0.1"
                min="0"
                required
                value={newIngForm.lowStockThreshold}
                onChange={(e) =>
                  setNewIngForm((p) => ({ ...p, lowStockThreshold: e.target.value }))
                }
                placeholder="Low alert threshold"
                className="sm:col-span-2 rounded-xl border border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-3 py-2 text-xs font-semibold"
              />
              <div className="sm:col-span-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddIngredient(false)}
                  className="rounded-xl border border-slate-200 dark:border-[#27352E] px-3 py-2 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#164B3B] px-4 py-2 text-xs font-extrabold text-[#F8F5EE]"
                >
                  Save Ingredient
                </button>
              </div>
            </form>
          )}

          {stockLoading && ingredients.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500">Loading kitchen stock...</div>
          ) : ingredients.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] p-12 text-center text-xs text-slate-500">
              No ingredients match your current filter.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
              {ingredients.map((item) => {
                const statusBadge =
                  item.stockStatus === 'OUT'
                    ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                    : item.stockStatus === 'LOW'
                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                    : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300';
                const statusLabel =
                  item.stockStatus === 'OUT'
                    ? 'Out'
                    : item.stockStatus === 'LOW'
                    ? 'Low'
                    : 'In stock';
                return (
                  <div
                    key={item.id}
                    className={`rounded-2xl border p-4 bg-white dark:bg-[#18211D] space-y-3 ${
                      item.stockStatus === 'OUT'
                        ? 'border-rose-300 dark:border-rose-800'
                        : item.stockStatus === 'LOW'
                        ? 'border-amber-300 dark:border-amber-800'
                        : 'border-slate-200 dark:border-[#27352E]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        {item.nameKh && (
                          <p
                            lang="km"
                            className="font-khmer-body truncate text-xs font-bold text-[#A6833E] dark:text-[#DFC180]"
                          >
                            {item.nameKh}
                          </p>
                        )}
                        <h3 className="text-sm font-extrabold truncate">{item.name}</h3>
                        <p className="text-[11px] text-slate-500">
                          {item.category} · Low below {item.lowStockThreshold} {item.unit}
                        </p>
                      </div>
                      <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${statusBadge}`}>
                        {statusLabel}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-slate-100 dark:border-[#27352E] pt-3">
                      <span className="text-base font-extrabold text-[#164B3B] dark:text-[#DFC180]">
                        {item.quantity} {item.unit}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={adjustingId === item.id || item.quantity <= 0}
                          onClick={() => handleAdjustStock(item.id, { delta: -1 })}
                          aria-label={`Decrease ${item.name}`}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-[#27352E] hover:bg-slate-50 dark:hover:bg-white/10 disabled:opacity-40"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={adjustingId === item.id}
                          onClick={() => handleAdjustStock(item.id, { delta: 1 })}
                          aria-label={`Increase ${item.name}`}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-[#27352E] hover:bg-slate-50 dark:hover:bg-white/10 disabled:opacity-40"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRestockTarget(item);
                            setRestockValue(String(item.quantity));
                          }}
                          className="min-h-[36px] rounded-xl bg-[#164B3B] px-3 py-1.5 text-[11px] font-extrabold text-[#F8F5EE] hover:bg-[#0F352A]"
                        >
                          Restock
                        </button>
                      </div>
                    </div>

                    {restockTarget?.id === item.id && (
                      <div className="flex items-center gap-2 pt-1">
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          value={restockValue}
                          onChange={(e) => setRestockValue(e.target.value)}
                          className="w-24 rounded-xl border border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-2.5 py-1.5 text-xs font-bold"
                        />
                        <button
                          type="button"
                          disabled={adjustingId === item.id}
                          onClick={() =>
                            handleAdjustStock(item.id, { setQuantity: Number(restockValue || 0) })
                          }
                          className="rounded-xl bg-[#C9A45C] px-3 py-1.5 text-[11px] font-extrabold text-[#164B3B]"
                        >
                          Set
                        </button>
                        <button
                          type="button"
                          onClick={() => setRestockTarget(null)}
                          className="text-[11px] font-semibold text-slate-400"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* KDS Ticket Cards Grid */}
          {loading && orders.length === 0 ? (
        <div className="py-16 text-center text-xs text-slate-500">Loading kitchen tickets...</div>
      ) : displayedOrders.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] p-14 text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500" />
          <h3 className="mt-3 text-lg font-extrabold">No Orders in This View</h3>
          <p className="mt-1 text-xs text-slate-500">
            Incoming customer orders appear automatically with a sound alert.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {displayedOrders.map((ord) => {
            const elapsed = getElapsedMinutes(ord.createdAt);
            const isUrgent =
              elapsed >= 20 && !['READY', 'SERVED', 'COMPLETED', 'CANCELLED'].includes(ord.status);

            const headerColor =
              ord.status === 'NEW'
                ? 'bg-rose-600 text-white'
                : ord.status === 'ACCEPTED' || ord.status === 'CONFIRMED'
                ? 'bg-[#164B3B] text-[#F8F5EE]'
                : ord.status === 'PREPARING'
                ? 'bg-amber-500 text-[#202824]'
                : ord.status === 'READY'
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-700 text-white';

            return (
              <div
                key={ord.id}
                className={`flex flex-col justify-between overflow-hidden rounded-2xl border-2 bg-white dark:bg-[#18211D] shadow-sm ${
                  ord.status === 'NEW'
                    ? 'border-rose-400 ring-2 ring-rose-500/20'
                    : 'border-slate-200 dark:border-[#27352E]'
                }`}
              >
                <div>
                  {/* Ticket Header */}
                  <div className={`flex items-center justify-between px-4 py-3 ${headerColor}`}>
                    <div>
                      <span className="text-base font-extrabold tracking-wide">
                        {ord.orderType === 'DINE_IN'
                          ? `TABLE ${ord.table?.tableNumber || 'DINE-IN'}`
                          : ord.orderType}
                      </span>
                      <span className="block text-xs opacity-90 font-mono">
                        #{ord.orderNumber} ·{' '}
                        {new Date(ord.createdAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    <div className="text-right">
                      <span className="inline-flex items-center gap-1 rounded-full bg-black/20 px-2.5 py-0.5 text-xs font-bold">
                        <Clock className="h-3.5 w-3.5" />
                        {elapsed}m
                      </span>
                      <span className="mt-0.5 block text-[11px] font-extrabold uppercase">
                        {ord.status}
                      </span>
                    </div>
                  </div>

                  {isUrgent && (
                    <div className="flex items-center gap-1.5 bg-rose-50 px-4 py-1.5 text-xs font-bold text-rose-700 border-b border-rose-100">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      <span>Priority — Over 20 minutes elapsed</span>
                    </div>
                  )}

                  {ord.specialInstructions && (
                    <div className="bg-amber-50 dark:bg-amber-950/50 px-4 py-2.5 text-xs font-bold text-amber-950 dark:text-amber-200 border-b border-amber-200 dark:border-amber-800">
                      Customer Note: "{ord.specialInstructions}"
                    </div>
                  )}

                  {/* Ticket Dish List */}
                  <div className="divide-y divide-slate-100 dark:divide-[#27352E] p-4">
                    {(ord.items || []).map((item) => (
                      <div key={item.id} className="py-2.5 first:pt-0 last:pb-0">
                        <div className="flex items-start gap-2.5">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#164B3B] text-xs font-extrabold text-[#DFC180]">
                            {item.quantity}x
                          </span>
                          <div>
                            <p className="text-sm font-bold">{item.itemName}</p>
                            {item.variantName && (
                              <p className="text-xs font-semibold text-[#A6833E] dark:text-[#DFC180]">
                                Option: {item.variantName}
                              </p>
                            )}
                            {item.extras && item.extras.length > 0 && (
                              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                                + {item.extras.map((e) => e.extraName).join(', ')}
                              </p>
                            )}
                            {item.specialInstructions && (
                              <p className="mt-1 rounded-lg bg-rose-50 dark:bg-rose-950/40 px-2 py-1 text-xs font-bold text-rose-700 dark:text-rose-300">
                                Note: {item.specialInstructions}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Kitchen Workflow Actions: NEW -> ACCEPTED -> PREPARING -> READY -> SERVED */}
                {!['SERVED', 'COMPLETED', 'CANCELLED'].includes(ord.status) && (
                  <div className="border-t border-slate-200 dark:border-[#27352E] bg-[#F8F5EE] dark:bg-[#111714] p-3">
                    {ord.status === 'NEW' && (
                      <button
                        type="button"
                        onClick={() => handleStatusUpdate(ord.id, 'ACCEPTED')}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#164B3B] py-3 text-xs font-extrabold text-[#F8F5EE] shadow-sm hover:bg-[#0F352A] active:scale-[0.99]"
                      >
                        <CheckCircle2 className="h-4 w-4 text-[#C9A45C]" />
                        <span>Accept Order</span>
                      </button>
                    )}

                    {(ord.status === 'ACCEPTED' || ord.status === 'CONFIRMED') && (
                      <button
                        type="button"
                        onClick={() => handleStatusUpdate(ord.id, 'PREPARING')}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-3 text-xs font-extrabold text-[#202824] shadow-sm hover:bg-amber-600 active:scale-[0.99]"
                      >
                        <Flame className="h-4 w-4" />
                        <span>Start Preparing</span>
                      </button>
                    )}

                    {ord.status === 'PREPARING' && (
                      <button
                        type="button"
                        disabled={updatingOrderId === ord.id}
                        onClick={() => handleStatusUpdate(ord.id, 'READY')}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-xs font-extrabold text-white shadow-sm hover:bg-emerald-700 active:scale-[0.99] disabled:opacity-60"
                      >
                        <Bell className="h-4 w-4" />
                        <span>
                          {updatingOrderId === ord.id ? 'Updating...' : 'Mark Ready to Serve'}
                        </span>
                      </button>
                    )}

                    {ord.status === 'READY' && (
                      <button
                        type="button"
                        disabled={updatingOrderId === ord.id}
                        onClick={() => handleStatusUpdate(ord.id, 'SERVED')}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#164B3B] py-3 text-xs font-extrabold text-[#DFC180] shadow-sm hover:bg-[#0F352A] active:scale-[0.99] disabled:opacity-60"
                      >
                        <Utensils className="h-4 w-4" />
                        <span>Mark Served</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
        </>
      )}
    </div>
  );
}
