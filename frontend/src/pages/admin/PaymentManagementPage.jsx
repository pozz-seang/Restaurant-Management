import React, { useState, useEffect } from 'react';
import {
  CreditCard,
  DollarSign,
  CheckCircle2,
  RotateCcw,
  Plus,
  X,
} from 'lucide-react';
import api from '../../services/api';
import { useToast } from '../../context/ToastContext';

export default function PaymentManagementPage() {
  const toast = useToast();
  const [payments, setPayments] = useState([]);
  const [unpaidOrders, setUnpaidOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('ALL');

  const [recordModalOpen, setRecordModalOpen] = useState(false);
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [notes, setNotes] = useState('');

  const [refundTarget, setRefundTarget] = useState(null);
  const [refundReason, setRefundReason] = useState('');
  const [refundAmount, setRefundAmount] = useState('');

  const fetchPaymentsData = async () => {
    setLoading(true);
    try {
      const [payRes, ordRes] = await Promise.all([
        api.get(`/payments?status=${statusFilter}`),
        api.get('/orders'),
      ]);
      setPayments(payRes.data.data || []);
      const allOrders = ordRes.data.data || [];
      setUnpaidOrders(
        allOrders.filter((o) => o.paymentStatus !== 'PAID' && o.status !== 'CANCELLED')
      );
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPaymentsData();
  }, [statusFilter]);

  const handleRecordCashierPayment = async (e) => {
    e.preventDefault();
    if (!selectedOrderId) return;
    try {
      await api.post('/payments', {
        orderId: selectedOrderId,
        paymentMethod,
        confirmImmediately: ['CASH', 'COUNTER', 'MANUAL', 'CARD', 'KHQR'].includes(paymentMethod),
        notes,
      });
      toast.success('Payment processed');
      setRecordModalOpen(false);
      setSelectedOrderId('');
      setNotes('');
      fetchPaymentsData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to record payment');
    }
  };

  const handleConfirmPending = async (payment) => {
    try {
      await api.post(`/payments/${payment.id}/confirm`, {
        outcome: 'SUCCESS',
        notes: 'Confirmed by Cashier/Admin',
      });
      toast.success('Payment confirmed');
      fetchPaymentsData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Confirmation failed');
    }
  };

  const handleRefundSubmit = async (e) => {
    e.preventDefault();
    if (!refundTarget || !refundReason.trim()) return;
    try {
      await api.post(`/payments/${refundTarget.id}/refund`, {
        refundAmount: Number(refundAmount),
        reason: refundReason.trim(),
      });
      toast.success('Refund issued');
      setRefundTarget(null);
      setRefundReason('');
      fetchPaymentsData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Refund failed');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-serif text-2xl font-bold text-slate-900">
            Payment & Cashier Management
          </h1>
          <p className="text-xs text-slate-500">
            Process cash, counter, manual, and sandbox online payments, verify transaction references, and issue refunds.
          </p>
        </div>

        <button
          onClick={() => {
            setSelectedOrderId(unpaidOrders[0]?.id || '');
            setRecordModalOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-amber-600"
        >
          <Plus className="h-4 w-4" />
          <span>Process Order Payment</span>
        </button>
      </div>

      {/* Filter Pills */}
      <div className="flex items-center gap-2">
        {['ALL', 'PAID', 'PENDING', 'REFUNDED', 'FAILED'].map((st) => (
          <button
            key={st}
            onClick={() => setStatusFilter(st)}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
              statusFilter === st
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {st}
          </button>
        ))}
      </div>

      {/* Payments Ledger Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="py-3.5 px-4">Transaction Ref</th>
                <th className="py-3.5 px-4">Order #</th>
                <th className="py-3.5 px-4">Method / Provider</th>
                <th className="py-3.5 px-4">Amount</th>
                <th className="py-3.5 px-4">Payment Status</th>
                <th className="py-3.5 px-4">Refund Status</th>
                <th className="py-3.5 px-4">Date</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    Loading payment records...
                  </td>
                </tr>
              ) : payments.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    No payment transactions found.
                  </td>
                </tr>
              ) : (
                payments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="py-3.5 px-4 font-mono font-semibold text-slate-900">
                      {p.transactionRef}
                    </td>
                    <td className="py-3.5 px-4 font-bold text-slate-800">
                      {p.order?.orderNumber || '-'}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className="font-semibold text-slate-900">{p.paymentMethod}</span>
                      <span className="block text-[10px] text-slate-500">
                        Provider: {p.provider}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-bold text-slate-900">
                      ${Number(p.amount).toFixed(2)}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          p.status === 'PAID'
                            ? 'bg-emerald-100 text-emerald-800'
                            : p.status === 'PENDING'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      {p.refundStatus !== 'NONE' ? (
                        <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
                          {p.refundStatus} (${Number(p.refundAmount).toFixed(2)})
                        </span>
                      ) : (
                        <span className="text-slate-400">NONE</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-slate-500">
                      {new Date(p.paidAt || p.createdAt).toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {p.status === 'PENDING' && (
                          <button
                            onClick={() => handleConfirmPending(p)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> Confirm Paid
                          </button>
                        )}
                        {p.status === 'PAID' && p.refundStatus === 'NONE' && (
                          <button
                            onClick={() => {
                              setRefundTarget(p);
                              setRefundAmount(String(p.amount));
                              setRefundReason('');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" /> Refund
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Record Payment Modal */}
      {recordModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs animate-backdrop-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setRecordModalOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl animate-modal-in">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="font-serif text-lg font-bold text-slate-900">
                Process Order Payment
              </h2>
              <button onClick={() => setRecordModalOpen(false)} className="text-slate-400">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleRecordCashierPayment} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Select Unpaid Order *
                </label>
                <select
                  required
                  value={selectedOrderId}
                  onChange={(e) => setSelectedOrderId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                >
                  <option value="">-- Select Order --</option>
                  {unpaidOrders.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.orderNumber} — {o.customerName} ($
                      {Number(o.totalAmount).toFixed(2)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">Payment Method</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                >
                  <option value="CASH">Cash Payment (Confirm Immediately)</option>
                  <option value="KHQR">Bakong KHQR (Confirm Immediately)</option>
                  <option value="CARD">Card POS (Confirm Immediately)</option>
                  <option value="COUNTER">Pay at Counter POS (Confirm Immediately)</option>
                  <option value="MANUAL">Manual Bank/Transfer Confirmation</option>
                  <option value="ONLINE_SANDBOX">Online Payment (Sandbox Pending Confirmation)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">Notes</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Receipt or terminal reference..."
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRecordModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-slate-900 px-5 py-2 text-xs font-semibold text-white hover:bg-amber-600"
                >
                  Process Payment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Refund Modal */}
      {refundTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs animate-backdrop-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setRefundTarget(null);
          }}
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl animate-modal-in">
            <h3 className="font-serif text-lg font-bold text-slate-900">
              Refund Payment {refundTarget.transactionRef}
            </h3>
            <form onSubmit={handleRefundSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Refund Amount (Max ${Number(refundTarget.amount).toFixed(2)})
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={refundAmount}
                  onChange={(e) => setRefundAmount(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">Refund Reason *</label>
                <textarea
                  required
                  rows={2}
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  placeholder="Reason for refund..."
                  className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-xs"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRefundTarget(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
                >
                  Issue Refund
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
