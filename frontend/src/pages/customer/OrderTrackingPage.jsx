import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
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
} from 'lucide-react';
import api from '../../services/api';
import { getSocket } from '../../services/socket';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import ReceiptModal from '../../components/ReceiptModal';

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
  const { recentOrderRefs, saveOrderReference } = useCart();
  const toast = useToast();

  const [searchInput, setSearchInput] = useState(reference || '');
  const [order, setOrder] = useState(null);
  const [historyOrders, setHistoryOrders] = useState([]);
  const [restaurant, setRestaurant] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showReceipt, setShowReceipt] = useState(false);

  const [sandboxSession, setSandboxSession] = useState(null);
  const [processingPayment, setProcessingPayment] = useState(false);
  const [paymentMessage, setPaymentMessage] = useState('');

  const fetchOrder = async (refCode) => {
    if (!refCode) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.get(`/orders/track/${refCode.trim()}`);
      setOrder(res.data.data);
      saveOrderReference(res.data.data.trackingToken);
    } catch (err) {
      setError(err.response?.data?.message || 'Order not found. Please check your reference code.');
      setOrder(null);
    } finally {
      setLoading(false);
    }
  };

  const fetchOrderHistory = async () => {
    if (!recentOrderRefs || recentOrderRefs.length === 0) return;
    try {
      const res = await api.get(`/orders/history?references=${recentOrderRefs.join(',')}`);
      setHistoryOrders(res.data.data || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    api.get('/settings').then((res) => setRestaurant(res.data.data)).catch(() => {});
    fetchOrderHistory();
  }, [recentOrderRefs]);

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
    navigate(`/track/${searchInput.trim().toUpperCase()}`);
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
      setPaymentMessage('Pay-at-Counter request registered. Please proceed to the cashier desk.');
      fetchOrder(order.trackingToken);
    } catch (err) {
      toast.info(err.response?.data?.message || 'Payment request already registered.');
    } finally {
      setProcessingPayment(false);
    }
  };

  const currentStepIndex = order ? normalizeStepIndex(order.status) : -1;

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 space-y-6">
      {/* Lookup Bar */}
      <div className="rounded-3xl border border-[#C9A45C]/30 bg-white dark:bg-[#18211D] p-5 sm:p-6 shadow-2xs">
        <h1 className="text-xl sm:text-2xl font-extrabold text-[#164B3B] dark:text-[#F8F5EE]">
          Live Order Status
        </h1>
        <p className="mt-1 text-xs text-slate-500">
          Track your dishes in real time from the SRE KHMER kitchen using your Order # or Tracking Reference.
        </p>

        <form onSubmit={handleSearchSubmit} className="mt-4 flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Enter Order # or Reference (e.g. SK-DEMO-1002)"
              className="w-full rounded-2xl border-2 border-slate-200 dark:border-[#27352E] dark:bg-[#111714] py-2.5 pl-10 pr-4 text-sm font-semibold uppercase focus:border-[#C9A45C] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[#164B3B] px-6 py-2.5 text-sm font-extrabold text-[#F8F5EE] hover:bg-[#0F352A]"
          >
            <RefreshCw className={`h-4 w-4 text-[#C9A45C] ${loading ? 'animate-spin' : ''}`} />
            <span>Track</span>
          </button>
        </form>

        {error && (
          <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 p-3 text-xs font-semibold text-rose-700">
            {error}
          </div>
        )}
      </div>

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
                    <span className="font-bold">${Number(item.totalPrice).toFixed(2)}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-[#C9A45C]/30 bg-[#F8F5EE] dark:bg-[#111714] p-4 space-y-4">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#164B3B] dark:text-[#DFC180]">
                Order Total & Payment
              </h3>
              <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span>${Number(order.subtotal).toFixed(2)}</span>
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
                  <span>${Number(order.totalAmount).toFixed(2)}</span>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-xl bg-white dark:bg-[#18211D] px-3 py-2 border border-slate-200 dark:border-[#27352E] text-xs">
                <span className="font-medium text-slate-600 dark:text-slate-300">Payment:</span>
                <span
                  className={`rounded-full px-2.5 py-0.5 font-bold ${
                    order.paymentStatus === 'PAID'
                      ? 'bg-emerald-100 text-emerald-800'
                      : order.paymentStatus === 'PENDING'
                      ? 'bg-amber-100 text-amber-800'
                      : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {order.paymentStatus}
                </span>
              </div>

              {paymentMessage && (
                <div className="rounded-xl bg-white dark:bg-[#18211D] border border-[#C9A45C]/40 p-2.5 text-xs">
                  {paymentMessage}
                </div>
              )}

              {order.paymentStatus !== 'PAID' && order.status !== 'CANCELLED' && (
                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    onClick={handleInitiateSandboxPayment}
                    disabled={processingPayment}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#164B3B] py-2.5 text-xs font-extrabold text-[#F8F5EE] hover:bg-[#0F352A]"
                  >
                    <CreditCard className="h-4 w-4 text-[#C9A45C]" />
                    <span>Pay Online (Test Gateway)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRequestCounterPayment}
                    disabled={processingPayment}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#C9A45C]/50 bg-white dark:bg-[#18211D] py-2 text-xs font-bold hover:bg-[#F8F5EE]"
                  >
                    <span>Pay Cash / Card at Counter</span>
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
          <div className="max-h-[80vh] w-full max-w-md overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#18211D] p-6 shadow-2xl space-y-4 animate-sheet-up">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-6 w-6 text-[#164B3B] dark:text-[#C9A45C]" />
              <div>
                <h3 className="text-lg font-extrabold">{sandboxSession.provider} Checkout</h3>
                <p className="text-xs text-slate-500">Ref: {sandboxSession.transactionRef}</p>
              </div>
            </div>
            <p className="rounded-xl bg-[#F8F5EE] dark:bg-[#111714] p-3 text-xs text-slate-600 dark:text-slate-300 border border-[#C9A45C]/30">
              Online payments remain <strong>PENDING</strong> until confirmed by the payment provider.
            </p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => handleConfirmSandboxPayment('SUCCESS')}
                disabled={processingPayment}
                className="w-full rounded-xl bg-emerald-600 py-3 text-xs font-extrabold text-white hover:bg-emerald-700"
              >
                Authorize Test Payment (${Number(order?.totalAmount || 0).toFixed(2)})
              </button>
              <button
                type="button"
                onClick={() => handleConfirmSandboxPayment('FAILED')}
                disabled={processingPayment}
                className="w-full rounded-xl border border-rose-200 bg-rose-50 py-2.5 text-xs font-semibold text-rose-700"
              >
                Simulate Declined Payment
              </button>
              <button
                type="button"
                onClick={() => setSandboxSession(null)}
                className="w-full py-1.5 text-xs text-slate-500"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Recent Orders */}
      {historyOrders.length > 0 && (
        <div className="rounded-3xl border border-[#C9A45C]/30 bg-white dark:bg-[#18211D] p-5 sm:p-6 shadow-2xs">
          <h2 className="text-lg font-extrabold text-[#164B3B] dark:text-[#F8F5EE]">
            Your Recent Orders
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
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
                <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                  <span>{hist.trackingToken}</span>
                  <span className="font-extrabold text-[#164B3B] dark:text-[#DFC180]">
                    ${Number(hist.totalAmount).toFixed(2)}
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
