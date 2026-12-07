import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  Search,
  Clock,
  CheckCircle2,
  ChefHat,
  Bell,
  XCircle,
  CreditCard,
  Printer,
  ShieldCheck,
  RefreshCw,
  Utensils,
  MapPin,
  ExternalLink,
  AlertTriangle,
  ShoppingBag,
} from 'lucide-react';
import api from '../../services/api';
import { getSocket } from '../../services/socket';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import ReceiptModal from '../../components/ReceiptModal';
import PhoneInput from '../../components/PhoneInput';
import { validateCambodianPhone } from '../../utils/validation';
import {
  RESTAURANT_CONFIG,
  formatUsdKhr,
  formatExchangeRateNote,
} from '../../config/restaurantConfig';

const ORDER_STEPS = [
  { key: 'NEW', label: 'New Order', icon: Clock },
  { key: 'ACCEPTED', label: 'Accepted', icon: CheckCircle2 },
  { key: 'PREPARING', label: 'Preparing', icon: ChefHat },
  { key: 'READY', label: 'Ready', icon: Bell },
  { key: 'SERVED', label: 'Served', icon: Utensils },
  { key: 'COMPLETED', label: 'Completed', icon: CheckCircle2 },
];

function normalizeStepIndex(status) {
  if (status === 'CONFIRMED') return 1;
  return ORDER_STEPS.findIndex((s) => s.key === status);
}

