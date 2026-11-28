import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  DollarSign,
  ShoppingBag,
  Clock,
  Flame,
  CheckCircle2,
  UtensilsCrossed,
  Layers,
  Grid,
  TrendingUp,
  Calendar,
  ArrowUpRight,
  RefreshCw,
} from 'lucide-react';
import api from '../../services/api';
import { getSocket } from '../../services/socket';

export default function DashboardPage() {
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
    return () => {
      socket.off('order:new', handleRefresh);
      socket.off('order:updated', handleRefresh);
      socket.off('payment:updated', handleRefresh);
    };
  }, [startDate, endDate]);

  if (loading && !data) {
    return (
      <div className="py-16 text-center">
        <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-violet-200 border-t-violet-600" />
        <p className="mt-2 text-xs font-medium text-slate-500">Loading SRE KHMER dashboard...</p>
      </div>
    );
  }

  const summary = data?.summary || {};
  const chartData = data?.salesChart || [];
  const maxSales = Math.max(...chartData.map((d) => d.sales), 50);

  const kpiCards = [
    {
      label: 'Orders Today',
      value: summary.ordersToday ?? 0,
      sub: `Total all-time: ${summary.totalOrders || 0}`,
      icon: ShoppingBag,
      color: 'bg-violet-50 text-violet-700 border-violet-200',
    },
    {
      label: 'Pending Orders',
      value: summary.pendingOrders ?? 0,
      sub: 'New & accepted queue',
      icon: Clock,
      color: 'bg-amber-50 text-amber-700 border-amber-200',
    },
    {
      label: 'Preparing Orders',
      value: summary.preparingOrders ?? 0,
      sub: `Ready: ${summary.readyOrders ?? 0}`,
      icon: Flame,
      color: 'bg-orange-50 text-orange-700 border-orange-200',
    },
    {
      label: 'Completed Orders',
      value: summary.completedOrders ?? 0,
      sub: `Cancelled: ${summary.cancelledOrders ?? 0}`,
      icon: CheckCircle2,
      color: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    },
    {
      label: 'Sales Today',
      value: `$${Number(summary.salesToday || 0).toFixed(2)}`,
      sub: `Total revenue: $${Number(summary.totalSales || 0).toFixed(2)}`,
      icon: DollarSign,
      color: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    },
    {
      label: 'Total Products',
      value: summary.totalMenuItems ?? 0,
      sub: 'Menu items available',
      icon: UtensilsCrossed,
      color: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    },
    {
      label: 'Total Categories',
      value: summary.totalCategories ?? 0,
      sub: 'Menu sections',
      icon: Layers,
      color: 'bg-purple-50 text-purple-700 border-purple-200',
    },
    {
      label: 'Active Tables',
      value: `${summary.activeTables ?? 0} / ${summary.enabledTables ?? summary.totalTables ?? 0}`,
      sub: 'Occupied or reserved now',
      icon: Grid,
      color: 'bg-slate-100 text-slate-800 border-slate-200',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header & Date Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-serif text-2xl font-bold text-slate-900">SRE KHMER Overview</h1>
          <p className="text-xs text-slate-500">
            Live daily performance, kitchen workload, and table occupancy.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
            <Calendar className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="text-xs text-slate-700 focus:outline-none w-28"
            />
            <span className="text-slate-400">-</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="text-xs text-slate-700 focus:outline-none w-28"
            />
          </div>
          {(startDate || endDate) && (
            <button
              type="button"
              onClick={() => {
                setStartDate('');
                setEndDate('');
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600"
            >
              Reset
            </button>
          )}
          <button
            type="button"
            onClick={fetchDashboard}
            className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-violet-700"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* 8 KPI Cards (2-col on mobile, 4-col on desktop) */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xs"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  {card.label}
                </p>
                <div className={`rounded-xl border p-2 ${card.color}`}>
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-3">
                <p className="text-xl sm:text-2xl font-extrabold text-slate-900">{card.value}</p>
                <p className="mt-0.5 text-[11px] text-slate-500 truncate">{card.sub}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Charts & Best Sellers */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xs">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-serif text-lg font-bold text-slate-900">7-Day Sales Trend</h2>
              <p className="text-xs text-slate-500">Daily revenue and order counts</p>
            </div>
            <TrendingUp className="h-5 w-5 text-violet-600" />
          </div>

          <div className="mt-6 flex h-52 items-end gap-2 sm:gap-3 border-b border-slate-100 pb-2 pt-6">
            {chartData.map((d) => {
              const heightPct = Math.max(8, Math.round((d.sales / maxSales) * 100));
              return (
                <div key={d.date} className="flex flex-1 flex-col items-center gap-1.5 min-w-0">
                  <span className="text-[10px] sm:text-[11px] font-bold text-slate-700">
                    ${Number(d.sales).toFixed(0)}
                  </span>
                  <div className="relative flex w-full justify-center items-end h-32 bg-slate-50 rounded-t-xl overflow-hidden">
                    <div
                      style={{ height: `${heightPct}%` }}
                      className="w-full max-w-10 rounded-t-xl bg-gradient-to-t from-violet-700 to-violet-400 transition-all duration-300"
                    />
                  </div>
                  <div className="text-center">
                    <p className="text-[10px] font-semibold text-slate-700">{d.date.slice(5)}</p>
                    <p className="text-[9px] text-slate-400">{d.orders} ord</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xs">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-lg font-bold text-slate-900">Best-Selling Dishes</h2>
            <Link
              to="/admin/reports"
              className="inline-flex items-center gap-1 text-xs font-bold text-violet-600 hover:text-violet-700"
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
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 p-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-violet-600 text-xs font-bold text-white">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-slate-900">{item.name}</p>
                      <p className="text-[11px] text-slate-500">{item.categoryName}</p>
                    </div>
                  </div>
                  <div className="text-right shrink-0 pl-2">
                    <p className="text-xs font-bold text-slate-900">${item.revenue.toFixed(2)}</p>
                    <p className="text-[11px] text-emerald-700 font-semibold">
                      {item.quantitySold} sold
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Recent Orders (Mobile Card List + Desktop Table) */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xs">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-serif text-lg font-bold text-slate-900">Recent Orders</h2>
            <p className="text-xs text-slate-500">Latest table & takeaway orders</p>
          </div>
          <Link
            to="/admin/orders"
            className="rounded-xl bg-violet-50 px-3.5 py-2 text-xs font-bold text-violet-700 hover:bg-violet-100"
          >
            View All
          </Link>
        </div>

        {/* Mobile Cards */}
        <div className="space-y-3 md:hidden">
          {(data?.recentOrders || []).map((ord) => (
            <div key={ord.id} className="rounded-xl border border-slate-200 p-3.5 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">{ord.orderNumber}</span>
                <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-[10px] font-bold text-violet-800">
                  {ord.status}
                </span>
              </div>
              <div className="flex items-center justify-between text-slate-600">
                <span>
                  {ord.orderType === 'DINE_IN'
                    ? `Table ${ord.table?.tableNumber || '-'}`
                    : 'Takeaway'}{' '}
                  · {ord.customerName || 'Guest'}
                </span>
                <span className="font-extrabold text-slate-900">
                  ${Number(ord.totalAmount).toFixed(2)}
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="pb-3 pr-4">Order #</th>
                <th className="pb-3 px-4">Table / Type</th>
                <th className="pb-3 px-4">Customer</th>
                <th className="pb-3 px-4">Status</th>
                <th className="pb-3 px-4">Payment</th>
                <th className="pb-3 px-4">Total</th>
                <th className="pb-3 pl-4">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.recentOrders || []).map((ord) => (
                <tr key={ord.id} className="hover:bg-slate-50">
                  <td className="py-3 pr-4 font-bold text-slate-900">{ord.orderNumber}</td>
                  <td className="py-3 px-4">
                    {ord.orderType === 'DINE_IN'
                      ? `Table ${ord.table?.tableNumber || '-'}`
                      : 'Takeaway'}
                  </td>
                  <td className="py-3 px-4">{ord.customerName || 'Guest'}</td>
                  <td className="py-3 px-4">
                    <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-[11px] font-bold text-violet-800">
                      {ord.status}
                    </span>
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        ord.paymentStatus === 'PAID'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {ord.paymentStatus}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-bold text-slate-900">
                    ${Number(ord.totalAmount).toFixed(2)}
                  </td>
                  <td className="py-3 pl-4 text-slate-500">
                    {new Date(ord.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
