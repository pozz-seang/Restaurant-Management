import React, { useState, useEffect, useCallback, useRef } from 'react';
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
  DollarSign,
} from 'lucide-react';
import api from '../../services/api';
import { getSocket } from '../../services/socket';
import { useToast } from '../../context/ToastContext';
import ReceiptModal from '../../components/ReceiptModal';
import {
  getPhnomPenhTodayDateStr,
  getPhnomPenhDateKey,
  formatPhnomPenhDateTime,
  formatReservationSlot,
} from '../../utils/datetime';
import { getOrderOriginMeta } from '../../utils/orderOrigin';
import { RESTAURANT_CONFIG, formatUsdKhr, formatExchangeRateNote } from '../../config/restaurantConfig';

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
  const [discountType, setDiscountType] = useState('PERCENT'); // PERCENT | FIXED
  const [discountInput, setDiscountInput] = useState('0');
  const [discountReason, setDiscountReason] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [completeOnPay, setCompleteOnPay] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [paymentIdempotencyKey, setPaymentIdempotencyKey] = useState('');
  const processingRef = useRef(false);

  const [receiptOrder, setReceiptOrder] = useState(null);

  const computeBillingPreview = (order, type, rawValue) => {
    if (!order) {
      return {
        subtotal: 0,
        taxAndService: 0,
        grossTotal: 0,
        discountUsd: 0,
        netPayable: 0,
        amountPaid: 0,
        remainingBalance: 0,
        clampedValue: 0,
      };
    }
    const subtotal = Number(order.subtotal || 0);
    const taxAndService = Number(
      (Number(order.taxAmount || 0) + Number(order.serviceChargeAmount || 0)).toFixed(2)
    );
    const grossTotal = Number((subtotal + taxAndService).toFixed(2));
    const parsedNum = Math.max(0, Number(rawValue) || 0);

    let clampedValue = parsedNum;
    let discountUsd = 0;
    if (type === 'PERCENT') {
      clampedValue = Math.min(100, parsedNum);
      discountUsd = Number(((grossTotal * clampedValue) / 100).toFixed(2));
    } else {
      clampedValue = Math.min(grossTotal, parsedNum);
      discountUsd = Number(clampedValue.toFixed(2));
    }

    const netPayable = Number(Math.max(0, grossTotal - discountUsd).toFixed(2));
    const amountPaid = Number(order.amountPaid || 0);
    const remainingBalance = Number(Math.max(0, netPayable - amountPaid).toFixed(2));
    return {
      subtotal,
      taxAndService,
      grossTotal,
      discountUsd,
      netPayable,
      amountPaid,
      remainingBalance,
      clampedValue,
    };
  };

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

  useEffect(() => {
    if (!billingOrder) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !processing) {
        setBillingOrder(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [billingOrder, processing]);

  const openBillModal = (order) => {
    const existingDiscount = Number(order.discountAmount || 0);
    setBillingOrder(order);
    if (existingDiscount > 0) {
      setDiscountType('FIXED');
      setDiscountInput(String(existingDiscount));
    } else {
      setDiscountType('PERCENT');
      setDiscountInput('0');
    }
    setDiscountReason(order.discountReason || '');
    setPaymentMethod('CASH');
    setPaymentNotes('');
    setCompleteOnPay(true);
    setPaymentIdempotencyKey(`PAY-${order.id}-${Date.now()}`);
    processingRef.current = false;
  };

  const handleApplyDiscount = async () => {
    if (!billingOrder || processingRef.current) return;
    const preview = computeBillingPreview(billingOrder, discountType, discountInput);
    processingRef.current = true;
    setProcessing(true);
    try {
      const res = await api.put(`/orders/${billingOrder.id}/discount`, {
        discountType,
        discountValue: preview.clampedValue,
        discountAmount: preview.discountUsd,
        discountReason:
          discountReason.trim() ||
          (discountType === 'PERCENT'
            ? `${preview.clampedValue}% Cashier discount`
            : `$${preview.discountUsd.toFixed(2)} Cashier discount`),
      });
      setBillingOrder(res.data.data);
      toast.success('Discount applied to bill');
      fetchCashierData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not apply discount');
    } finally {
      processingRef.current = false;
      setProcessing(false);
    }
  };

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    if (!billingOrder || processingRef.current) return;
    processingRef.current = true;
    setProcessing(true);
    try {
      let currentOrder = billingOrder;
      const preview = computeBillingPreview(billingOrder, discountType, discountInput);

      // Sync any unapplied discount edit automatically so backend matches UI preview
      if (Math.abs(preview.discountUsd - Number(billingOrder.discountAmount || 0)) > 0.009) {
        const discRes = await api.put(`/orders/${billingOrder.id}/discount`, {
          discountType,
          discountValue: preview.clampedValue,
          discountAmount: preview.discountUsd,
          discountReason:
            discountReason.trim() ||
            (discountType === 'PERCENT'
              ? `${preview.clampedValue}% Cashier discount`
              : `$${preview.discountUsd.toFixed(2)} Cashier discount`),
        });
        currentOrder = discRes.data.data;
        setBillingOrder(currentOrder);
      }

      const amountToCollect =
        currentOrder.remainingBalance !== undefined
          ? Number(currentOrder.remainingBalance)
          : preview.remainingBalance;

      await api.post('/payments', {
        orderId: currentOrder.id,
        paymentMethod,
        amount: amountToCollect > 0 ? amountToCollect : Number(currentOrder.totalAmount),
        confirmImmediately: ['CASH', 'COUNTER', 'MANUAL', 'CARD', 'KHQR'].includes(paymentMethod),
        completeOrder: completeOnPay,
        idempotencyKey: paymentIdempotencyKey || `PAY-${currentOrder.id}-${Date.now()}`,
        notes: paymentNotes.trim() || null,
      });
      toast.success(`Payment recorded for ${currentOrder.orderNumber}`);
      const refreshed = await api.get(`/orders/${currentOrder.id}`);
      setBillingOrder(null);
      setReceiptOrder(refreshed.data.data);
      fetchCashierData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Payment recording failed');
    } finally {
      processingRef.current = false;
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
  const todayKey = getPhnomPenhTodayDateStr();
  const todayReservations = reservations.filter(
    (r) => getPhnomPenhDateKey(r.reservationTime) === todayKey
  );
  const billingPreview = computeBillingPreview(billingOrder, discountType, discountInput);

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
            openOrders.map((ord) => {
              const originMeta = getOrderOriginMeta(ord);
              return (
                <div
                  key={ord.id}
                  className="flex flex-col justify-between rounded-2xl border border-[#C9A45C]/30 bg-white dark:bg-[#18211D] p-5 shadow-2xs space-y-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-extrabold text-[#164B3B] dark:text-[#DFC180]">
                            {ord.orderNumber}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${originMeta.className}`}
                          >
                            {originMeta.label}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs font-bold text-slate-500 dark:text-slate-400">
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
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : ord.paymentStatus === 'PARTIAL'
                              ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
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
                      <span>Remaining Due</span>
                      <span className="text-[#164B3B] dark:text-[#DFC180]">
                        {formatUsdKhr(
                          ord.remainingBalance !== undefined
                            ? ord.remainingBalance
                            : ord.totalAmount,
                          '$',
                          ord.exchangeRateKhr || RESTAURANT_CONFIG.KHR_PER_USD
                        )}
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
              );
            })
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
                  <p className="text-slate-500 dark:text-slate-400">
                    Table {r.table?.tableNumber} · {r.guestCount} guests ·{' '}
                    {formatReservationSlot(r.reservationTime, r.durationMinutes, r.endTime)}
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
                    <td className="py-3 px-4 text-slate-500 dark:text-slate-400">
                      {formatPhnomPenhDateTime(p.paidAt || p.createdAt)} (UTC+7)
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
          className="fixed inset-0 z-50 !mt-0 flex items-center justify-center bg-[#202824]/70 p-4 backdrop-blur-sm animate-backdrop-in"
          onClick={(e) => {
            if (e.target === e.currentTarget && !processing) setBillingOrder(null);
          }}
        >
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#18211D] p-6 shadow-2xl border-t-4 border-[#C9A45C] space-y-5 animate-modal-in max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-[#27352E] pb-3">
              <div>
                <h2 className="text-lg font-extrabold text-[#164B3B] dark:text-[#DFC180]">
                  Settle Bill — {billingOrder.orderNumber}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {billingOrder.table ? `Table ${billingOrder.table.tableNumber}` : billingOrder.orderType}{' '}
                  · {billingOrder.customerName}
                </p>
              </div>
              <button
                type="button"
                disabled={processing}
                onClick={() => setBillingOrder(null)}
                className="text-slate-400 hover:text-slate-600 disabled:opacity-40"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Discount Box */}
            <div className="rounded-2xl bg-[#F8F5EE] dark:bg-[#111714] p-4 space-y-3 border border-[#C9A45C]/25">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#164B3B] dark:text-[#DFC180]">
                  {discountType === 'PERCENT' ? (
                    <Percent className="h-3.5 w-3.5 text-[#C9A45C]" />
                  ) : (
                    <DollarSign className="h-3.5 w-3.5 text-[#C9A45C]" />
                  )}
                  <span>
                    {discountType === 'PERCENT'
                      ? 'Discount (% of Bill, 0–100%)'
                      : 'Fixed Discount (USD)'}
                  </span>
                </div>
                <div className="inline-flex rounded-lg border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] p-0.5 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => {
                      setDiscountType('PERCENT');
                      setDiscountInput('0');
                    }}
                    className={`rounded-md px-2.5 py-1 transition ${
                      discountType === 'PERCENT'
                        ? 'bg-[#164B3B] text-[#F8F5EE]'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    % Percent
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDiscountType('FIXED');
                      setDiscountInput(String(billingPreview.discountUsd || 0));
                    }}
                    className={`rounded-md px-2.5 py-1 transition ${
                      discountType === 'FIXED'
                        ? 'bg-[#164B3B] text-[#F8F5EE]'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    $ Fixed USD
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div className="relative">
                  <input
                    type="number"
                    aria-label="Discount value"
                    step={discountType === 'PERCENT' ? '1' : '0.01'}
                    min={0}
                    max={discountType === 'PERCENT' ? 100 : billingPreview.grossTotal}
                    value={discountInput}
                    onChange={(e) => setDiscountInput(e.target.value)}
                    placeholder={discountType === 'PERCENT' ? '0 - 100%' : 'Amount $'}
                    className="w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] text-slate-900 dark:text-[#F8F5EE] px-3 py-2 pr-7 text-xs font-bold"
                  />
                  <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-extrabold text-[#C9A45C]">
                    {discountType === 'PERCENT' ? '%' : '$'}
                  </span>
                </div>
                <input
                  type="text"
                  value={discountReason}
                  onChange={(e) => setDiscountReason(e.target.value)}
                  placeholder={
                    discountType === 'PERCENT'
                      ? 'Reason (e.g. VIP 10% off)'
                      : 'Reason (e.g. $5.00 voucher)'
                  }
                  className="sm:col-span-2 rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] text-slate-900 dark:text-[#F8F5EE] px-3 py-2 text-xs"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Live Discount Preview: -${billingPreview.discountUsd.toFixed(2)}
                </span>
                <button
                  type="button"
                  disabled={processing}
                  onClick={handleApplyDiscount}
                  className="rounded-xl border border-[#164B3B] dark:border-[#C9A45C] px-3.5 py-1.5 text-xs font-extrabold text-[#164B3B] dark:text-[#DFC180] hover:bg-[#164B3B] hover:text-white transition disabled:opacity-50"
                >
                  Save Discount
                </button>
              </div>
            </div>

            {/* Totals Summary */}
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span>Subtotal</span>
                <span className="font-bold">${billingPreview.subtotal.toFixed(2)}</span>
              </div>
              {billingPreview.taxAndService > 0 && (
                <div className="flex justify-between text-slate-600 dark:text-slate-300">
                  <span>Tax & Service Charge</span>
                  <span className="font-bold">${billingPreview.taxAndService.toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-600 dark:text-slate-300">
                <span>Order Total (Before Discount)</span>
                <span className="font-bold">${billingPreview.grossTotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-emerald-700 dark:text-emerald-400 font-bold">
                <span>
                  Discount{' '}
                  {discountType === 'PERCENT' && Number(discountInput) > 0
                    ? `(${billingPreview.clampedValue}%)`
                    : ''}
                </span>
                <span>-${billingPreview.discountUsd.toFixed(2)}</span>
              </div>
              {billingPreview.amountPaid > 0 && (
                <div className="flex justify-between text-sky-700 dark:text-sky-300 font-bold">
                  <span>Amount Already Paid</span>
                  <span>-${billingPreview.amountPaid.toFixed(2)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-200 dark:border-[#27352E] pt-2 text-base font-extrabold text-[#164B3B] dark:text-[#DFC180]">
                <span>Net Payable (Remaining Balance)</span>
                <span className="text-right">
                  {formatUsdKhr(
                    billingPreview.remainingBalance,
                    '$',
                    billingOrder?.exchangeRateKhr || RESTAURANT_CONFIG.KHR_PER_USD
                  )}
                </span>
              </div>
              <p className="text-[10px] text-slate-500 text-right">
                {formatExchangeRateNote(billingOrder?.exchangeRateKhr || RESTAURANT_CONFIG.KHR_PER_USD)}
              </p>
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
                          : 'border-slate-200 dark:border-[#27352E] text-slate-700 dark:text-slate-200'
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
                  className="mt-1 w-full rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] text-slate-900 dark:text-[#F8F5EE] px-3 py-2 text-xs"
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
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#164B3B] py-3 text-sm font-extrabold text-[#F8F5EE] hover:bg-[#0F352A] disabled:cursor-not-allowed disabled:opacity-60"
              >
                <CheckCircle2 className="h-4 w-4 text-[#C9A45C]" />
                <span>
                  {processing
                    ? 'Processing Payment...'
                    : `Record ${paymentMethod} Payment ($${billingPreview.remainingBalance.toFixed(2)})`}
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
