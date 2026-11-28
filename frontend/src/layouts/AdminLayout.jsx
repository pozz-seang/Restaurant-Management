import React, { useState, useEffect } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  UtensilsCrossed,
  Layers,
  QrCode,
  Grid,
  ChefHat,
  ClipboardList,
  CreditCard,
  BarChart3,
  Settings,
  Users,
  LogOut,
  Menu,
  X,
  Bell,
  ExternalLink,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import { getSocket } from '../services/socket';
import { PLACEHOLDER_ASSETS, RESTAURANT_BRAND } from '../config/assets';

export default function AdminLayout() {
  const { user, logout, hasRole } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [notifOpen, setNotifOpen] = useState(false);

  const isKitchenOnly = user?.role === 'KITCHEN';

  const fetchNotifications = async () => {
    try {
      const res = await api.get('/notifications');
      setNotifications(res.data.data || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    fetchNotifications();
    const socket = getSocket();
    if (user?.role) {
      socket.emit('join:role', user.role);
    }

    const handleNewOrder = (order) => {
      setNotifications((prev) => [
        {
          id: `live-${Date.now()}`,
          title: `New Order #${order.orderNumber}`,
          message: `${order.table ? `Table ${order.table.tableNumber}` : 'Takeaway'} - $${Number(
            order.totalAmount
          ).toFixed(2)}`,
          isRead: false,
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
    };

    const handleOrderReady = (order) => {
      setNotifications((prev) => [
        {
          id: `ready-${Date.now()}`,
          title: `Order Ready: #${order.orderNumber}`,
          message: `${
            order.table ? `Table ${order.table.tableNumber}` : 'Takeaway'
          } is ready for service.`,
          isRead: false,
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
    };

    socket.on('order:new', handleNewOrder);
    socket.on('order:ready', handleOrderReady);

    return () => {
      socket.off('order:new', handleNewOrder);
      socket.off('order:ready', handleOrderReady);
    };
  }, [user?.role]);

  const handleMarkAllRead = async () => {
    try {
      await api.put('/notifications/read-all');
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch {
      // ignore
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const navItems = [
    {
      to: '/admin/dashboard',
      label: 'Overview',
      icon: LayoutDashboard,
      roles: ['SUPER_ADMIN', 'ADMIN', 'CASHIER'],
    },
    {
      to: '/admin/kitchen',
      label: 'Kitchen Dashboard',
      icon: ChefHat,
      roles: ['SUPER_ADMIN', 'ADMIN', 'KITCHEN'],
    },
    {
      to: '/admin/orders',
      label: 'Orders',
      icon: ClipboardList,
      roles: ['SUPER_ADMIN', 'ADMIN', 'CASHIER'],
    },
    {
      to: '/admin/menu',
      label: 'Products & Menu',
      icon: UtensilsCrossed,
      roles: ['SUPER_ADMIN', 'ADMIN'],
    },
    {
      to: '/admin/categories',
      label: 'Categories',
      icon: Layers,
      roles: ['SUPER_ADMIN', 'ADMIN'],
    },
    {
      to: '/admin/tables',
      label: 'Tables',
      icon: Grid,
      roles: ['SUPER_ADMIN', 'ADMIN', 'CASHIER'],
    },
    {
      to: '/admin/qr-codes',
      label: 'QR Code Generator',
      icon: QrCode,
      roles: ['SUPER_ADMIN', 'ADMIN', 'CASHIER'],
    },
    {
      to: '/admin/payments',
      label: 'Payments',
      icon: CreditCard,
      roles: ['SUPER_ADMIN', 'ADMIN', 'CASHIER'],
    },
    {
      to: '/admin/staff',
      label: 'Staff Management',
      icon: Users,
      roles: ['SUPER_ADMIN', 'ADMIN'],
    },
    {
      to: '/admin/reports',
      label: 'Reports',
      icon: BarChart3,
      roles: ['SUPER_ADMIN', 'ADMIN'],
    },
    {
      to: '/admin/settings',
      label: 'Settings',
      icon: Settings,
      roles: ['SUPER_ADMIN', 'ADMIN'],
    },
  ].filter((item) => hasRole(...item.roles));

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="flex min-h-screen bg-[#faf8f3]">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#0d1630]/60 backdrop-blur-xs lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Royal Angkor Navy Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-[#152246] text-slate-100 border-r border-[#e5a91b]/20 transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="khmer-gold-trim h-1 w-full" />

        <div className="flex h-20 items-center justify-between border-b border-white/10 px-4">
          <Link
            to={isKitchenOnly ? '/admin/kitchen' : '/admin/dashboard'}
            className="flex items-center gap-3 min-w-0"
          >
            <div className="rounded-full p-0.5 bg-gradient-to-tr from-[#b88310] via-[#f4c44e] to-[#e5a91b] shrink-0">
              <img
                src={PLACEHOLDER_ASSETS.logo}
                alt={RESTAURANT_BRAND.name}
                className="h-11 w-11 rounded-full object-cover bg-[#152246]"
              />
            </div>
            <div className="min-w-0">
              <span className="font-khmer-moul block text-sm text-[#f4c44e] leading-tight">
                {RESTAURANT_BRAND.khmerName}
              </span>
              <span className="font-brand-serif block truncate text-sm font-extrabold tracking-wider text-white">
                {RESTAURANT_BRAND.name}
              </span>
              <span className="block text-[9px] font-bold uppercase tracking-widest text-slate-300">
                {isKitchenOnly ? 'Kitchen Station' : 'Admin Portal'}
              </span>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-1 text-slate-300 hover:bg-white/10 lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-bold transition ${
                    isActive
                      ? 'bg-[#e5a91b] text-[#152246] font-extrabold shadow-md'
                      : 'text-slate-200 hover:bg-white/10 hover:text-[#f4c44e]'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-4 space-y-3">
          {!isKitchenOnly && (
            <Link
              to="/menu"
              className="flex items-center justify-between rounded-xl bg-white/10 px-3.5 py-2.5 text-xs font-bold text-white hover:bg-white/15"
            >
              <span>View Customer Menu</span>
              <ExternalLink className="h-3.5 w-3.5 text-[#f4c44e]" />
            </Link>
          )}

          <div className="flex items-center justify-between pt-1">
            <div className="min-w-0">
              <p className="truncate text-xs font-extrabold text-white">{user?.fullName}</p>
              <p className="truncate text-[11px] font-bold text-[#f4c44e]">
                {user?.roleDisplayName || user?.role}
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign Out"
              className="rounded-lg p-2 text-slate-300 hover:bg-white/10 hover:text-rose-400"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex flex-1 flex-col min-w-0">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-[#e5a91b]/25 bg-white px-4 sm:px-6 shadow-[0_1px_8px_rgba(21,34,70,0.04)]">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-xl p-2 text-[#152246] hover:bg-[#faf8f3] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 lg:hidden min-w-0">
              <img
                src={PLACEHOLDER_ASSETS.logo}
                alt={RESTAURANT_BRAND.name}
                className="h-8 w-8 rounded-full border border-[#e5a91b] object-cover shrink-0"
              />
              <span className="font-brand-serif text-sm font-extrabold text-[#152246] truncate">
                {RESTAURANT_BRAND.name}
              </span>
            </div>
            <div className="hidden lg:flex items-center gap-2 text-xs font-bold text-slate-500">
              <UserCheck className="h-4 w-4 text-[#b88310]" />
              <span>Signed in as</span>
              <span className="font-extrabold text-[#152246]">{user?.fullName}</span>
              <span className="rounded-full bg-[#152246] px-2.5 py-0.5 text-[11px] font-extrabold text-[#f4c44e]">
                {user?.role}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen(!notifOpen)}
                className="relative rounded-xl border border-slate-200 p-2 text-[#152246] hover:bg-[#faf8f3]"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#e5a91b] px-1 text-[10px] font-extrabold text-[#152246]">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-72 sm:w-80 rounded-2xl border border-[#e5a91b]/30 bg-white p-3 shadow-xl z-50">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-[#152246]">
                      Live Alerts
                    </span>
                    <button
                      type="button"
                      onClick={handleMarkAllRead}
                      className="text-xs font-bold text-[#b88310] hover:underline"
                    >
                      Mark all read
                    </button>
                  </div>
                  <div className="mt-2 max-h-64 space-y-2 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="py-4 text-center text-xs text-slate-400">No alerts yet</p>
                    ) : (
                      notifications.slice(0, 12).map((n) => (
                        <div
                          key={n.id}
                          className={`rounded-xl p-2.5 text-xs ${
                            n.isRead
                              ? 'bg-slate-50 text-slate-600'
                              : 'bg-[#faf8f3] text-[#152246] border border-[#e5a91b]/40'
                          }`}
                        >
                          <p className="font-extrabold">{n.title}</p>
                          <p className="mt-0.5 text-[11px] font-semibold text-slate-600">
                            {n.message}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {!isKitchenOnly && (
              <Link
                to="/admin/kitchen"
                className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-[#152246] px-3.5 py-2 text-xs font-extrabold text-[#f4c44e] hover:bg-[#213366]"
              >
                <ChefHat className="h-3.5 w-3.5" />
                <span>Kitchen Live</span>
              </Link>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-full overflow-x-hidden">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
