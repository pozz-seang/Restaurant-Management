import React, { useState, useEffect, useCallback } from 'react';
import {
  CreditCard,
  Printer,
  Percent,
  CheckCircle2,
  RefreshCw,
  CalendarCheck,
  Grid,
  Receipt,
  X,
  UserCheck,
} from 'lucide-react';
import api from '../../services/api';
import { getSocket } from '../../services/socket';
import { useToast } from '../../context/ToastContext';
import ReceiptModal from '../../components/ReceiptModal';

export default function CashierDashboardPage() {
  const toast = useToast();
  const [orders, setOrders] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [tables, setTables] = useState([]);
  const [payments, setPayments] = useState([]);
  const [restaurant, setRestaurant] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('BILLING'); // BILLING | TABLES | RESERVATIONS | HISTORY

  const [billingOrder, setBillingOrder] = useState(null);
  const [discountPercent, setDiscountPercent] = useState('');
  const [discountReason, setDiscountReason] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [completeOnPay, setCompleteOnPay] = useState(true);
  const [processing, setProcessing] = useState(false);

  const [receiptOrder, setReceiptOrder] = useState(null);

  const fetchCashierData = useCallback(async () => {
    setLoading(true);
    try {
      const [ordRes, resvRes, tblRes, payRes, setRes] = await Promise.all([
        api.get('/orders'),
        api.get('/reservations'),
        api.get('/tables'),
        api.get('/payments'),
        api.get('/settings'),
      ]);
      setOrders(ordRes.data.data || []);
      setReservations(resvRes.data.data || []);
      setTables(tblRes.data.data || []);
      setPayments(payRes.data.data || []);
      setRestaurant(setRes.data.data);
    } catch {
      toast.error('Failed to load cashier workspace');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCashierData();
    const socket = getSocket();
    socket.emit('join:cashier');
    socket.on('order:new', fetchCashierData);
    socket.on('order:updated', fetchCashierData);
    socket.on('payment:updated', fetchCashierData);
    socket.on('reservation:new', fetchCashierData);
    socket.on('reservation:updated', fetchCashierData);
    socket.on('table:updated', fetchCashierData);
    return () => {
      socket.off('order:new', fetchCashierData);
      socket.off('order:updated', fetchCashierData);
      socket.off('payment:updated', fetchCashierData);
      socket.off('reservation:new', fetchCashierData);
      socket.off('reservation:updated', fetchCashierData);
      socket.off('table:updated', fetchCashierData);
    };
  }, [fetchCashierData]);

  const getBillBase = (order) =>
    Number(order?.subtotal || 0) +
    Number(order?.taxAmount || 0) +
    Number(order?.serviceChargeAmount || 0);

  const openBillModal = (order) => {
    setBillingOrder(order);
    const base = getBillBase(order);
    const existingDiscount = Number(order.discountAmount || 0);
    const pct = base > 0 && existingDiscount > 0 ? Math.round((existingDiscount / base) * 100) : 0;
    setDiscountPercent(pct > 0 ? String(pct) : '');
    setDiscountReason(existingDiscount > 0 && order.discountReason ? order.discountReason : '');
    setPaymentMethod('CASH');
    setPaymentNotes('');
    setCompleteOnPay(true);
  };

  const closeBillModal = () => {
    setBillingOrder(null);
    setDiscountPercent('');
    setDiscountReason('');
    setPaymentMethod('CASH');
    setPaymentNotes('');
    setCompleteOnPay(true);
  };

  const handleApplyDiscount = async () => {
    if (!billingOrder) return;
    const pct = Math.min(100, Math.max(0, Number(discountPercent) || 0));
    const computedDiscount = Number(((getBillBase(billingOrder) * pct) / 100).toFixed(2));
    setProcessing(true);
    try {
      const res = await api.put(`/orders/${billingOrder.id}/discount`, {
        discountAmount: computedDiscount,
        discountReason: discountReason.trim() || (pct > 0 ? `${pct}% discount` : 'Cashier discount'),
      });
      setBillingOrder(res.data.data);
      toast.success(pct > 0 ? `${pct}% discount applied to bill` : 'Discount cleared');
      fetchCashierData();
    } catch (err) {
      const serverMsg = err.response?.data?.message;
      const fallbackDetail = err.response?.status
        ? `HTTP ${err.response.status}`
        : err.message || 'Network error';
      toast.error(serverMsg || `Could not apply discount (${fallbackDetail})`);
    } finally {
      setProcessing(false);
    }
  };

  const handleClearDiscount = async () => {
    setDiscountPercent('');
    setDiscountReason('');
    if (!billingOrder || Number(billingOrder.discountAmount || 0) === 0) return;
    setProcessing(true);
    try {
      const res = await api.put(`/orders/${billingOrder.id}/discount`, {
        discountAmount: 0,
        discountReason: null,
      });
      setBillingOrder(res.data.data);
      toast.success('Discount cleared');
      fetchCashierData();
    } catch (err) {
      const serverMsg = err.response?.data?.message;
      const fallbackDetail = err.response?.status
        ? `HTTP ${err.response.status}`
        : err.message || 'Network error';
      toast.error(serverMsg || `Could not clear discount (${fallbackDetail})`);
    } finally {
      setProcessing(false);
    }
  };

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    if (!billingOrder) return;
    setProcessing(true);
    try {
      await api.post('/payments', {
        orderId: billingOrder.id,
        paymentMethod,
        confirmImmediately: ['CASH', 'COUNTER', 'MANUAL', 'CARD', 'KHQR'].includes(paymentMethod),
        completeOrder: completeOnPay,
        notes: paymentNotes.trim() || null,
      });
      toast.success(`Payment recorded for ${billingOrder.orderNumber}`);
      const refreshed = await api.get(`/orders/${billingOrder.id}`);
      setBillingOrder(null);
      setReceiptOrder(refreshed.data.data);
      fetchCashierData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Payment recording failed');
    } finally {
      setProcessing(false);
    }
  };

  const handleConfirmReservationArrival = async (resId, status) => {
    try {
      await api.put(`/reservations/${resId}/status`, { status });
      toast.success(`Reservation marked ${status}`);
      fetchCashierData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Update failed');
    }
  };

  const openOrders = orders.filter(
    (o) => o.status !== 'CANCELLED' && (o.paymentStatus !== 'PAID' || o.status !== 'COMPLETED')
  );
  const todayReservations = reservations.filter((r) => {
    const today = new Date().toISOString().slice(0, 10);
    return new Date(r.reservationTime).toISOString().slice(0, 10) === today;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-[#164B3B] dark:text-[#F8F5EE]">
            Cashier & Billing Desk
          </h1>
          <p className="text-xs text-slate-500">
            Manage open bills, apply authorized discounts, record payments, issue receipts, and check in guests.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchCashierData}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#164B3B] px-4 py-2.5 text-xs font-extrabold text-[#F8F5EE] hover:bg-[#0F352A]"
        >
          <RefreshCw className={`h-3.5 w-3.5 text-[#C9A45C] ${loading ? 'animate-spin' : ''}`} />
          <span>Sync POS</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        {[
          { id: 'BILLING', label: `Open Bills (${openOrders.length})`, icon: Receipt },
          { id: 'TABLES', label: `Tables (${tables.length})`, icon: Grid },
          {
            id: 'RESERVATIONS',
            label: `Today Reservations (${todayReservations.length})`,
            icon: CalendarCheck,
          },
          { id: 'HISTORY', label: `Payment History (${payments.length})`, icon: CreditCard },
        ].map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-extrabold transition ${
                activeTab === tab.id
                  ? 'bg-[#164B3B] text-[#F8F5EE]'
                  : 'bg-white dark:bg-[#18211D] border border-slate-200 dark:border-[#27352E]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 text-[#C9A45C]" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Open Bills Grid */}
      {activeTab === 'BILLING' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {openOrders.length === 0 ? (
            <div className="col-span-full rounded-2xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] p-12 text-center text-xs text-slate-400">
              All orders are settled and paid!
            </div>
          ) : (
            openOrders.map((ord) => (
              <div
                key={ord.id}
                className="flex flex-col justify-between rounded-2xl border border-[#C9A45C]/30 bg-white dark:bg-[#18211D] p-5 shadow-2xs space-y-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-sm font-extrabold text-[#164B3B] dark:text-[#DFC180]">
                        {ord.orderNumber}
                      </span>
                      <p className="text-xs font-bold text-slate-500">
                        {ord.orderType === 'DINE_IN'
                          ? `Table ${ord.table?.tableNumber || '-'}`
                          : ord.orderType}{' '}
                        · {ord.customerName || 'Guest'}
                      </p>
                    </div>
                    <div className="text-right">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                          ord.paymentStatus === 'PAID'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {ord.paymentStatus}
                      </span>
                      <p className="mt-1 text-[10px] font-bold text-slate-400">{ord.status}</p>
                    </div>
                  </div>

                  <div className="mt-3 space-y-1 border-t border-slate-100 dark:border-[#27352E] pt-3 text-xs">
                    {(ord.items || []).slice(0, 4).map((i) => (
                      <div key={i.id} className="flex justify-between">
                        <span className="truncate pr-2">
                          {i.quantity}x {i.itemName}
                        </span>
                        <span className="font-bold">${Number(i.totalPrice).toFixed(2)}</span>
                      </div>
                    ))}
                    {ord.items?.length > 4 && (
                      <p className="text-[11px] text-slate-400">
                        +{ord.items.length - 4} more item(s)
                      </p>
                    )}
                  </div>
                </div>

                <div className="space-y-2 border-t border-slate-100 dark:border-[#27352E] pt-3">
                  <div className="flex items-center justify-between text-sm font-extrabold">
                    <span>Total Due</span>
                    <span className="text-[#164B3B] dark:text-[#DFC180]">
                      ${Number(ord.totalAmount).toFixed(2)}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    {ord.paymentStatus !== 'PAID' && (
                      <button
                        type="button"
                        onClick={() => openBillModal(ord)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#164B3B] py-2.5 text-xs font-extrabold text-[#F8F5EE] hover:bg-[#0F352A]"
                      >
                        <CreditCard className="h-3.5 w-3.5 text-[#C9A45C]" />
                        <span>Bill & Pay</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setReceiptOrder(ord)}
                      className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 dark:border-[#27352E] px-3 py-2.5 text-xs font-bold"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      <span>Receipt</span>
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Tables Status Overview */}
      {activeTab === 'TABLES' && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {tables.map((t) => (
            <div
              key={t.id}
              className="rounded-2xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] p-4 space-y-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-base font-extrabold">{t.tableNumber}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                    t.status === 'AVAILABLE'
                      ? 'bg-emerald-100 text-emerald-800'
                      : t.status === 'OCCUPIED'
                      ? 'bg-rose-100 text-rose-800'
                      : t.status === 'RESERVED'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {t.status}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {t.name} · {t.capacity} seats
              </p>
              {t.activeOrder && (
                <button
                  type="button"
                  onClick={() => openBillModal(t.activeOrder)}
                  className="w-full rounded-lg bg-[#F8F5EE] dark:bg-[#111714] px-2.5 py-1.5 text-left text-[11px] font-bold text-[#164B3B] dark:text-[#DFC180]"
                >
                  Order {t.activeOrder.orderNumber} · ${Number(t.activeOrder.totalAmount).toFixed(2)}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Today's Reservations */}
      {activeTab === 'RESERVATIONS' && (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {todayReservations.length === 0 ? (
            <div className="col-span-full rounded-2xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] p-12 text-center text-xs text-slate-400">
              No reservations scheduled for today.
            </div>
          ) : (
            todayReservations.map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] p-4 text-xs"
              >
                <div>
                  <p className="font-mono font-extrabold text-[#164B3B] dark:text-[#DFC180]">
                    {r.reservationNumber} · {r.status}
                  </p>
                  <p className="font-extrabold text-sm">{r.customerName}</p>
                  <p className="text-slate-500">
                    Table {r.table?.tableNumber} · {r.guestCount} guests ·{' '}
                    {new Date(r.reservationTime).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                </div>
                {r.status === 'CONFIRMED' && (
                  <button
                    type="button"
                    onClick={() => handleConfirmReservationArrival(r.id, 'ARRIVED')}
                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700"
                  >
                    <UserCheck className="h-3.5 w-3.5" /> Arrived
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Payment History */}
      {activeTab === 'HISTORY' && (
        <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D]">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8F5EE] dark:bg-[#111714] border-b border-slate-200 dark:border-[#27352E] text-[11px] font-extrabold uppercase text-slate-500">
                <tr>
                  <th className="py-3 px-4">Ref</th>
                  <th className="py-3 px-4">Order #</th>
                  <th className="py-3 px-4">Method</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#27352E]">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="py-3 px-4 font-mono font-bold">{p.transactionRef}</td>
                    <td className="py-3 px-4 font-bold">{p.order?.orderNumber || '-'}</td>
                    <td className="py-3 px-4">{p.paymentMethod}</td>
                    <td className="py-3 px-4 font-extrabold">${Number(p.amount).toFixed(2)}</td>
                    <td className="py-3 px-4">
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                        {p.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-500">
                      {new Date(p.paidAt || p.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Billing & Payment Modal */}
      {billingOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#202824]/65 p-4 backdrop-blur-xs animate-backdrop-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeBillModal();
          }}
        >
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#18211D] p-6 shadow-2xl border-t-4 border-[#C9A45C] space-y-5 animate-modal-in max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-[#27352E] pb-3">
              <div>
                <h2 className="text-lg font-extrabold text-[#164B3B] dark:text-[#DFC180]">
                  Settle Bill — {billingOrder.orderNumber}
                </h2>
                <p className="text-xs text-slate-500">
                  {billingOrder.table ? `Table ${billingOrder.table.tableNumber}` : billingOrder.orderType}{' '}
                  · {billingOrder.customerName}
                </p>
              </div>
              <button type="button" onClick={closeBillModal} className="text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Discount Box */}
            <div className="rounded-2xl bg-[#F8F5EE] dark:bg-[#111714] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#164B3B] dark:text-[#DFC180]">
                  <Percent className="h-3.5 w-3.5 text-[#C9A45C]" />
                  <span>Authorized Discount (%)</span>
                </div>
                {Number(discountPercent) > 0 && (
                  <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                    -${((getBillBase(billingOrder) * Math.min(100, Math.max(0, Number(discountPercent) || 0))) / 100).toFixed(2)}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-5 gap-1.5">
                {[10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((pct) => {
                  const active = Number(discountPercent) === pct;
                  return (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => {
                        setDiscountPercent(String(pct));
                        if (!discountReason.trim() || /^\d+%\s+discount$/i.test(discountReason.trim())) {
                          setDiscountReason(`${pct}% discount`);
                        }
                      }}
                      className={`rounded-lg py-1.5 text-[11px] font-extrabold transition ${
                        active
                          ? 'bg-[#164B3B] text-[#F8F5EE] dark:bg-[#C9A45C] dark:text-[#164B3B]'
                          : 'border border-slate-200 bg-white text-slate-700 hover:border-[#C9A45C] dark:border-[#27352E] dark:bg-[#18211D] dark:text-slate-300'
                      }`}
                    >
                      {pct}%
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div className="relative">
                  <input
                    type="number"
                    step="1"
                    min={0}
                    max={100}
                    value={discountPercent}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '') {
                        setDiscountPercent('');
                        return;
                      }
                      const num = Number(val);
                      if (Number.isNaN(num)) return;
                      setDiscountPercent(String(Math.min(100, Math.max(0, num))));
                    }}
                    placeholder="0"
                    className="w-full rounded-xl border border-slate-200 bg-white dark:border-[#27352E] dark:bg-[#18211D] py-2 pl-3 pr-7 text-xs font-bold text-slate-900 dark:text-[#F8F5EE]"
                  />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-extrabold text-slate-400">
                    %
                  </span>
                </div>
                <input
                  type="text"
                  value={discountReason}
                  onChange={(e) => setDiscountReason(e.target.value)}
                  placeholder="Reason (e.g. VIP 10%)"
                  className="sm:col-span-2 rounded-xl border border-slate-200 bg-white dark:border-[#27352E] dark:bg-[#18211D] px-3 py-2 text-xs text-slate-900 dark:text-[#F8F5EE]"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={processing}
                  onClick={handleApplyDiscount}
                  className="rounded-xl bg-[#164B3B] px-4 py-2 text-xs font-extrabold text-[#F8F5EE] hover:bg-[#0F352A] dark:bg-[#C9A45C] dark:text-[#164B3B] dark:hover:bg-[#DFC180] disabled:opacity-50 transition"
                >
                  {processing ? 'Updating...' : 'Update Bill with Discount'}
                </button>
                <button
                  type="button"
                  disabled={
                    processing ||
                    (!discountPercent &&
                      !discountReason &&
                      Number(billingOrder.discountAmount || 0) === 0)
                  }
                  onClick={handleClearDiscount}
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-[#27352E] dark:bg-[#18211D] dark:text-slate-300 dark:hover:bg-[#1E2A25] disabled:opacity-40 transition"
                >
                  Clear Discount
                </button>
              </div>
            </div>

            {/* Totals Summary */}
            <div className="space-y-1 text-xs">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span className="font-bold">${Number(billingOrder.subtotal).toFixed(2)}</span>
              </div>
              {Number(billingOrder.discountAmount || 0) > 0 && (
                <div className="flex justify-between text-emerald-700 font-bold">
                  <span>Discount</span>
                  <span>-${Number(billingOrder.discountAmount).toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-200 dark:border-[#27352E] pt-2 text-base font-extrabold text-[#164B3B] dark:text-[#DFC180]">
                <span>Net Payable</span>
                <span>${Number(billingOrder.totalAmount).toFixed(2)}</span>
              </div>
            </div>

            {/* Payment Form */}
            <form onSubmit={handleRecordPayment} className="space-y-4">
              <div>
                <label className="block text-xs font-bold mb-1.5">Payment Method</label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[
                    { id: 'CASH', label: 'Cash' },
                    { id: 'KHQR', label: 'KHQR' },
                    { id: 'CARD', label: 'Card' },
                    { id: 'COUNTER', label: 'Counter' },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPaymentMethod(m.id)}
                      className={`rounded-xl border-2 py-2 text-xs font-extrabold transition ${
                        paymentMethod === m.id
                          ? 'border-[#164B3B] bg-[#164B3B] text-[#F8F5EE]'
                          : 'border-slate-200 dark:border-[#27352E]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold">Reference / Note</label>
                <input
                  type="text"
                  value={paymentNotes}
                  onChange={(e) => setPaymentNotes(e.target.value)}
                  placeholder="Optional receipt or KHQR ref..."
                  className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-3 py-2 text-xs"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-bold">
                <input
                  type="checkbox"
                  checked={completeOnPay}
                  onChange={(e) => setCompleteOnPay(e.target.checked)}
                />
                Mark order COMPLETED & release table upon payment
              </label>

              <button
                type="submit"
                disabled={processing}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#164B3B] py-3 text-sm font-extrabold text-[#F8F5EE] hover:bg-[#0F352A]"
              >
                <CheckCircle2 className="h-4 w-4 text-[#C9A45C]" />
                <span>
                  {processing
                    ? 'Recording Payment...'
                    : `Record ${paymentMethod} Payment ($${Number(billingOrder.totalAmount).toFixed(2)})`}
                </span>
              </button>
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
