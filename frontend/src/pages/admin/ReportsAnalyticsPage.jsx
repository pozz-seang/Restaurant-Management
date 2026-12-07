import React, { useState, useEffect } from 'react';
import {
  FileText,
  Download,
  Printer,
  Calendar,
  BarChart3,
  PieChart,
  TrendingUp,
} from 'lucide-react';
import api, { API_BASE_URL } from '../../services/api';

export default function ReportsAnalyticsPage() {
  const [period, setPeriod] = useState('daily');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [salesReport, setSalesReport] = useState(null);
  const [popularItems, setPopularItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchReports = async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ period });
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);

      const [salesRes, popRes] = await Promise.all([
        api.get(`/reports/sales?${params.toString()}`),
        api.get(`/reports/popular-items?${params.toString()}`),
      ]);

      setSalesReport(salesRes.data.data);
      setPopularItems(popRes.data.data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReports();
  }, [period, startDate, endDate]);

  const handleExportPdf = async () => {
    try {
      const params = new URLSearchParams();
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);
      const res = await api.get(`/reports/export/pdf?${params.toString()}`, {
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `sales-report-${period}.pdf`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch {
      alert('Failed to export PDF report');
    }
  };

  const handleExportExcel = async () => {
    try {
      const params = new URLSearchParams();
      if (startDate) params.set('startDate', startDate);
      if (endDate) params.set('endDate', endDate);
      const res = await api.get(`/reports/export/excel?${params.toString()}`, {
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'text/csv' }));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `sales-report-${period}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch {
      alert('Failed to export Excel CSV report');
    }
  };

  const overview = salesReport?.overview || {};
  const timeSeries = salesReport?.timeSeries || [];
  const categorySales = salesReport?.categorySales || [];
  const paymentMethods = salesReport?.paymentMethods || [];
  const cancelledOrders = salesReport?.cancelledOrders || [];

  return (
    <div className="space-y-6">
      {/* Header & Export Actions */}
      <div className="no-print flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-serif text-2xl font-bold text-[#164B3B] dark:text-[#F8F5EE]">
            Financial Reports & Analytics
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Daily, weekly, monthly, and annual sales breakdowns, best-selling dishes, and exportable statements (UTC+7).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <FileText className="h-4 w-4 text-rose-600" />
            <span>Export PDF</span>
          </button>
          <button
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-4 w-4 text-emerald-600" />
            <span>Export Excel (CSV)</span>
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <Printer className="h-4 w-4" />
            <span>Print Report</span>
          </button>
        </div>
      </div>

      {/* Period & Date Filters */}
      <div className="no-print flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="flex items-center gap-2">
          {[
            { id: 'daily', label: 'Daily Sales' },
            { id: 'weekly', label: 'Weekly Sales' },
            { id: 'monthly', label: 'Monthly Sales' },
            { id: 'annual', label: 'Annual Sales' },
          ].map((p) => (
            <button
              key={p.id}
              onClick={() => setPeriod(p.id)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                period === p.id
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <Calendar className="h-4 w-4 text-slate-400" />
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="rounded-lg border border-slate-200 px-2.5 py-1.5"
          />
          <span>to</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="rounded-lg border border-slate-200 px-2.5 py-1.5"
          />
        </div>
      </div>

      {/* Executive Summary Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-bold uppercase text-slate-500">Gross Revenue</p>
          <p className="mt-1 text-xl font-bold text-slate-900">
            ${Number(overview.totalRevenue || 0).toFixed(2)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-bold uppercase text-slate-500">Net Subtotal</p>
          <p className="mt-1 text-xl font-bold text-slate-900">
            ${Number(overview.totalSubtotal || 0).toFixed(2)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-bold uppercase text-slate-500">Tax & Service</p>
          <p className="mt-1 text-xl font-bold text-slate-900">
            ${Number((overview.totalTax || 0) + (overview.totalServiceCharge || 0)).toFixed(2)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-bold uppercase text-slate-500">Avg Order Value</p>
          <p className="mt-1 text-xl font-bold text-emerald-700">
            ${Number(overview.averageOrderValue || 0).toFixed(2)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-bold uppercase text-slate-500">Cancelled Orders</p>
          <p className="mt-1 text-xl font-bold text-rose-600">
            {overview.cancelledOrdersCount || 0}
          </p>
        </div>
      </div>

      {/* Period Breakdown & Category Sales */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
          <h2 className="font-serif text-lg font-bold text-slate-900 capitalize">
            {period} Revenue Breakdown
          </h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                <tr>
                  <th className="pb-2">Period</th>
                  <th className="pb-2">Orders</th>
                  <th className="pb-2">Subtotal</th>
                  <th className="pb-2">Tax & Service</th>
                  <th className="pb-2 text-right">Total Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {timeSeries.map((row) => (
                  <tr key={row.period}>
                    <td className="py-2.5 font-semibold">{row.period}</td>
                    <td className="py-2.5">{row.ordersCount}</td>
                    <td className="py-2.5">${row.subtotal.toFixed(2)}</td>
                    <td className="py-2.5">${(row.tax + row.serviceCharge).toFixed(2)}</td>
                    <td className="py-2.5 text-right font-bold text-slate-900">
                      ${row.revenue.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Category Sales & Payment Methods */}
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
            <h2 className="font-serif text-lg font-bold text-slate-900">Sales by Category</h2>
            <div className="mt-4 space-y-3">
              {categorySales.map((cat) => (
                <div key={cat.category} className="flex items-center justify-between text-xs">
                  <div>
                    <span className="font-bold text-slate-900">{cat.category}</span>
                    <span className="ml-2 text-slate-500">({cat.quantitySold} items sold)</span>
                  </div>
                  <span className="font-bold text-slate-900">${cat.revenue.toFixed(2)}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
            <h2 className="font-serif text-lg font-bold text-slate-900">Payment Methods</h2>
            <div className="mt-4 space-y-2.5">
              {paymentMethods.map((pm) => (
                <div key={pm.paymentMethod} className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-800">
                    {pm.paymentMethod} ({pm.count} txns)
                  </span>
                  <span className="font-bold text-emerald-700">
                    ${pm.totalAmount.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Best-Selling Food Items Ranking */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
        <h2 className="font-serif text-lg font-bold text-slate-900">
          Best-Selling Menu Items Performance
        </h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
              <tr>
                <th className="pb-2">Rank</th>
                <th className="pb-2">Dish Name</th>
                <th className="pb-2">Category</th>
                <th className="pb-2">Unit Price</th>
                <th className="pb-2">Quantity Sold</th>
                <th className="pb-2 text-right">Total Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {popularItems.map((item, idx) => (
                <tr key={item.menuItemId}>
                  <td className="py-2.5 font-bold text-amber-700">#{idx + 1}</td>
                  <td className="py-2.5 font-bold text-slate-900">{item.name}</td>
                  <td className="py-2.5 text-slate-500">{item.category}</td>
                  <td className="py-2.5">${Number(item.unitPrice).toFixed(2)}</td>
                  <td className="py-2.5 font-semibold">{item.quantitySold}</td>
                  <td className="py-2.5 text-right font-bold text-slate-900">
                    ${Number(item.totalRevenue).toFixed(2)}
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
