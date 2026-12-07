import React, { useState, useEffect } from 'react';
import {
  Search,
  Eye,
  Printer,
  XCircle,
  Calendar,
  RefreshCw,
  X,
  RotateCcw,
} from 'lucide-react';
import api from '../../services/api';
import { getSocket } from '../../services/socket';
import { useToast } from '../../context/ToastContext';
import ReceiptModal from '../../components/ReceiptModal';
import { formatPhnomPenhDateTime, formatPhnomPenhTime } from '../../utils/datetime';
import { getOrderOriginMeta } from '../../utils/orderOrigin';
import { RESTAURANT_CONFIG, formatUsdKhr } from '../../config/restaurantConfig';

const ALL_STATUSES = [
  'ALL',
  'NEW',
  'ACCEPTED',
  'PREPARING',
  'READY',
  'SERVED',
  'COMPLETED',
  'CANCELLED',
];

const ALLOWED_NEXT_STATUSES = {
  NEW: ['NEW', 'ACCEPTED', 'CONFIRMED', 'PREPARING', 'CANCELLED'],
  ACCEPTED: ['ACCEPTED', 'PREPARING', 'READY', 'CANCELLED'],
  CONFIRMED: ['CONFIRMED', 'PREPARING', 'READY', 'CANCELLED'],
  PREPARING: ['PREPARING', 'READY', 'CANCELLED'],
  READY: ['READY', 'SERVED', 'COMPLETED', 'CANCELLED'],
  SERVED: ['SERVED', 'COMPLETED'],
  COMPLETED: ['COMPLETED'],
  CANCELLED: ['CANCELLED'],
};

function getOrderTypeLabel(ord) {
  if (ord.orderType === 'DINE_IN') return `Table ${ord.table?.tableNumber || '-'}`;
  if (ord.orderType === 'DELIVERY') return 'Delivery';
  return 'Takeaway';
}

