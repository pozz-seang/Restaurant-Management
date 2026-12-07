import React, { useState, useEffect, useRef, useCallback } from 'react';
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
  CalendarCheck,
  MapPin,
  Wallet,
  Contact,
  Volume2,
  VolumeX,
  Sun,
  Moon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import api from '../services/api';
import { getSocket } from '../services/socket';
import { playChime } from '../utils/sound';
import { PLACEHOLDER_ASSETS, RESTAURANT_BRAND } from '../config/assets';
import ReservationDetailModal from '../components/ReservationDetailModal';
import { formatPhnomPenhDateTime } from '../utils/datetime';

export default function AdminLayout() {
  const { user, logout, hasRole } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const toast = useToast();
  const navigate = useNavigate();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [selectedReservation, setSelectedReservation] = useState(null);
  const [updatingRes, setUpdatingRes] = useState(false);
  const [lowStockAlertCount, setLowStockAlertCount] = useState(0);

  const [soundMuted, setSoundMuted] = useState(() => {
    try {
      return localStorage.getItem('rms_notif_muted') === 'true';
    } catch {
      return false;
    }
  });
  const soundMutedRef = useRef(soundMuted);

  useEffect(() => {
    soundMutedRef.current = soundMuted;
    try {
      localStorage.setItem('rms_notif_muted', String(soundMuted));
    } catch {
      // ignore
    }
  }, [soundMuted]);

  const isKitchenOnly = user?.role === 'KITCHEN';
  const canManageReservations = ['SUPER_ADMIN', 'ADMIN', 'CASHIER'].includes(user?.role);
  const canViewIngredients = ['SUPER_ADMIN', 'ADMIN', 'KITCHEN'].includes(user?.role);

  const fetchIngredientAlerts = useCallback(async () => {
    if (!canViewIngredients) return;
    try {
      const res = await api.get('/ingredients');
      setLowStockAlertCount(res.data?.summary?.alertCount || 0);
    } catch {
      // ignore
    }
  }, [canViewIngredients]);

  const fetchNotifications = useCallback(async () => {
    try {
      const res = await api.get('/notifications');
      setNotifications(res.data.data || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    fetchNotifications();
    fetchIngredientAlerts();
    const poll = setInterval(() => {
      fetchNotifications();
      fetchIngredientAlerts();
    }, 30000);

    const socket = getSocket();
    if (user?.role) {
      socket.emit('join:role', user.role);
      if (user.role === 'SUPER_ADMIN') {
        socket.emit('join:role', 'ADMIN');
      }
    }

    const handleNewNotification = (notif) => {
      setNotifications((prev) => {
        const entityKey = notif.orderId
          ? `${notif.type}:ORD:${notif.orderId}`
          : notif.reservationId
          ? `${notif.type}:RES:${notif.reservationId}`
          : null;
        if (
          prev.some(
            (n) =>
              n.id === notif.id ||
              (entityKey &&
                (n.orderId
                  ? `${n.type}:ORD:${n.orderId}`
                  : n.reservationId
                  ? `${n.type}:RES:${n.reservationId}`
                  : null) === entityKey)
          )
        ) {
          return prev;
        }
        return [notif, ...prev];
      });
      if (!soundMutedRef.current) {
        playChime(notif.type === 'RESERVATION_NEW' ? 'reservation' : 'order');
      }
      toast.info(notif.title, 5000);
    };

    const handleNewOrder = (order) => {
      if (user?.role === 'KITCHEN' || user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN') {
        fetchNotifications();
        if (!soundMutedRef.current && user?.role !== 'KITCHEN') {
          playChime('order');
        }
      }
    };

    const handleOrderReady = () => {
      fetchNotifications();
    };

    const handleNewReservation = () => {
      fetchNotifications();
    };

    socket.on('notification:new', handleNewNotification);
    socket.on('order:new', handleNewOrder);
    socket.on('order:ready', handleOrderReady);
    socket.on('reservation:new', handleNewReservation);
    socket.on('inventory:updated', fetchIngredientAlerts);

    return () => {
      clearInterval(poll);
      socket.off('notification:new', handleNewNotification);
      socket.off('order:new', handleNewOrder);
      socket.off('order:ready', handleOrderReady);
      socket.off('reservation:new', handleNewReservation);
      socket.off('inventory:updated', fetchIngredientAlerts);
    };
  }, [user?.role, fetchNotifications, fetchIngredientAlerts]);

  const handleMarkAllRead = async () => {
    try {
      await api.put('/notifications/read-all');
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch {
      // ignore
    }
  };

  const handleNotificationClick = async (notif) => {
    if (!notif.isRead && !String(notif.id).startsWith('live-')) {
      try {
        await api.put(`/notifications/${notif.id}/read`);
        setNotifications((prev) =>
          prev.map((n) => (n.id === notif.id ? { ...n, isRead: true } : n))
        );
      } catch {
        // ignore
      }
    }
    setNotifOpen(false);

    if (notif.reservationId && canManageReservations) {
      if (notif.reservation) {
        setSelectedReservation(notif.reservation);
      } else {
        try {
          const res = await api.get(`/reservations/${notif.reservationId}`);
          setSelectedReservation(res.data.data);
        } catch {
          navigate('/admin/reservations');
        }
      }
      return;
    }

    if (notif.orderId) {
      navigate(isKitchenOnly ? '/admin/kitchen' : '/admin/orders');
    }
  };

  const handleReservationStatusChange = async (resId, nextStatus) => {
    setUpdatingRes(true);
    try {
      const res = await api.put(`/reservations/${resId}/status`, { status: nextStatus });
      setSelectedReservation(res.data.data);
      toast.success(`Reservation updated to ${nextStatus}`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update reservation');
    } finally {
      setUpdatingRes(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const navItems = [
    {
      to: '/admin/dashboard',
      label: 'Dashboard',
      icon: LayoutDashboard,
      roles: ['SUPER_ADMIN', 'ADMIN', 'CASHIER'],
    },
    {
      to: '/admin/cashier',
      label: 'Cashier Desk',
      icon: Wallet,
      roles: ['SUPER_ADMIN', 'ADMIN', 'CASHIER'],
    },
    {
      to: '/admin/kitchen',
      label: 'Kitchen Management',
      icon: ChefHat,
      roles: ['SUPER_ADMIN', 'ADMIN', 'KITCHEN'],
    },
    {
      to: '/admin/orders',
      label: 'Orders Management',
      icon: ClipboardList,
      roles: ['SUPER_ADMIN', 'ADMIN', 'CASHIER'],
    },
    {
      to: '/admin/live-booking',
      label: 'Live Table Booking',
      icon: MapPin,
      roles: ['SUPER_ADMIN', 'ADMIN', 'CASHIER'],
    },
    {
      to: '/admin/reservations',
      label: 'Reservations',
      icon: CalendarCheck,
      roles: ['SUPER_ADMIN', 'ADMIN', 'CASHIER'],
    },
    {
      to: '/admin/tables',
      label: 'Table Management',
      icon: Grid,
      roles: ['SUPER_ADMIN', 'ADMIN', 'CASHIER'],
    },
    {
      to: '/admin/menu',
      label: 'Products Management',
      icon: UtensilsCrossed,
      roles: ['SUPER_ADMIN', 'ADMIN'],
    },
    {
      to: '/admin/categories',
      label: 'Categories Management',
      icon: Layers,
      roles: ['SUPER_ADMIN', 'ADMIN'],
    },
    {
      to: '/admin/qr-codes',
      label: 'QR Code Studio',
      icon: QrCode,
      roles: ['SUPER_ADMIN', 'ADMIN', 'CASHIER'],
    },
    {
      to: '/admin/payments',
      label: 'Payment History',
      icon: CreditCard,
      roles: ['SUPER_ADMIN', 'ADMIN', 'CASHIER'],
    },
    {
      to: '/admin/customers',
      label: 'Customers',
      icon: Contact,
      roles: ['SUPER_ADMIN', 'ADMIN', 'CASHIER'],
    },
    {
      to: '/admin/staff',
      label: 'Staff & Users',
      icon: Users,
      roles: ['SUPER_ADMIN', 'ADMIN'],
    },
    {
      to: '/admin/reports',
      label: 'Reports & Analytics',
      icon: BarChart3,
      roles: ['SUPER_ADMIN', 'ADMIN'],
    },
    {
      to: '/admin/notifications',
      label: 'Notifications',
      icon: Bell,
      roles: ['SUPER_ADMIN', 'ADMIN', 'CASHIER', 'KITCHEN'],
    },
    {
      to: '/admin/settings',
      label: 'Restaurant Settings',
      icon: Settings,
      roles: ['SUPER_ADMIN', 'ADMIN'],
    },
  ].filter((item) => hasRole(...item.roles));

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="flex min-h-screen overflow-x-hidden bg-[#FAF9F5] dark:bg-[#111714] text-[#202824] dark:text-[#F8F5EE] transition-colors">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 !mt-0 bg-[#202824]/60 backdrop-blur-sm lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Deep Forest Green Khmer Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 lg:z-30 flex w-64 flex-col bg-[#164B3B] text-[#F8F5EE] border-r border-[#C9A45C]/25 transition-transform duration-200 lg:transition-none lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0 visible' : '-translate-x-full invisible lg:visible'
        }`}
      >
        <div className="khmer-gold-trim h-1 w-full" />

        <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/10 px-4">
          <Link
            to={
              isKitchenOnly
                ? '/admin/kitchen'
                : user?.role === 'CASHIER'
                ? '/admin/cashier'
                : '/admin/dashboard'
            }
            className="flex items-center gap-3 min-w-0"
          >
            <div className="rounded-full p-0.5 bg-gradient-to-tr from-[#A6833E] via-[#DFC180] to-[#C9A45C] shrink-0">
              <img
                src={PLACEHOLDER_ASSETS.logo}
                alt={RESTAURANT_BRAND.name}
                className="h-11 w-11 rounded-full object-cover bg-[#0F352A]"
              />
            </div>
            <div className="min-w-0">
              <span className="font-khmer-moul block text-sm text-[#DFC180] leading-tight">
                {RESTAURANT_BRAND.khmerName}
              </span>
              <span className="font-brand-serif block truncate text-sm font-extrabold tracking-wider text-white">
                {RESTAURANT_BRAND.name}
              </span>
              <span className="block text-[9px] font-bold uppercase tracking-widest text-[#F8F5EE]/70">
                {isKitchenOnly
                  ? 'Kitchen Station'
                  : user?.role === 'CASHIER'
                  ? 'Cashier Portal'
                  : 'Admin Portal'}
              </span>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-1 text-white/70 hover:bg-white/10 lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-2.5 no-scrollbar">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-bold transition ${
                    isActive
                      ? 'bg-[#C9A45C] text-[#164B3B] font-extrabold shadow-md'
                      : 'text-[#F8F5EE]/85 hover:bg-white/10 hover:text-[#DFC180]'
                  }`
                }
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.to === '/admin/notifications' && unreadCount > 0 && (
                  <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                    {unreadCount}
                  </span>
                )}
                {item.to === '/admin/kitchen' && lowStockAlertCount > 0 && (
                  <span
                    title={`${lowStockAlertCount} low/out of stock ingredients`}
                    className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-extrabold text-[#164B3B]"
                  >
                    {lowStockAlertCount} Low
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="shrink-0 border-t border-white/10 p-3 space-y-2">
          {!isKitchenOnly && (
            <Link
              to="/"
              className="flex items-center justify-between rounded-xl bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/15"
            >
              <span>Customer Website</span>
              <ExternalLink className="h-3.5 w-3.5 text-[#DFC180]" />
            </Link>
          )}

          <div className="flex items-center justify-between pt-1">
            <div className="min-w-0">
              <p className="truncate text-xs font-extrabold text-white">{user?.fullName}</p>
              <p className="truncate text-[11px] font-bold text-[#DFC180]">
                {user?.roleDisplayName || user?.role}
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign Out"
              className="rounded-lg p-2 text-white/75 hover:bg-white/10 hover:text-rose-300"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex flex-1 flex-col min-w-0 lg:pl-64">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-[#C9A45C]/30 bg-white dark:bg-[#18211D] px-4 sm:px-6 shadow-[0_1px_8px_rgba(22,75,59,0.04)]">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-xl p-2 text-[#164B3B] dark:text-[#DFC180] hover:bg-[#F8F5EE] dark:hover:bg-white/10 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 lg:hidden min-w-0">
              <img
                src={PLACEHOLDER_ASSETS.logo}
                alt={RESTAURANT_BRAND.name}
                className="h-8 w-8 rounded-full border border-[#C9A45C] object-cover shrink-0"
              />
              <span className="font-brand-serif text-sm font-extrabold text-[#164B3B] dark:text-[#DFC180] truncate">
                {RESTAURANT_BRAND.name}
              </span>
            </div>
            <div className="hidden lg:flex items-center gap-2 text-xs font-bold text-slate-500 dark:text-slate-300">
              <UserCheck className="h-4 w-4 text-[#C9A45C]" />
              <span>Signed in as</span>
              <span className="font-extrabold text-[#164B3B] dark:text-[#F8F5EE]">
                {user?.fullName}
              </span>
              <span className="rounded-full bg-[#164B3B] px-2.5 py-0.5 text-[11px] font-extrabold text-[#DFC180]">
                {user?.role}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Sound Mute Toggle */}
            <button
              type="button"
              onClick={() => setSoundMuted((m) => !m)}
              title={soundMuted ? 'Unmute alert sound' : 'Mute alert sound'}
              className="rounded-xl border border-slate-200 dark:border-[#27352E] p-2 text-[#164B3B] dark:text-[#DFC180] hover:bg-[#F8F5EE] dark:hover:bg-white/10"
            >
              {soundMuted ? <VolumeX className="h-4 w-4 text-slate-400" /> : <Volume2 className="h-4 w-4" />}
            </button>

            {/* Dark/Light Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              title="Toggle Dark / Light Mode"
              className="rounded-xl border border-slate-200 dark:border-[#27352E] p-2 text-[#164B3B] dark:text-[#DFC180] hover:bg-[#F8F5EE] dark:hover:bg-white/10"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* Notifications Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen(!notifOpen)}
                className="relative rounded-xl border border-slate-200 dark:border-[#27352E] p-2 text-[#164B3B] dark:text-[#DFC180] hover:bg-[#F8F5EE] dark:hover:bg-white/10"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#C9A45C] px-1 text-[10px] font-extrabold text-[#164B3B]">
                    {unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl border border-[#C9A45C]/40 bg-white dark:bg-[#18211D] p-3 shadow-2xl z-50">
                  <div className="flex items-center justify-between border-b border-slate-100 dark:border-[#27352E] pb-2">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-[#164B3B] dark:text-[#DFC180]">
                      Live Alerts ({unreadCount} unread)
                    </span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={handleMarkAllRead}
                        className="text-xs font-bold text-[#A6833E] dark:text-[#DFC180] hover:underline"
                      >
                        Mark all read
                      </button>
                      <Link
                        to="/admin/notifications"
                        onClick={() => setNotifOpen(false)}
                        className="text-xs font-bold text-[#164B3B] dark:text-emerald-400 hover:underline"
                      >
                        View all
                      </Link>
                    </div>
                  </div>
                  <div className="mt-2 max-h-80 space-y-2 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="py-6 text-center text-xs text-slate-400">No alerts yet</p>
                    ) : (
                      notifications.slice(0, 12).map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => handleNotificationClick(n)}
                          className={`w-full text-left rounded-xl p-2.5 text-xs transition ${
                            n.isRead
                              ? 'bg-slate-50 dark:bg-[#111714] text-slate-600 dark:text-slate-300'
                              : 'bg-[#F8F5EE] dark:bg-[#164B3B]/35 text-[#202824] dark:text-[#F8F5EE] border border-[#C9A45C]/50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-extrabold">{n.title}</p>
                            {!n.isRead && (
                              <span className="h-2 w-2 rounded-full bg-[#C9A45C] shrink-0" />
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] font-medium opacity-85">
                            {n.message}
                          </p>
                          <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                            {formatPhnomPenhDateTime(n.createdAt)} (UTC+7)
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {hasRole('SUPER_ADMIN', 'ADMIN') && (
              <Link
                to="/admin/kitchen"
                className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-[#164B3B] px-3.5 py-2 text-xs font-extrabold text-[#F8F5EE] hover:bg-[#0F352A]"
              >
                <ChefHat className="h-3.5 w-3.5 text-[#C9A45C]" />
                <span>Kitchen Live</span>
              </Link>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-full overflow-x-hidden">
          <Outlet />
        </main>
      </div>

      {/* Click-through Reservation Details Modal from Notification Bell */}
      <ReservationDetailModal
        reservation={selectedReservation}
        onClose={() => setSelectedReservation(null)}
        onStatusChange={handleReservationStatusChange}
        updating={updatingRes}
        canManage={canManageReservations}
      />
    </div>
  );
}
