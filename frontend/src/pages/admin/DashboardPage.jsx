import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  DollarSign,
  ShoppingBag,
  Clock,
  Flame,
  CheckCircle2,
  UtensilsCrossed,
  Grid,
  TrendingUp,
  Calendar,
  ArrowUpRight,
  RefreshCw,
  CalendarCheck,
} from 'lucide-react';
import api from '../../services/api';
import { getSocket } from '../../services/socket';
import { useAuth } from '../../context/AuthContext';
import { formatPhnomPenhTime } from '../../utils/datetime';
import { getOrderOriginMeta } from '../../utils/orderOrigin';

export default function DashboardPage() {
  const { user } = useAuth();
  const isCashier = user?.role === 'CASHIER';
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const fetchDashboard = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);
      const res = await api.get(`/reports/dashboard?${params.toString()}`);
      setData(res.data.data);
    } catch (err) {
      console.error('Failed to load dashboard:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboard();
    const socket = getSocket();
    const handleRefresh = () => fetchDashboard();
    socket.on('order:new', handleRefresh);
    socket.on('order:updated', handleRefresh);
    socket.on('payment:updated', handleRefresh);
    socket.on('reservation:new', handleRefresh);
    socket.on('reservation:updated', handleRefresh);
    socket.on('table:updated', handleRefresh);
    return () => {
      socket.off('order:new', handleRefresh);
      socket.off('order:updated', handleRefresh);
      socket.off('payment:updated', handleRefresh);
      socket.off('reservation:new', handleRefresh);
      socket.off('reservation:updated', handleRefresh);
      socket.off('table:updated', handleRefresh);
    };
  }, [startDate, endDate]);

  if (loading && !data) {
    return (
      <div className="py-16 text-center">
        <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-[#C9A45C]/30 border-t-[#164B3B]" />
        <p className="mt-2 text-xs font-medium text-slate-500">Loading SRE KHMER dashboard...</p>
      </div>
    );
  }

  const summary = data?.summary || {};
  const isCashierScope = isCashier || data?.roleScope === 'CASHIER';
  const chartData = data?.salesChart || [];
  const maxSales = Math.max(...chartData.map((d) => d.sales), 50);
  const rangeLabel =
    startDate || endDate
      ? `Range: ${startDate || '...'} to ${endDate || '...'}`
      : 'All-Time';

  const kpiCards = isCashierScope
    ? [
        {
          label: "Today's Settled Revenue",
          value: `$${Number(summary.salesToday || 0).toFixed(2)}`,
          sub: `Billed today: $${Number(summary.billedToday || 0).toFixed(2)} · Today (UTC+7)`,
          icon: DollarSign,
          color:
            'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
        },
        {
          label: "Today's Orders",
          value: summary.ordersToday ?? 0,
          sub: `Open unpaid bills: ${summary.unpaidOrdersCount ?? 0} · Today (UTC+7)`,
          icon: ShoppingBag,
          color:
            'bg-[#F8F5EE] text-[#164B3B] border-[#C9A45C]/40 dark:bg-[#164B3B]/30 dark:text-[#DFC180]',
        },
        {
          label: "Today's Reservations",
          value: summary.reservationsToday ?? 0,
          sub: 'Confirmed & seated today (UTC+7)',
          icon: CalendarCheck,
          color:
            'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
        },
        {
          label: 'Available Tables',
          value: `${summary.availableTables ?? 0} / ${summary.enabledTables ?? summary.totalTables ?? 0}`,
          sub: 'Active tables ready for walk-ins',
          icon: Grid,
          color:
            'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
        },
        {
          label: 'Occupied Tables',
          value: summary.occupiedTables ?? 0,
          sub: `Reserved now: ${summary.reservedTables ?? 0}`,
          icon: UtensilsCrossed,
          color:
            'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800',
        },
        {
          label: 'Pending Kitchen Orders',
          value:
            summary.pendingKitchenOrders ??
            (summary.pendingOrders || 0) + (summary.preparingOrders || 0),
          sub: `New: ${summary.newOrders ?? 0} · Accepted: ${summary.acceptedOrders ?? 0} · Prep: ${summary.preparingOrders ?? 0}`,
          icon: Flame,
          color:
            'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800',
        },
        {
          label: 'Ready / Served',
          value: summary.readyOrders ?? 0,
          sub: 'Awaiting table service or settlement',
          icon: Clock,
          color:
            'bg-[#F8F5EE] text-[#A6833E] border-[#C9A45C]/40 dark:bg-[#111714] dark:text-[#DFC180]',
        },
      ]
    : [
        {
          label: "Today's Settled Revenue",
          value: `$${Number(summary.salesToday || 0).toFixed(2)}`,
          sub: `${rangeLabel}: $${Number(summary.totalSales || 0).toFixed(2)} · Today (UTC+7)`,
          icon: DollarSign,
          color:
            'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
        },
        {
          label: "Today's Orders",
          value: summary.ordersToday ?? 0,
          sub: `${rangeLabel}: ${summary.totalOrders || 0} orders · Today (UTC+7)`,
          icon: ShoppingBag,
          color:
            'bg-[#F8F5EE] text-[#164B3B] border-[#C9A45C]/40 dark:bg-[#164B3B]/30 dark:text-[#DFC180]',
        },
        {
          label: "Today's Reservations",
          value: summary.reservationsToday ?? 0,
          sub: 'Confirmed & seated today (UTC+7)',
          icon: CalendarCheck,
          color:
            'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
        },
        {
          label: 'Available Tables',
          value: `${summary.availableTables ?? 0} / ${summary.enabledTables ?? summary.totalTables ?? 0}`,
          sub: 'Active tables ready for walk-ins',
          icon: Grid,
          color:
            'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
        },
        {
          label: 'Occupied Tables',
          value: summary.occupiedTables ?? 0,
          sub: `Reserved now: ${summary.reservedTables ?? 0}`,
          icon: UtensilsCrossed,
          color:
            'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800',
        },
        {
          label: 'Pending Kitchen Orders',
          value:
            summary.pendingKitchenOrders ??
            (summary.pendingOrders || 0) + (summary.preparingOrders || 0),
          sub: `New: ${summary.newOrders ?? 0} · Accepted: ${summary.acceptedOrders ?? 0} · Prep: ${summary.preparingOrders ?? 0}`,
          icon: Flame,
          color:
            'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800',
        },
        {
          label: 'Ready / Served',
          value: summary.readyOrders ?? 0,
          sub: `${rangeLabel} completed: ${summary.completedOrders ?? 0}`,
          icon: Clock,
          color:
            'bg-[#F8F5EE] text-[#A6833E] border-[#C9A45C]/40 dark:bg-[#111714] dark:text-[#DFC180]',
        },
        {
          label: 'Menu Products',
          value: summary.totalMenuItems ?? 0,
          sub: `Across ${summary.totalCategories ?? 0} categories (Catalog)`,
          icon: CheckCircle2,
          color:
            'bg-slate-100 text-[#164B3B] border-slate-200 dark:bg-[#111714] dark:text-[#F8F5EE] dark:border-[#27352E]',
        },
      ];

  return (
    <div className="space-y-6">
      {/* Header & Date Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-[#164B3B] dark:text-[#F8F5EE]">
            {isCashierScope ? 'SRE KHMER Cashier Shift Overview' : 'SRE KHMER Overview'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isCashierScope
              ? 'Live shift revenue, open bills, kitchen queue, and table status in Phnom Penh time (UTC+7).'
              : 'Live daily settled revenue, reservations, kitchen workload, and table occupancy (Asia/Phnom_Penh, UTC+7).'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isCashierScope && (
            <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-200">
              <Calendar className="h-3.5 w-3.5 text-[#C9A45C] shrink-0" />
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-28 bg-transparent text-xs focus:outline-none"
              />
              <span className="text-slate-400">-</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-28 bg-transparent text-xs focus:outline-none"
              />
            </div>
          )}
          {!isCashierScope && (startDate || endDate) && (
            <button
              type="button"
              onClick={() => {
                setStartDate('');
                setEndDate('');
              }}
              className="rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
            >
              Reset
            </button>
          )}
          <button
            type="button"
            onClick={fetchDashboard}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#164B3B] px-3.5 py-2 text-xs font-extrabold text-[#F8F5EE] hover:bg-[#0F352A]"
          >
            <RefreshCw className="h-3.5 w-3.5 text-[#C9A45C]" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="flex flex-col justify-between rounded-2xl border border-[#C9A45C]/25 bg-white dark:bg-[#18211D] p-4 sm:p-5 shadow-2xs"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {card.label}
                </p>
                <div className={`rounded-xl border p-2 ${card.color}`}>
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-3">
                <p className="text-xl sm:text-2xl font-extrabold text-[#164B3B] dark:text-[#F8F5EE]">
                  {card.value}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {card.sub}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Charts & Best Sellers (Admin / Super Admin only) */}
      {!isCashierScope && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 rounded-2xl border border-[#C9A45C]/25 bg-white dark:bg-[#18211D] p-5 sm:p-6 shadow-2xs">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-extrabold text-[#164B3B] dark:text-[#F8F5EE]">
                  Last 7 Days Sales Overview
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Exact daily revenue and order volume (Asia/Phnom_Penh, UTC+7)
                </p>
              </div>
              <TrendingUp className="h-5 w-5 text-[#C9A45C]" />
            </div>

            <div className="mt-6 flex h-52 items-end gap-2 sm:gap-3 border-b border-slate-100 dark:border-[#27352E] pb-2 pt-6">
              {chartData.map((d) => {
                const heightPct = Math.max(8, Math.round((d.sales / maxSales) * 100));
                const formattedSales = Number(d.sales || 0).toFixed(2);
                return (
                  <div
                    key={d.date}
                    title={`${d.date} (UTC+7): $${formattedSales} (${d.orders} orders)`}
                    className="flex flex-1 flex-col items-center gap-1.5 min-w-0"
                  >
                    <span className="text-[10px] sm:text-[11px] font-bold text-[#164B3B] dark:text-[#DFC180] truncate max-w-full">
                      ${formattedSales}
                    </span>
                    <div className="relative flex w-full justify-center items-end h-32 bg-[#F8F5EE] dark:bg-[#111714] rounded-t-xl overflow-hidden">
                      <div
                        style={{ height: `${heightPct}%` }}
                        className="w-full max-w-10 rounded-t-xl bg-gradient-to-t from-[#164B3B] to-[#C9A45C] transition-all duration-300"
                      />
                    </div>
                    <div className="text-center">
                      <p className="text-[10px] font-semibold text-slate-700 dark:text-slate-300">
                        {d.date.slice(5)}
                      </p>
                      <p className="text-[9px] text-slate-400">{d.orders} ord</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-[#C9A45C]/25 bg-white dark:bg-[#18211D] p-5 sm:p-6 shadow-2xs">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-[#164B3B] dark:text-[#F8F5EE]">
                Popular Products
              </h2>
              <Link
                to="/admin/reports"
                className="inline-flex items-center gap-1 text-xs font-bold text-[#A6833E] dark:text-[#DFC180] hover:underline"
              >
                <span>Reports</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="mt-4 space-y-2.5">
            {(data?.popularItems || []).length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">No item sales yet</p>
            ) : (
              data.popularItems.map((item, idx) => (
                <div
                  key={item.menuItemId}
                  className="flex items-center justify-between rounded-xl border border-slate-100 dark:border-[#27352E] bg-[#F8F5EE]/70 dark:bg-[#111714] p-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#164B3B] text-xs font-bold text-[#DFC180]">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold">{item.name}</p>
                      <p className="text-[11px] text-slate-500">{item.categoryName}</p>
                    </div>
                  </div>
                  <div className="text-right shrink-0 pl-2">
                    <p className="text-xs font-bold">${item.revenue.toFixed(2)}</p>
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                      {item.quantitySold} sold
                    </p>
                  </div>
                </div>
              ))
            )}
            </div>
          </div>
        </div>
      )}

      {/* Recent Orders */}
      <div className="rounded-2xl border border-[#C9A45C]/25 bg-white dark:bg-[#18211D] p-5 sm:p-6 shadow-2xs">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-lg font-extrabold text-[#164B3B] dark:text-[#F8F5EE]">
              Recent Orders
            </h2>
            <p className="text-xs text-slate-500">Latest table, takeaway & delivery orders</p>
          </div>
          <Link
            to="/admin/orders"
            className="rounded-xl bg-[#F8F5EE] dark:bg-[#111714] px-3.5 py-2 text-xs font-extrabold text-[#164B3B] dark:text-[#DFC180] hover:bg-[#C9A45C]/20"
          >
            View All
          </Link>
        </div>

        <div className="space-y-3 md:hidden">
          {(data?.recentOrders || []).map((ord) => {
            const originMeta = getOrderOriginMeta(ord);
            return (
              <div
                key={ord.id}
                className="rounded-xl border border-slate-200 dark:border-[#27352E] p-3.5 text-xs space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-[#F8F5EE]">
                    {ord.orderNumber}
                  </span>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${originMeta.className}`}>
                    {originMeta.label}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                  <span>
                    {ord.orderType === 'DINE_IN'
                      ? `Table ${ord.table?.tableNumber || '-'}`
                      : ord.orderType}{' '}
                    · {ord.customerName || 'Guest'}
                  </span>
                  <span className="font-extrabold text-[#164B3B] dark:text-[#DFC180]">
                    ${Number(ord.totalAmount).toFixed(2)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-[#27352E] text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="pb-3 pr-4">Order #</th>
                <th className="pb-3 px-4">Origin / Table</th>
                <th className="pb-3 px-4">Customer</th>
                <th className="pb-3 px-4">Status</th>
                <th className="pb-3 px-4">Payment</th>
                <th className="pb-3 px-4">Total</th>
                <th className="pb-3 pl-4">Time (UTC+7)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-[#27352E]">
              {(data?.recentOrders || []).map((ord) => {
                const originMeta = getOrderOriginMeta(ord);
                return (
                  <tr key={ord.id} className="hover:bg-[#F8F5EE]/50 dark:hover:bg-white/5">
                    <td className="py-3 pr-4 font-bold">{ord.orderNumber}</td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span>
                          {ord.orderType === 'DINE_IN'
                            ? `Table ${ord.table?.tableNumber || '-'}`
                            : ord.orderType}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${originMeta.className}`}
                        >
                          {originMeta.label}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4">{ord.customerName || 'Guest'}</td>
                    <td className="py-3 px-4">
                      <span className="rounded-full bg-[#F8F5EE] dark:bg-[#111714] px-2.5 py-0.5 text-[11px] font-bold text-[#164B3B] dark:text-[#DFC180]">
                        {ord.status}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          ord.paymentStatus === 'PAID'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        }`}
                      >
                        {ord.paymentStatus}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-bold">${Number(ord.totalAmount).toFixed(2)}</td>
                    <td className="py-3 pl-4 text-slate-500 dark:text-slate-400">
                      {formatPhnomPenhTime(ord.createdAt)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