export default function OrderManagementPage() {
  const toast = useToast();
  const [orders, setOrders] = useState([]);
  const [tables, setTables] = useState([]);
  const [restaurant, setRestaurant] = useState(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [tableFilter, setTableFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [selectedOrder, setSelectedOrder] = useState(null);
  const [receiptOrder, setReceiptOrder] = useState(null);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [cancelMode, setCancelMode] = useState('CANCEL'); // CANCEL | VOID_REFUND
  const [cancelReason, setCancelReason] = useState('');
  const [submittingVoid, setSubmittingVoid] = useState(false);

  const fetchOrders = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (tableFilter !== 'ALL') params.set('tableId', tableFilter);
      if (search.trim()) params.set('search', search.trim());
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);

      const [ordRes, tblRes, setRes] = await Promise.all([
        api.get(`/orders?${params.toString()}`),
        api.get('/tables'),
        api.get('/settings'),
      ]);
      setOrders(ordRes.data.data || []);
      setTables(tblRes.data.data || []);
      setRestaurant(setRes.data.data);
    } catch (err) {
      toast.error('Failed to load orders');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOrders();
    const socket = getSocket();
    socket.on('order:new', fetchOrders);
    socket.on('order:updated', fetchOrders);
    socket.on('payment:updated', fetchOrders);
    return () => {
      socket.off('order:new', fetchOrders);
      socket.off('order:updated', fetchOrders);
      socket.off('payment:updated', fetchOrders);
    };
  }, [statusFilter, tableFilter, startDate, endDate]);

  const handleStatusChange = async (orderId, nextStatus) => {
    try {
      const res = await api.put(`/orders/${orderId}/status`, { status: nextStatus });
      if (selectedOrder?.id === orderId) {
        setSelectedOrder(res.data.data);
      }
      toast.success(`Order status updated to ${nextStatus}`);
      fetchOrders();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Status update failed');
    }
  };

  const getAllowedStatusOptions = (ord) => {
    const base = ALLOWED_NEXT_STATUSES[ord.status] || [ord.status];
    return ord.paymentStatus === 'PAID' ? base.filter((s) => s !== 'CANCELLED') : base;
  };

  const handleCancelOrder = async (e) => {
    e.preventDefault();
    if (!cancelTarget || cancelReason.trim().length < 3 || submittingVoid) return;
    setSubmittingVoid(true);
    try {
      if (cancelMode === 'VOID_REFUND') {
        const res = await api.post(`/orders/${cancelTarget.id}/void-refund`, {
          reason: cancelReason.trim(),
        });
        toast.success(res.data?.message || `Order ${cancelTarget.orderNumber} voided & refunded`);
      } else {
        await api.post(`/orders/${cancelTarget.id}/cancel`, { reason: cancelReason.trim() });
        toast.success(`Order ${cancelTarget.orderNumber} cancelled`);
      }
      setCancelTarget(null);
      setCancelReason('');
      fetchOrders();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update order');
    } finally {
      setSubmittingVoid(false);
    }
  };

  const totalSalesDisplayed = orders
    .filter((o) => o.status !== 'CANCELLED')
    .reduce((sum, o) => sum + Number(o.totalAmount), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-serif text-2xl font-bold text-[#164B3B] dark:text-[#F8F5EE]">
            Order Management
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Filter by date, table, or status — showing {orders.length} active/filtered order(s) totaling{' '}
            <strong className="text-[#164B3B] dark:text-[#DFC180]">
              ${totalSalesDisplayed.toFixed(2)}
            </strong>{' '}
            (UTC+7).
          </p>
        </div>

        <button
          type="button"
          onClick={fetchOrders}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#164B3B] px-4 py-2.5 text-xs font-extrabold text-[#F8F5EE] hover:bg-[#0F352A]"
        >
          <RefreshCw className="h-3.5 w-3.5 text-[#C9A45C]" />
          <span>Refresh</span>
        </button>
      </div>

      {/* Filters Card */}
      <div className="rounded-2xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] p-4 shadow-2xs space-y-3">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && fetchOrders()}
              placeholder="Search Order #, Customer, Phone..."
              className="w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] text-slate-900 dark:text-[#F8F5EE] py-2 pl-10 pr-4 text-xs focus:border-[#C9A45C] focus:outline-none"
            />
          </div>

          <select
            value={tableFilter}
            onChange={(e) => setTableFilter(e.target.value)}
            className="rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-[#F8F5EE] focus:border-[#C9A45C] focus:outline-none"
          >
            <option value="ALL">All Tables & Takeaway</option>
            {tables.map((t) => (
              <option key={t.id} value={t.id}>
                {t.tableNumber} — {t.name}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-2.5 py-1.5 text-xs text-slate-800 dark:text-[#F8F5EE]">
            <Calendar className="h-3.5 w-3.5 text-[#C9A45C] shrink-0" />
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="min-w-0 flex-1 bg-transparent text-xs focus:outline-none"
            />
            <span className="text-slate-400">-</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="min-w-0 flex-1 bg-transparent text-xs focus:outline-none"
            />
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          {ALL_STATUSES.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                statusFilter === st
                  ? 'bg-[#164B3B] text-[#F8F5EE]'
                  : 'bg-[#F8F5EE] dark:bg-[#111714] text-slate-700 dark:text-slate-200 hover:bg-[#C9A45C]/20'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Mobile Cards List */}
      <div className="space-y-3 md:hidden">
        {loading ? (
          <p className="py-10 text-center text-xs text-slate-400">Loading orders...</p>
        ) : orders.length === 0 ? (
          <p className="py-10 text-center text-xs text-slate-400">No matching orders found.</p>
        ) : (
          orders.map((ord) => {
            const originMeta = getOrderOriginMeta(ord);
            const isTerminal = ord.status === 'COMPLETED' || ord.status === 'CANCELLED';
            const canVoidRefund =
              (ord.status === 'COMPLETED' || ord.paymentStatus === 'PAID') &&
              ord.status !== 'CANCELLED';
            const canDirectCancel =
              ord.status !== 'CANCELLED' &&
              ord.status !== 'COMPLETED' &&
              ord.paymentStatus !== 'PAID';

            return (
              <div
                key={ord.id}
                className="rounded-2xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] p-4 space-y-3 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-sm text-slate-900 dark:text-[#F8F5EE]">
                        {ord.orderNumber}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${originMeta.className}`}
                      >
                        {originMeta.label}
                      </span>
                    </div>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {getOrderTypeLabel(ord)} · {ord.customerName || 'Guest'}
                    </span>
                  </div>
                  <span className="text-sm font-extrabold text-[#164B3B] dark:text-[#DFC180]">
                    {formatUsdKhr(ord.totalAmount, ord.exchangeRateKhr || RESTAURANT_CONFIG.KHR_PER_USD)}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-[#27352E]">
                  <select
                    value={ord.status}
                    disabled={isTerminal}
                    onChange={(e) => handleStatusChange(ord.id, e.target.value)}
                    className="rounded-lg border border-slate-200 dark:border-[#27352E] bg-slate-50 dark:bg-[#111714] px-2.5 py-1.5 text-xs font-bold text-slate-800 dark:text-[#F8F5EE] disabled:opacity-60"
                  >
                    {getAllowedStatusOptions(ord).map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedOrder(ord)}
                      className="rounded-lg border border-slate-200 dark:border-[#27352E] p-2 text-slate-700 dark:text-slate-200"
                    >
                      <Eye className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setReceiptOrder(ord)}
                      className="rounded-lg border border-slate-200 dark:border-[#27352E] p-2 text-slate-700 dark:text-slate-200"
                    >
                      <Printer className="h-4 w-4" />
                    </button>
                    {canVoidRefund && (
                      <button
                        type="button"
                        onClick={() => {
                          setCancelTarget(ord);
                          setCancelMode('VOID_REFUND');
                          setCancelReason('');
                        }}
                        title="Void / Refund Order"
                        className="rounded-lg border border-amber-300 dark:border-amber-700 p-2 text-amber-700 dark:text-amber-300"
                      >
                        <RotateCcw className="h-4 w-4" />
                      </button>
                    )}
                    {canDirectCancel && (
                      <button
                        type="button"
                        onClick={() => {
                          setCancelTarget(ord);
                          setCancelMode('CANCEL');
                          setCancelReason('');
                        }}
                        title="Cancel Order"
                        className="rounded-lg border border-rose-200 dark:border-rose-800 p-2 text-rose-600 dark:text-rose-400"
                      >
                        <XCircle className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Orders Table */}
      <div className="hidden md:block overflow-hidden rounded-2xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8F5EE] dark:bg-[#111714] border-b border-slate-200 dark:border-[#27352E] text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-3.5 px-4">Order # / Ref</th>
                <th className="py-3.5 px-4">Origin / Table</th>
                <th className="py-3.5 px-4">Customer</th>
                <th className="py-3.5 px-4">Items</th>
                <th className="py-3.5 px-4">Total</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4">Payment</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#27352E]">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    Loading orders...
                  </td>
                </tr>
              ) : orders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    No orders match your current filters.
                  </td>
                </tr>
              ) : (
                orders.map((ord) => {
                  const originMeta = getOrderOriginMeta(ord);
                  const isTerminal = ord.status === 'COMPLETED' || ord.status === 'CANCELLED';
                  const canVoidRefund =
                    (ord.status === 'COMPLETED' || ord.paymentStatus === 'PAID') &&
                    ord.status !== 'CANCELLED';
                  const canDirectCancel =
                    ord.status !== 'CANCELLED' &&
                    ord.status !== 'COMPLETED' &&
                    ord.paymentStatus !== 'PAID';

                  return (
                    <tr key={ord.id} className="hover:bg-[#F8F5EE]/50 dark:hover:bg-white/5">
                      <td className="py-3.5 px-4">
                        <span className="font-bold text-slate-900 dark:text-[#F8F5EE] block">
                          {ord.orderNumber}
                        </span>
                        <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                          {ord.trackingToken}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-col items-start gap-1">
                          <span className="font-bold text-[#164B3B] dark:text-[#DFC180]">
                            {getOrderTypeLabel(ord)}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${originMeta.className}`}
                          >
                            {originMeta.label}
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="font-medium text-slate-900 dark:text-[#F8F5EE] block">
                          {ord.customerName || 'Guest'}
                        </span>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400">
                          {formatPhnomPenhDateTime(ord.createdAt)} (UTC+7)
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-slate-700 dark:text-slate-200">
                        {(ord.items || []).reduce((s, i) => s + i.quantity, 0)} items
                      </td>
                      <td className="py-3.5 px-4 font-bold text-slate-900 dark:text-[#DFC180]">
                        {formatUsdKhr(ord.totalAmount, ord.exchangeRateKhr || RESTAURANT_CONFIG.KHR_PER_USD)}
                      </td>
                      <td className="py-3.5 px-4">
                        <select
                          value={ord.status}
                          disabled={isTerminal}
                          onChange={(e) => handleStatusChange(ord.id, e.target.value)}
                          title={
                            isTerminal
                              ? 'Completed or cancelled orders cannot change status via dropdown. Use Void / Refund if needed.'
                              : 'Update order status'
                          }
                          className="rounded-lg border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-2.5 py-1 text-xs font-bold text-slate-800 dark:text-[#F8F5EE] disabled:cursor-not-allowed disabled:opacity-65"
                        >
                          {getAllowedStatusOptions(ord).map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            ord.paymentStatus === 'PAID'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : ord.paymentStatus === 'REFUNDED'
                              ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                              : ord.paymentStatus === 'PENDING' || ord.paymentStatus === 'PARTIAL'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                              : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {ord.paymentStatus}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedOrder(ord)}
                            title="View Details"
                            className="rounded-lg border border-slate-200 dark:border-[#27352E] p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setReceiptOrder(ord)}
                            title="Print Receipt"
                            className="rounded-lg border border-slate-200 dark:border-[#27352E] p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10"
                          >
                            <Printer className="h-3.5 w-3.5" />
                          </button>
                          {canVoidRefund && (
                            <button
                              type="button"
                              onClick={() => {
                                setCancelTarget(ord);
                                setCancelMode('VOID_REFUND');
                                setCancelReason('');
                              }}
                              title="Void / Refund Completed or Paid Order"
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 dark:border-amber-700 px-2 py-1 text-[11px] font-bold text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                            >
                              <RotateCcw className="h-3 w-3" />
                              <span>Void/Refund</span>
                            </button>
                          )}
                          {canDirectCancel && (
                            <button
                              type="button"
                              onClick={() => {
                                setCancelTarget(ord);
                                setCancelMode('CANCEL');
                                setCancelReason('');
                              }}
                              title="Cancel Order"
                              className="rounded-lg border border-rose-200 dark:border-rose-800 p-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            >
                              <XCircle className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Order Details Modal */}
      {selectedOrder && (
        <div
          className="fixed inset-0 z-50 !mt-0 flex items-end sm:items-center justify-center bg-[#202824]/65 p-0 sm:p-4 backdrop-blur-sm animate-backdrop-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedOrder(null);
          }}
        >
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#18211D] p-6 shadow-2xl border-t-4 border-[#C9A45C] space-y-4 animate-sheet-up">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-[#27352E] pb-3">
              <div>
                <h2 className="font-serif text-lg font-bold text-[#164B3B] dark:text-[#DFC180]">
                  {selectedOrder.orderNumber}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {getOrderTypeLabel(selectedOrder)} · {getOrderOriginMeta(selectedOrder).label} · Ref:{' '}
                  {selectedOrder.trackingToken}
                </p>
              </div>
              <button type="button" onClick={() => setSelectedOrder(null)} className="text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>

            {selectedOrder.orderType === 'DELIVERY' && (selectedOrder.deliveryAddress || selectedOrder.deliveryLat != null) && (
              <div className="rounded-xl bg-[#F8F5EE] dark:bg-[#111714] border border-[#C9A45C]/35 p-3 text-xs space-y-1">
                <p className="font-bold text-[#164B3B] dark:text-[#DFC180]">
                  Delivery Location: {selectedOrder.deliveryAddress || 'Address pinned'}
                </p>
                {selectedOrder.deliveryNote && (
                  <p className="text-slate-600 dark:text-slate-300">Note: {selectedOrder.deliveryNote}</p>
                )}
                {selectedOrder.deliveryLat != null && selectedOrder.deliveryLng != null && (
                  <a
                    href={`https://www.google.com/maps?q=${selectedOrder.deliveryLat},${selectedOrder.deliveryLng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-extrabold text-[#164B3B] dark:text-[#DFC180] underline"
                  >
                    Open in Google Maps ({Number(selectedOrder.deliveryLat).toFixed(5)},{' '}
                    {Number(selectedOrder.deliveryLng).toFixed(5)})
                  </a>
                )}
              </div>
            )}

            {selectedOrder.specialInstructions && (
              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-3 text-xs text-amber-900 dark:text-amber-200">
                <strong>Customer Instructions:</strong> {selectedOrder.specialInstructions}
              </div>
            )}

            <div className="divide-y divide-slate-100 dark:divide-[#27352E] rounded-xl border border-slate-200 dark:border-[#27352E]">
              {(selectedOrder.items || []).map((item) => (
                <div key={item.id} className="flex justify-between p-3 text-xs">
                  <div>
                    <p className="font-bold text-slate-900 dark:text-[#F8F5EE]">
                      {item.quantity}x {item.itemName}
                    </p>
                    {item.variantName && (
                      <p className="text-slate-500 dark:text-slate-400">Option: {item.variantName}</p>
                    )}
                    {item.extras?.length > 0 && (
                      <p className="text-slate-500 dark:text-slate-400">
                        Extras: {item.extras.map((e) => e.extraName).join(', ')}
                      </p>
                    )}
                    {item.specialInstructions && (
                      <p className="italic text-[#A6833E] dark:text-[#DFC180]">
                        Note: {item.specialInstructions}
                      </p>
                    )}
                  </div>
                  <span className="font-bold">${Number(item.totalPrice).toFixed(2)}</span>
                </div>
              ))}
            </div>

            {selectedOrder.statusHistory?.length > 0 && (
              <div className="space-y-1.5">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Order Status Timeline (UTC+7)
                </h4>
                <div className="space-y-1 rounded-xl bg-[#F8F5EE] dark:bg-[#111714] p-3 text-xs">
                  {selectedOrder.statusHistory.map((h) => (
                    <div key={h.id} className="flex items-center justify-between text-[11px] gap-2">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {h.toStatus}
                        {h.note ? ` · ${h.note}` : ''}
                      </span>
                      <span className="text-slate-500 dark:text-slate-400 shrink-0">
                        {formatPhnomPenhTime(h.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selectedOrder.cancelReason && (
              <div className="rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 p-3 text-xs text-rose-700 dark:text-rose-300">
                <strong>Void / Cancellation Reason:</strong> {selectedOrder.cancelReason}
              </div>
            )}

            <div className="space-y-1 border-t border-slate-100 dark:border-[#27352E] pt-3 text-xs">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>${Number(selectedOrder.subtotal).toFixed(2)}</span>
              </div>
              {Number(selectedOrder.discountAmount || 0) > 0 && (
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400 font-semibold">
                  <span>Discount</span>
                  <span>-${Number(selectedOrder.discountAmount).toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between text-sm font-extrabold text-[#164B3B] dark:text-[#DFC180] pt-1">
                <span>Total Amount</span>
                <span>
                  {formatUsdKhr(
                    selectedOrder.totalAmount,
                    selectedOrder.exchangeRateKhr || RESTAURANT_CONFIG.KHR_PER_USD
                  )}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Cancel or Void/Refund Order Modal */}
      {cancelTarget && (
        <div
          className="fixed inset-0 z-50 !mt-0 flex items-end sm:items-center justify-center bg-[#202824]/65 p-0 sm:p-4 backdrop-blur-sm animate-backdrop-in"
          onClick={(e) => {
            if (e.target === e.currentTarget && !submittingVoid) setCancelTarget(null);
          }}
        >
          <div className="max-h-[80vh] w-full max-w-md overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#18211D] p-6 shadow-2xl border-t-4 border-rose-500 animate-sheet-up">
            <h3 className="font-serif text-lg font-bold text-slate-900 dark:text-[#F8F5EE]">
              {cancelMode === 'VOID_REFUND'
                ? `Void & Refund ${cancelTarget.orderNumber}`
                : `Cancel ${cancelTarget.orderNumber}`}
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {cancelMode === 'VOID_REFUND'
                ? 'This completed/paid order will be logged as voided in the audit trail and any paid transactions will be refunded.'
                : 'Provide a clear reason for cancelling this active order.'}
            </p>
            <form onSubmit={handleCancelOrder} className="mt-4 space-y-4">
              <textarea
                required
                minLength={3}
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder={
                  cancelMode === 'VOID_REFUND'
                    ? 'Required audit reason (e.g. Duplicate charge / kitchen issue)...'
                    : 'Customer changed order / item unavailable...'
                }
                className="w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] text-slate-900 dark:text-[#F8F5EE] p-3 text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={submittingVoid}
                  onClick={() => setCancelTarget(null)}
                  className="rounded-xl border border-slate-200 dark:border-[#27352E] px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={submittingVoid}
                  className={`rounded-xl px-4 py-2 text-xs font-bold text-white disabled:opacity-50 ${
                    cancelMode === 'VOID_REFUND'
                      ? 'bg-amber-600 hover:bg-amber-700'
                      : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  {submittingVoid
                    ? 'Processing...'
                    : cancelMode === 'VOID_REFUND'
                    ? 'Confirm Void / Refund'
                    : 'Confirm Cancel'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {receiptOrder && (
        <ReceiptModal
          order={receiptOrder}
          restaurant={restaurant}
          onClose={() => setReceiptOrder(null)}
        />
      )}
    </div>
  );
}
