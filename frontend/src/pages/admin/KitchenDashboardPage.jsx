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
  CheckCheck,
} from 'lucide-react';
import api from '../../services/api';
import { getSocket } from '../../services/socket';
import { useToast } from '../../context/ToastContext';

function playKitchenChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [880, 1174.66, 1318.51]; // A5 -> D6 -> E6 crisp kitchen bell
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.14);
      gain.gain.setValueAtTime(0.001, ctx.currentTime + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.28, ctx.currentTime + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.14 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.14);
      osc.stop(ctx.currentTime + idx * 0.14 + 0.38);
    });
  } catch {
    // Ignore autoplay restriction errors before user gesture
  }
}

export default function KitchenDashboardPage() {
  const toast = useToast();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState('ACTIVE');
  const [liveAlert, setLiveAlert] = useState('');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const soundEnabledRef = useRef(true);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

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

  useEffect(() => {
    fetchKitchenOrders();
    const socket = getSocket();
    socket.emit('join:kitchen');

    const onNewOrder = (newOrder) => {
      const locationLabel = newOrder.table
        ? `Table ${newOrder.table.tableNumber}`
        : 'Takeaway';
      setLiveAlert(`NEW ORDER RECEIVED: #${newOrder.orderNumber} (${locationLabel})`);
      toast.info(`New kitchen order #${newOrder.orderNumber} — ${locationLabel}`, 6000);
      if (soundEnabledRef.current) {
        playKitchenChime();
      }
      fetchKitchenOrders();
      setTimeout(() => setLiveAlert(''), 10000);
    };

    const onUpdatedOrder = () => {
      fetchKitchenOrders();
    };

    socket.on('order:new', onNewOrder);
    socket.on('order:updated', onUpdatedOrder);

    return () => {
      socket.off('order:new', onNewOrder);
      socket.off('order:updated', onUpdatedOrder);
    };
  }, [fetchKitchenOrders]);

  const handleStatusUpdate = async (orderId, nextStatus) => {
    try {
      await api.put(`/orders/${orderId}/status`, { status: nextStatus });
      toast.success(`Order moved to ${nextStatus}`);
      fetchKitchenOrders();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update order status');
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
      return ['COMPLETED', 'SERVED', 'CANCELLED'].includes(o.status);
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
      <div className="flex flex-col gap-4 rounded-2xl bg-slate-950 p-5 text-white shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-violet-600 text-white shadow-md">
              <ChefHat className="h-6 w-6" />
            </div>
            <div>
              <h1 className="font-serif text-xl font-bold">
                SRE KHMER Kitchen Dashboard
              </h1>
              <p className="text-xs text-slate-400">
                Live order board · {activeCount} active ticket(s) · {newCount} awaiting acceptance
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const next = !soundEnabled;
                setSoundEnabled(next);
                if (next) playKitchenChime();
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
                soundEnabled
                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              <span>{soundEnabled ? 'Sound Alert ON' : 'Muted'}</span>
            </button>

            <button
              type="button"
              onClick={() => playKitchenChime()}
              className="rounded-xl bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
            >
              Test Chime
            </button>

            <button
              type="button"
              onClick={fetchKitchenOrders}
              className="rounded-xl bg-slate-800 p-2 text-slate-300 hover:bg-slate-700"
              title="Refresh Tickets"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Workflow Filter Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar border-t border-slate-800 pt-3">
          {[
            { key: 'ACTIVE', label: `Active Queue (${activeCount})` },
            { key: 'NEW', label: `New (${newCount})` },
            { key: 'ACCEPTED', label: 'Accepted' },
            { key: 'PREPARING', label: 'Preparing' },
            { key: 'READY', label: 'Ready' },
            { key: 'PREVIOUS', label: 'Previous Orders' },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilterStatus(tab.key)}
              className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                filterStatus === tab.key
                  ? 'bg-violet-600 text-white'
                  : 'bg-slate-800/90 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Prominent New Order Alert Banner */}
      {liveAlert && (
        <div className="flex items-center gap-3 rounded-2xl bg-violet-600 px-5 py-4 text-sm font-bold text-white shadow-lg shadow-violet-600/30">
          <Bell className="h-5 w-5 animate-bounce shrink-0" />
          <span>{liveAlert}</span>
        </div>
      )}

      {/* KDS Ticket Cards Grid */}
      {loading && orders.length === 0 ? (
        <div className="py-16 text-center text-xs text-slate-500">Loading kitchen tickets...</div>
      ) : displayedOrders.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-14 text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-500" />
          <h3 className="mt-3 font-serif text-lg font-bold text-slate-900">
            No Orders in This View
          </h3>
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
                ? 'bg-violet-600 text-white'
                : ord.status === 'PREPARING'
                ? 'bg-amber-500 text-slate-950'
                : ord.status === 'READY'
                ? 'bg-emerald-600 text-white'
                : 'bg-slate-800 text-white';

            return (
              <div
                key={ord.id}
                className={`flex flex-col justify-between overflow-hidden rounded-2xl border-2 bg-white shadow-sm ${
                  ord.status === 'NEW' ? 'border-rose-400 ring-2 ring-rose-500/20' : 'border-slate-200'
                }`}
              >
                <div>
                  {/* Ticket Header */}
                  <div className={`flex items-center justify-between px-4 py-3 ${headerColor}`}>
                    <div>
                      <span className="text-base font-extrabold tracking-wide">
                        {ord.orderType === 'DINE_IN'
                          ? `TABLE ${ord.table?.tableNumber || 'DINE-IN'}`
                          : 'TAKEAWAY'}
                      </span>
                      <span className="block text-xs opacity-90 font-mono">
                        #{ord.orderNumber} · {new Date(ord.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>

                    <div className="text-right">
                      <span className="inline-flex items-center gap-1 rounded-full bg-black/20 px-2.5 py-0.5 text-xs font-bold">
                        <Clock className="h-3.5 w-3.5" />
                        {elapsed}m ago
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
                    <div className="bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-950 border-b border-amber-200">
                      Customer Note: "{ord.specialInstructions}"
                    </div>
                  )}

                  {/* Ticket Dish List */}
                  <div className="divide-y divide-slate-100 p-4">
                    {(ord.items || []).map((item) => (
                      <div key={item.id} className="py-2.5 first:pt-0 last:pb-0">
                        <div className="flex items-start gap-2.5">
                          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-xs font-extrabold text-white">
                            {item.quantity}x
                          </span>
                          <div>
                            <p className="text-sm font-bold text-slate-900">{item.itemName}</p>
                            {item.variantName && (
                              <p className="text-xs font-semibold text-violet-700">
                                Option: {item.variantName}
                              </p>
                            )}
                            {item.extras && item.extras.length > 0 && (
                              <p className="text-xs font-medium text-emerald-700">
                                + {item.extras.map((e) => e.extraName).join(', ')}
                              </p>
                            )}
                            {item.specialInstructions && (
                              <p className="mt-1 rounded-lg bg-rose-50 px-2 py-1 text-xs font-bold text-rose-700">
                                Note: {item.specialInstructions}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Kitchen Workflow Actions: NEW -> ACCEPTED -> PREPARING -> READY -> COMPLETED */}
                {!['COMPLETED', 'CANCELLED'].includes(ord.status) && (
                  <div className="border-t border-slate-200 bg-slate-50 p-3">
                    {ord.status === 'NEW' && (
                      <button
                        type="button"
                        onClick={() => handleStatusUpdate(ord.id, 'ACCEPTED')}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 py-3 text-xs font-extrabold text-white shadow-sm hover:bg-violet-700 active:scale-[0.99]"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        <span>Accept Order</span>
                      </button>
                    )}

                    {(ord.status === 'ACCEPTED' || ord.status === 'CONFIRMED') && (
                      <button
                        type="button"
                        onClick={() => handleStatusUpdate(ord.id, 'PREPARING')}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-3 text-xs font-extrabold text-slate-950 shadow-sm hover:bg-amber-600 active:scale-[0.99]"
                      >
                        <Flame className="h-4 w-4" />
                        <span>Start Preparing</span>
                      </button>
                    )}

                    {ord.status === 'PREPARING' && (
                      <button
                        type="button"
                        onClick={() => handleStatusUpdate(ord.id, 'READY')}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 py-3 text-xs font-extrabold text-white shadow-sm hover:bg-emerald-700 active:scale-[0.99]"
                      >
                        <Bell className="h-4 w-4" />
                        <span>Mark Ready to Serve</span>
                      </button>
                    )}

                    {(ord.status === 'READY' || ord.status === 'SERVED') && (
                      <button
                        type="button"
                        onClick={() => handleStatusUpdate(ord.id, 'COMPLETED')}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-3 text-xs font-extrabold text-white shadow-sm hover:bg-slate-800 active:scale-[0.99]"
                      >
                        <CheckCheck className="h-4 w-4" />
                        <span>Mark Completed</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