export default function OrderTrackingPage() {
  const { reference } = useParams();
  const navigate = useNavigate();
  const { recentOrderRefs, saveOrderReference, guestToken, resetGuestHistory } = useCart();
  const { user } = useAuth();
  const toast = useToast();

  const [searchInput, setSearchInput] = useState(reference || '');
  const [showFindByPhone, setShowFindByPhone] = useState(false);
  const [lookupPhone, setLookupPhone] = useState('');
  const [order, setOrder] = useState(null);
  const [historyOrders, setHistoryOrders] = useState([]);
  const [restaurant, setRestaurant] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showReceipt, setShowReceipt] = useState(false);

  const [sandboxSession, setSandboxSession] = useState(null);
  const [processingPayment, setProcessingPayment] = useState(false);
  const [paymentMessage, setPaymentMessage] = useState('');

  const fetchOrder = async (refCode, phoneValue = '') => {
    if (!refCode) return;
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (phoneValue) params.set('phone', phoneValue);
      if (guestToken) params.set('guestToken', guestToken);
      const query = params.toString() ? `?${params.toString()}` : '';
      const res = await api.get(`/orders/track/${encodeURIComponent(refCode.trim())}${query}`, {
        headers: guestToken ? { 'X-Guest-Token': guestToken } : {},
      });
      setOrder(res.data.data);
      saveOrderReference(res.data.data.trackingToken);
    } catch (err) {
      setError(
        err.response?.data?.message ||
          'Order not found. For Order #, please also enter the phone number used at checkout.'
      );
      setOrder(null);
    } finally {
      setLoading(false);
    }
  };

  const fetchOrderHistory = async () => {
    try {
      const params = new URLSearchParams();
      if (guestToken) params.set('guestToken', guestToken);
      if (recentOrderRefs && recentOrderRefs.length > 0) {
        params.set('references', recentOrderRefs.join(','));
      }
      if (!user && !guestToken && (!recentOrderRefs || recentOrderRefs.length === 0)) {
        setHistoryOrders([]);
        return;
      }
      const res = await api.get(`/orders/history?${params.toString()}`, {
        headers: guestToken ? { 'X-Guest-Token': guestToken } : {},
      });
      setHistoryOrders(res.data.data || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    api.get('/settings').then((res) => setRestaurant(res.data.data)).catch(() => {});
    fetchOrderHistory();
  }, [recentOrderRefs, guestToken, user?.id]);

  useEffect(() => {
    if (reference) {
      setSearchInput(reference);
      fetchOrder(reference);
    } else if (recentOrderRefs.length > 0 && !order) {
      setSearchInput(recentOrderRefs[0]);
      fetchOrder(recentOrderRefs[0]);
    }
  }, [reference]);

  // Real-time Socket.IO subscription
  useEffect(() => {
    if (!order) return;
    const socket = getSocket();
    socket.emit('join:order', order.trackingToken);
    socket.emit('join:order', order.orderNumber);

    const handleOrderUpdated = (updatedOrder) => {
      if (updatedOrder.id === order.id) {
        setOrder(updatedOrder);
        toast.info(`Order ${updatedOrder.orderNumber} is now ${updatedOrder.status}`);
        fetchOrderHistory();
      }
    };

    const handlePaymentUpdated = (payload) => {
      if (payload.order && payload.order.id === order.id) {
        fetchOrder(order.trackingToken);
      }
    };

    socket.on('order:updated', handleOrderUpdated);
    socket.on('order:ready', handleOrderUpdated);
    socket.on('payment:updated', handlePaymentUpdated);

    return () => {
      socket.off('order:updated', handleOrderUpdated);
      socket.off('order:ready', handleOrderUpdated);
      socket.off('payment:updated', handlePaymentUpdated);
    };
  }, [order?.id]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (!searchInput.trim()) return;
    const cleanRef = searchInput.trim().toUpperCase();
    if (showFindByPhone) {
      const phoneCheck = validateCambodianPhone(lookupPhone, { required: true });
      if (!phoneCheck.valid) {
        setError(phoneCheck.error);
        return;
      }
      fetchOrder(cleanRef, phoneCheck.normalized);
      return;
    }
    navigate(`/track/${cleanRef}`);
  };

  const handleInitiateSandboxPayment = async () => {
    if (!order) return;
    setProcessingPayment(true);
    setPaymentMessage('');
    try {
      const res = await api.post('/payments', {
        orderId: order.id,
        paymentMethod: 'ONLINE_SANDBOX',
      });
      setSandboxSession(res.data.data.sandboxSession);
      fetchOrder(order.trackingToken);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not initiate payment.');
    } finally {
      setProcessingPayment(false);
    }
  };

  const handleConfirmSandboxPayment = async (outcome) => {
    if (!sandboxSession) return;
    setProcessingPayment(true);
    try {
      const res = await api.post(`/payments/${sandboxSession.paymentId}/confirm`, {
        outcome,
        providerConfirmationToken: sandboxSession.confirmationToken,
      });
      setPaymentMessage(res.data.message);
      toast.success(res.data.message);
      setSandboxSession(null);
      fetchOrder(order.trackingToken);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Payment confirmation failed.');
    } finally {
      setProcessingPayment(false);
    }
  };

  const handleRequestCounterPayment = async () => {
    if (!order) return;
    setProcessingPayment(true);
    try {
      await api.post('/payments', {
        orderId: order.id,
        paymentMethod: 'COUNTER',
        notes: 'Customer requested to pay at front counter.',
      });
      toast.success('Pay-at-Counter request registered.');
      setPaymentMessage(
        `Please pay ${formatUsdKhr(order.totalAmount, khrPerUsd)} at the cashier counter. Your status updates automatically once confirmed.`
      );
      fetchOrder(order.trackingToken);
    } catch (err) {
      toast.info(err.response?.data?.message || 'Payment request already registered.');
    } finally {
      setProcessingPayment(false);
    }
  };

  const currentStepIndex = order ? normalizeStepIndex(order.status) : -1;
  const khrPerUsd =
    order?.exchangeRateKhr || restaurant?.settings?.khrPerUsd || RESTAURANT_CONFIG.KHR_PER_USD;
  const sandboxEnabled =
    restaurant?.settings?.sandboxPaymentEnabled ?? RESTAURANT_CONFIG.ENABLE_SANDBOX_PAYMENT;
  const paidPayment = (order?.payments || []).find((p) => p.status === 'PAID');
  const pendingCounterPayment = (order?.payments || []).find(
    (p) => p.status === 'PENDING' && ['COUNTER', 'CASH'].includes(p.paymentMethod)
  );
  const paymentStageIndex =
    order?.paymentStatus === 'PAID'
      ? 3
      : sandboxSession || (order?.payments || []).some((p) => p.status === 'PENDING')
      ? 2
      : 1;

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 space-y-6">
      {/* Lookup Bar */}
      <div className="rounded-3xl border border-[#C9A45C]/30 bg-white dark:bg-[#18211D] p-5 sm:p-6 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-[#164B3B] dark:text-[#F8F5EE]">
              Live Order Status ·{' '}
              <span lang="km" className="font-khmer-body text-base sm:text-lg text-[#C9A45C]">
                តាមដានការកុម្ម៉ង់
              </span>
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              Track your dishes in real time using your private Tracking Ref, or search by Order # + phone number.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setShowFindByPhone((v) => !v);
              setError('');
            }}
            className="min-h-[36px] rounded-xl border border-[#C9A45C]/50 bg-[#F8F5EE] dark:bg-[#111714] px-3 py-1.5 text-xs font-extrabold text-[#164B3B] dark:text-[#DFC180]"
          >
            {showFindByPhone ? 'Use Tracking Ref' : 'Find my order (Order # + Phone)'}
          </button>
        </div>

        <form onSubmit={handleSearchSubmit} className="mt-4 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={
                  showFindByPhone
                    ? 'Enter Order # (e.g. ORD-20261207-1234)'
                    : 'Enter Tracking Reference (e.g. SK-...)'
                }
                className="w-full rounded-2xl border-2 border-slate-200 dark:border-[#27352E] dark:bg-[#111714] py-2.5 pl-10 pr-4 text-sm font-semibold uppercase focus:border-[#C9A45C] focus:outline-none"
              />
            </div>
            {showFindByPhone && (
              <div className="sm:w-64">
                <PhoneInput
                  id="find-order-phone"
                  required
                  value={lookupPhone}
                  onChange={setLookupPhone}
                  placeholder="012 345 678"
                />
              </div>
            )}
            <button
              type="submit"
              disabled={loading}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#164B3B] px-6 py-2.5 text-sm font-extrabold text-[#F8F5EE] hover:bg-[#0F352A]"
            >
              <RefreshCw className={`h-4 w-4 text-[#C9A45C] ${loading ? 'animate-spin' : ''}`} />
              <span>{showFindByPhone ? 'Find Order' : 'Track'}</span>
            </button>
          </div>
        </form>

        {error && (
          <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-700">
            {error}
          </div>
        )}
      </div>

      {/* Empty device state when no active order and no device history */}
      {!order && !loading && historyOrders.length === 0 && (
        <div className="rounded-3xl border border-dashed border-[#C9A45C]/50 bg-white dark:bg-[#18211D] p-8 text-center space-y-3">
          <ShoppingBag className="mx-auto h-10 w-10 text-[#C9A45C]" />
          <h2 className="text-lg font-extrabold text-[#164B3B] dark:text-[#F8F5EE]">
            No orders on this device yet
          </h2>
          {/* TODO: native Khmer review */}
          <p lang="km" className="text-xs font-bold text-[#A6833E] dark:text-[#DFC180]">
            មិនទាន់មានការកុម្ម៉ង់លើឧបករណ៍នេះទេ
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Orders placed from this browser appear here automatically. If you ordered elsewhere, use{' '}
            <strong>Find my order (Order # + Phone)</strong> above or sign in to view your account orders.
          </p>
          <div className="pt-2 flex flex-wrap justify-center gap-3">
            <Link
              to="/menu"
              className="min-h-[44px] inline-flex items-center gap-2 rounded-2xl bg-[#164B3B] px-5 py-2.5 text-xs font-extrabold text-[#F8F5EE] hover:bg-[#0F352A]"
            >
              Browse Menu · <span lang="km">មើលមុខម្ហូប</span>
            </Link>
            {!user && (
              <Link
                to="/account"
                className="min-h-[44px] inline-flex items-center gap-2 rounded-2xl border border-[#C9A45C] px-5 py-2.5 text-xs font-extrabold text-[#164B3B] dark:text-[#DFC180]"
              >
                Sign in to view account orders
              </Link>
            )}
          </div>
        </div>
      )}

      {/* Active Order Card */}
      {order && (
        <div className="rounded-3xl border border-[#C9A45C]/30 bg-white dark:bg-[#18211D] p-5 sm:p-6 shadow-2xs space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 dark:border-[#27352E] pb-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xl font-extrabold text-[#164B3B] dark:text-[#DFC180]">
                  {order.orderNumber}
                </span>
                <span className="rounded-full bg-[#F8F5EE] dark:bg-[#111714] border border-[#C9A45C]/40 px-3 py-0.5 text-xs font-bold text-[#A6833E] dark:text-[#DFC180]">
                  Ref: {order.trackingToken}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {new Date(order.createdAt).toLocaleString()} ·{' '}
                {order.orderType === 'DINE_IN'
                  ? `Table ${order.table?.tableNumber || ''}`
                  : order.orderType === 'DELIVERY'
                  ? `Delivery (${order.deliveryAddress || 'Address provided'})`
                  : 'Takeaway'}
              </p>
              {order.orderType === 'DELIVERY' && (order.deliveryNote || (order.deliveryLat != null && order.deliveryLng != null)) && (
                <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
                  {order.deliveryNote && (
                    <span className="rounded-lg bg-[#F8F5EE] dark:bg-[#111714] px-2 py-0.5 font-semibold text-slate-600 dark:text-slate-300">
                      Note: {order.deliveryNote}
                    </span>
                  )}
                  {order.deliveryLat != null && order.deliveryLng != null && (
                    <a
                      href={`https://www.google.com/maps?q=${order.deliveryLat},${order.deliveryLng}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-bold text-[#164B3B] dark:text-[#DFC180] hover:underline"
                    >
                      <MapPin className="h-3.5 w-3.5 text-[#C9A45C]" />
                      <span>
                        Pin: {Number(order.deliveryLat).toFixed(5)}, {Number(order.deliveryLng).toFixed(5)}
                      </span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowReceipt(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#C9A45C]/45 bg-white dark:bg-[#111714] px-3.5 py-2 text-xs font-bold text-[#164B3B] dark:text-[#DFC180] hover:bg-[#F8F5EE]"
            >
              <Printer className="h-4 w-4" />
              <span>Receipt</span>
            </button>
          </div>

          {/* 6-Stage Workflow Stepper */}
          {order.status === 'CANCELLED' ? (
            <div className="flex items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-rose-900 animate-content-fade">
              <XCircle className="h-6 w-6 text-rose-600 shrink-0" />
              <div>
                <p className="text-sm font-bold">Order Cancelled</p>
                <p className="text-xs text-rose-700">
                  Reason: {order.cancelReason || 'Cancelled by staff'}
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-[#111714]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#C9A45C] to-[#164B3B] transition-all duration-500 ease-out"
                  style={{
                    width: `${Math.max(8, ((currentStepIndex + 1) / ORDER_STEPS.length) * 100)}%`,
                  }}
                />
              </div>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {ORDER_STEPS.map((step, index) => {
                  const Icon = step.icon;
                  const isCompleted = index <= currentStepIndex;
                  const isCurrent = index === currentStepIndex;
                  return (
                    <div
                      key={step.key}
                      className={`flex flex-col items-center rounded-2xl border p-3 text-center transition-all duration-300 ${
                        isCurrent
                          ? 'scale-[1.02] border-[#164B3B] bg-[#164B3B] text-[#F8F5EE] shadow-sm'
                          : isCompleted
                          ? 'border-emerald-300 bg-emerald-50/70 text-emerald-900 dark:bg-emerald-950/35 dark:text-emerald-200 dark:border-emerald-700'
                          : 'border-slate-100 dark:border-[#27352E] bg-slate-50 dark:bg-[#111714] text-slate-400'
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 ${
                          isCurrent
                            ? 'text-[#C9A45C]'
                            : isCompleted
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-400'
                        }`}
                      />
                      <span className="mt-1.5 text-[11px] font-bold">{step.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Items & Summary */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2 space-y-3">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                Ordered Dishes
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-[#27352E] rounded-2xl border border-slate-200 dark:border-[#27352E]">
                {(order.items || []).map((item) => (
                  <div key={item.id} className="flex items-start justify-between p-3.5 text-xs">
                    <div>
                      <p className="font-bold">
                        {item.quantity}x {item.itemName}
                      </p>
                      {item.variantName && (
                        <p className="text-slate-500">Option: {item.variantName}</p>
                      )}
                      {item.extras && item.extras.length > 0 && (
                        <p className="text-slate-500">
                          Extras: {item.extras.map((e) => e.extraName).join(', ')}
                        </p>
                      )}
                      {item.specialInstructions && (
                        <p className="italic text-[#A6833E]">Note: {item.specialInstructions}</p>
                      )}
                    </div>
                    <span className="font-bold text-right">
                      {formatUsdKhr(item.totalPrice, khrPerUsd)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-[#C9A45C]/30 bg-[#F8F5EE] dark:bg-[#111714] p-4 space-y-4">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#164B3B] dark:text-[#DFC180]">
                Order Total & Payment
              </h3>

              {/* [M-5a] 4-step payment progress indicator */}
              {order.status !== 'CANCELLED' && (
                <div className="grid grid-cols-4 gap-1 text-center">
                  {['Placed', 'Method', 'Pay', 'Paid'].map((label, idx) => {
                    const done = idx <= paymentStageIndex;
                    return (
                      <div key={label} className="space-y-1">
                        <div
                          className={`h-1.5 rounded-full transition ${
                            done ? 'bg-emerald-600' : 'bg-slate-200 dark:bg-[#27352E]'
                          }`}
                        />
                        <span
                          className={`block text-[10px] font-bold ${
                            done
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-slate-400'
                          }`}
                        >
                          {label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span>{formatUsdKhr(order.subtotal, khrPerUsd)}</span>
                </div>
                {Number(order.discountAmount || 0) > 0 && (
                  <div className="flex justify-between text-emerald-700 font-bold">
                    <span>Discount</span>
                    <span>-${Number(order.discountAmount).toFixed(2)}</span>
                  </div>
                )}
                {Number(order.taxAmount) > 0 && (
                  <div className="flex justify-between">
                    <span>Tax</span>
                    <span>${Number(order.taxAmount).toFixed(2)}</span>
                  </div>
                )}
                {Number(order.serviceChargeAmount) > 0 && (
                  <div className="flex justify-between">
                    <span>Service Charge</span>
                    <span>${Number(order.serviceChargeAmount).toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between border-t border-slate-200 dark:border-[#27352E] pt-2 text-sm font-extrabold text-[#164B3B] dark:text-[#DFC180]">
                  <span>Total</span>
                  <span className="text-right">{formatUsdKhr(order.totalAmount, khrPerUsd)}</span>
                </div>
                <p className="text-[10px] font-bold text-slate-500 text-right">
                  {formatExchangeRateNote(khrPerUsd)}
                </p>
              </div>

              <div className="flex items-center justify-between rounded-xl bg-white dark:bg-[#18211D] px-3 py-2 border border-slate-200 dark:border-[#27352E] text-xs">
                <span className="font-medium text-slate-600 dark:text-slate-300">Payment:</span>
                <span
                  className={`rounded-full px-2.5 py-0.5 font-bold ${
                    order.paymentStatus === 'PAID'
                      ? 'bg-emerald-100 text-emerald-800'
                      : order.paymentStatus === 'FAILED'
                      ? 'bg-rose-100 text-rose-800'
                      : order.paymentStatus === 'PENDING'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {order.paymentStatus}
                </span>
              </div>

              {order.paymentStatus === 'PAID' && paidPayment && (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-3 text-[11px] space-y-1 text-emerald-900 dark:text-emerald-200">
                  <p className="font-extrabold">
                    Paid · <span lang="km">បានទូទាត់រួចរាល់</span>
                  </p>
                  <p>
                    Method: <strong>{paidPayment.paymentMethod}</strong> · Ref:{' '}
                    <span className="font-mono">{paidPayment.transactionRef}</span>
                  </p>
                  {paidPayment.paidAt && (
                    <p className="text-[10px] opacity-80">
                      Confirmed: {new Date(paidPayment.paidAt).toLocaleString()}
                    </p>
                  )}
                </div>
              )}

              {order.paymentStatus === 'FAILED' && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-[11px] font-semibold text-rose-800 space-y-1">
                  <p className="font-extrabold">
                    Payment declined · <span lang="km">ការទូទាត់ត្រូវបានបដិសេធ</span>
                  </p>
                  <p>Please retry checkout below or pay at the cashier counter.</p>
                </div>
              )}

              {order.paymentStatus !== 'PAID' && pendingCounterPayment && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-700/50 bg-amber-50/80 dark:bg-amber-950/30 p-3 text-[11px] text-amber-950 dark:text-amber-100 space-y-1">
                  <p className="font-extrabold">
                    Awaiting Cashier Confirmation · <span lang="km">រង់ចាំបេឡាករទទួលប្រាក់</span>
                  </p>
                  <p>
                    Please pay <strong>{formatUsdKhr(order.totalAmount, khrPerUsd)}</strong> at the counter.
                  </p>
                </div>
              )}

              {paymentMessage && (
                <div className="rounded-xl bg-white dark:bg-[#18211D] border border-[#C9A45C]/40 p-2.5 text-xs">
                  {paymentMessage}
                </div>
              )}

              {order.paymentStatus !== 'PAID' && order.status !== 'CANCELLED' && (
                <div className="space-y-2 pt-1">
                  {sandboxEnabled && (
                    <>
                      <div className="flex items-center justify-center gap-1.5 rounded-lg bg-amber-100/80 dark:bg-amber-950/40 px-2.5 py-1 text-[10px] font-extrabold text-amber-900 dark:text-amber-200">
                        <AlertTriangle className="h-3 w-3 shrink-0" />
                        <span>SANDBOX TEST MODE — No real money</span>
                      </div>
                      <button
                        type="button"
                        onClick={handleInitiateSandboxPayment}
                        disabled={processingPayment}
                        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#164B3B] py-2.5 text-xs font-extrabold text-[#F8F5EE] hover:bg-[#0F352A] disabled:opacity-60"
                      >
                        <CreditCard className="h-4 w-4 text-[#C9A45C]" />
                        <span>
                          {processingPayment
                            ? 'Opening Test Gateway...'
                            : 'Open Sandbox Test Checkout'}
                        </span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={handleRequestCounterPayment}
                    disabled={processingPayment}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#C9A45C]/50 bg-white dark:bg-[#18211D] py-2 text-xs font-bold hover:bg-[#F8F5EE] disabled:opacity-60"
                  >
                    <span>Pay Cash / KHQR at Counter</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Sandbox Checkout Modal */}
      {sandboxSession && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#202824]/65 p-0 sm:p-4 backdrop-blur-xs animate-backdrop-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSandboxSession(null);
          }}
        >
          <div className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#18211D] p-6 shadow-2xl space-y-4 animate-sheet-up border-t-4 border-amber-400">
            <div className="rounded-xl bg-amber-100 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700 px-3 py-2 text-[11px] font-extrabold text-amber-900 dark:text-amber-200 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>SANDBOX / TEST MODE — No real money is charged</span>
            </div>
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-6 w-6 text-[#164B3B] dark:text-[#C9A45C]" />
              <div>
                <h3 className="text-lg font-extrabold">{sandboxSession.provider} Test Checkout</h3>
                <p className="text-xs text-slate-500">Ref: {sandboxSession.transactionRef}</p>
              </div>
            </div>
            <p className="rounded-xl bg-[#F8F5EE] dark:bg-[#111714] p-3 text-xs text-slate-600 dark:text-slate-300 border border-[#C9A45C]/30">
              Total due: <strong>{formatUsdKhr(order?.totalAmount || 0, khrPerUsd)}</strong>. Online payments remain{' '}
              <strong>PENDING</strong> until confirmed below.
            </p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => handleConfirmSandboxPayment('SUCCESS')}
                disabled={processingPayment}
                className="min-h-[44px] w-full rounded-xl bg-emerald-600 py-3 text-xs font-extrabold text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {processingPayment
                  ? 'Confirming Test Payment...'
                  : `Authorize Test Payment (${formatUsdKhr(order?.totalAmount || 0, khrPerUsd)})`}
              </button>
              <button
                type="button"
                onClick={() => handleConfirmSandboxPayment('FAILED')}
                disabled={processingPayment}
                className="min-h-[44px] w-full rounded-xl border border-rose-200 bg-rose-50 py-2.5 text-xs font-semibold text-rose-700 disabled:opacity-60"
              >
                Simulate Declined Payment
              </button>
              <button
                type="button"
                onClick={() => {
                  setSandboxSession(null);
                  fetchOrder(order.trackingToken);
                }}
                disabled={processingPayment}
                className="min-h-[40px] w-full py-1.5 text-xs font-semibold text-slate-500"
              >
                Cancel / Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Recent Orders */}
      {historyOrders.length > 0 && (
        <div className="rounded-3xl border border-[#C9A45C]/30 bg-white dark:bg-[#18211D] p-5 sm:p-6 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-lg font-extrabold text-[#164B3B] dark:text-[#F8F5EE]">
                {user ? 'Your Orders' : 'Orders on This Device'}
              </h2>
              <p className="text-[11px] font-semibold text-slate-500">
                {user ? (
                  'Synced with your SRE KHMER account.'
                ) : (
                  <>
                    Saved on this browser/device.{' '}
                    <Link to="/account" className="font-bold text-[#164B3B] dark:text-[#DFC180] underline">
                      Sign in to keep orders across devices
                    </Link>
                    .
                  </>
                )}
              </p>
            </div>
            {!user && (
              <button
                type="button"
                onClick={() => {
                  resetGuestHistory();
                  setHistoryOrders([]);
                }}
                className="text-[11px] font-bold text-slate-500 hover:text-rose-600"
              >
                Clear device list
              </button>
            )}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {historyOrders.map((hist) => (
              <button
                key={hist.id}
                type="button"
                onClick={() => navigate(`/track/${hist.trackingToken}`)}
                className={`flex flex-col justify-between rounded-2xl border p-4 text-left transition ${
                  order?.id === hist.id
                    ? 'border-[#164B3B] bg-[#F8F5EE] dark:bg-[#164B3B]/30'
                    : 'border-slate-200 dark:border-[#27352E] hover:border-[#C9A45C]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold">{hist.orderNumber}</span>
                  <span className="rounded-full bg-[#164B3B]/10 dark:bg-[#C9A45C]/20 px-2.5 py-0.5 text-[10px] font-bold text-[#164B3B] dark:text-[#DFC180]">
                    {hist.status}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between text-xs text-slate-500 gap-2">
                  <span className="truncate">{hist.trackingToken}</span>
                  <span className="font-extrabold text-[#164B3B] dark:text-[#DFC180] shrink-0">
                    {formatUsdKhr(hist.totalAmount, hist.exchangeRateKhr || khrPerUsd)}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {showReceipt && (
        <ReceiptModal
          order={order}
          restaurant={restaurant}
          onClose={() => setShowReceipt(false)}
        />
      )}
    </div>
  );
}
