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
  { key: 'COMPLETED', label: 'Completed', icon: CheckCircle2 },
];

function normalizeStepIndex(status) {
  if (status === 'CONFIRMED') return 1;
  if (status === 'SERVED') return 3;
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
      <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xs">
        <h1 className="font-serif text-xl sm:text-2xl font-bold text-slate-900">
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
              className="w-full rounded-2xl border border-slate-200 py-2.5 pl-10 pr-4 text-sm font-semibold uppercase focus:border-violet-600 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-violet-600 px-6 py-2.5 text-sm font-bold text-white hover:bg-violet-700"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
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
        <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xs space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-serif text-xl font-bold text-slate-900">
                  {order.orderNumber}
                </span>
                <span className="rounded-full bg-violet-100 px-3 py-0.5 text-xs font-bold text-violet-800">
                  Ref: {order.trackingToken}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {new Date(order.createdAt).toLocaleString()} ·{' '}
                {order.orderType === 'DINE_IN'
                  ? `Table ${order.table?.tableNumber || ''}`
                  : 'Takeaway'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowReceipt(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-violet-50 hover:text-violet-700"
            >
              <Printer className="h-4 w-4" />
              <span>Receipt</span>
            </button>
          </div>

          {/* 5-Stage Kitchen Workflow Stepper */}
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
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-violet-600 transition-all duration-500 ease-out"
                  style={{
                    width: `${Math.max(0, ((currentStepIndex + 1) / ORDER_STEPS.length) * 100)}%`,
                  }}
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                {ORDER_STEPS.map((step, index) => {
                  const Icon = step.icon;
                  const isCompleted = index <= currentStepIndex;
                  const isCurrent = index === currentStepIndex;
                  return (
                    <div
                      key={step.key}
                      className={`flex flex-col items-center rounded-2xl border p-3.5 text-center transition-all duration-500 ease-out ${
                        isCurrent
                          ? 'scale-[1.02] border-violet-600 bg-violet-50 text-violet-950 ring-2 ring-violet-600/20 shadow-xs'
                          : isCompleted
                          ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                          : 'border-slate-100 bg-slate-50 text-slate-400'
                      }`}
                    >
                    <Icon
                      className={`h-5 w-5 ${
                        isCurrent
                          ? 'text-violet-600'
                          : isCompleted
                          ? 'text-emerald-600'
                          : 'text-slate-400'
                      }`}
                    />
                    <span className="mt-1.5 text-xs font-bold">{step.label}</span>
                  </div>
                );
              })}
              </div>
            </div>
          )}

          {/* Items & Summary */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Ordered Dishes
              </h3>
              <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200">
                {(order.items || []).map((item) => (
                  <div key={item.id} className="flex items-start justify-between p-3.5 text-xs">
                    <div>
                      <p className="font-bold text-slate-900">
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
                        <p className="italic text-violet-700">Note: {item.specialInstructions}</p>
                      )}
                    </div>
                    <span className="font-bold text-slate-900">
                      ${Number(item.totalPrice).toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Order Total & Payment
              </h3>
              <div className="space-y-1.5 text-xs text-slate-600">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span>${Number(order.subtotal).toFixed(2)}</span>
                </div>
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
                <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-extrabold text-slate-900">
                  <span>Total</span>
                  <span className="text-violet-700">${Number(order.totalAmount).toFixed(2)}</span>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-xl bg-white px-3 py-2 border border-slate-200 text-xs">
                <span className="font-medium text-slate-600">Payment:</span>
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
                <div className="rounded-xl bg-violet-50 border border-violet-200 p-2.5 text-xs text-violet-900">
                  {paymentMessage}
                </div>
              )}

              {order.paymentStatus !== 'PAID' && order.status !== 'CANCELLED' && (
                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    onClick={handleInitiateSandboxPayment}
                    disabled={processingPayment}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 py-2.5 text-xs font-bold text-white hover:bg-violet-700"
                  >
                    <CreditCard className="h-4 w-4" />
                    <span>Pay Online (Test Gateway)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleRequestCounterPayment}
                    disabled={processingPayment}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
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
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/55 p-0 sm:p-4 backdrop-blur-xs animate-backdrop-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSandboxSession(null);
          }}
        >
          <div className="max-h-[80vh] w-full max-w-md overflow-y-auto rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-2xl space-y-4 animate-sheet-up">
            <div className="flex items-center gap-2.5 text-slate-900">
              <ShieldCheck className="h-6 w-6 text-violet-600" />
              <div>
                <h3 className="font-serif text-lg font-bold">{sandboxSession.provider} Checkout</h3>
                <p className="text-xs text-slate-500">Ref: {sandboxSession.transactionRef}</p>
              </div>
            </div>
            <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600 border border-slate-200">
              Online payments remain <strong>PENDING</strong> until confirmed by the payment provider.
            </p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => handleConfirmSandboxPayment('SUCCESS')}
                disabled={processingPayment}
                className="w-full rounded-xl bg-emerald-600 py-3 text-xs font-bold text-white hover:bg-emerald-700"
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
        <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xs">
          <h2 className="font-serif text-lg font-bold text-slate-900">Your Recent Orders</h2>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {historyOrders.map((hist) => (
              <button
                key={hist.id}
                type="button"
                onClick={() => navigate(`/track/${hist.trackingToken}`)}
                className={`flex flex-col justify-between rounded-2xl border p-4 text-left transition ${
                  order?.id === hist.id
                    ? 'border-violet-600 bg-violet-50/50'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">{hist.orderNumber}</span>
                  <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-[10px] font-bold text-violet-800">
                    {hist.status}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                  <span>{hist.trackingToken}</span>
                  <span className="font-extrabold text-slate-900">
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
