import React, { useState, useEffect, useCallback } from 'react';
import { Bell, CheckCheck, CalendarCheck, ShoppingBag, Volume2, VolumeX } from 'lucide-react';
import api from '../../services/api';
import { getSocket } from '../../services/socket';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import ReservationDetailModal from '../../components/ReservationDetailModal';
import { formatPhnomPenhDateTime } from '../../utils/datetime';

export default function NotificationsPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('ALL'); // ALL | UNREAD | RESERVATION_NEW | NEW_ORDER
  const [selectedReservation, setSelectedReservation] = useState(null);
  const [updatingRes, setUpdatingRes] = useState(false);

  const [muted, setMuted] = useState(() => {
    try {
      return localStorage.getItem('rms_notif_muted') === 'true';
    } catch {
      return false;
    }
  });

  const canManageReservations = ['SUPER_ADMIN', 'ADMIN', 'CASHIER'].includes(user?.role);

  const fetchNotifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/notifications');
      setNotifications(res.data.data || []);
    } catch {
      toast.error('Failed to load notifications');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchNotifications();
    const socket = getSocket();
    socket.on('notification:new', fetchNotifications);
    return () => socket.off('notification:new', fetchNotifications);
  }, [fetchNotifications]);

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    try {
      localStorage.setItem('rms_notif_muted', String(next));
    } catch {
      // ignore
    }
    toast.info(next ? 'Notification sound muted' : 'Notification sound enabled');
  };

  const handleMarkAllRead = async () => {
    try {
      await api.put('/notifications/read-all');
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      toast.success('All notifications marked as read');
    } catch {
      toast.error('Failed to update notifications');
    }
  };

  const handleOpenNotification = async (n) => {
    if (!n.isRead) {
      try {
        await api.put(`/notifications/${n.id}/read`);
        setNotifications((prev) =>
          prev.map((item) => (item.id === n.id ? { ...item, isRead: true } : item))
        );
      } catch {
        // ignore
      }
    }

    if (n.reservationId && canManageReservations) {
      if (n.reservation) {
        setSelectedReservation(n.reservation);
      } else {
        const res = await api.get(`/reservations/${n.reservationId}`);
        setSelectedReservation(res.data.data);
      }
    }
  };

  const handleResStatusChange = async (resId, nextStatus) => {
    setUpdatingRes(true);
    try {
      const res = await api.put(`/reservations/${resId}/status`, { status: nextStatus });
      setSelectedReservation(res.data.data);
      toast.success(`Reservation marked ${nextStatus}`);
      fetchNotifications();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Update failed');
    } finally {
      setUpdatingRes(false);
    }
  };

  const filtered = notifications.filter((n) => {
    if (filter === 'UNREAD') return !n.isRead;
    if (filter === 'RESERVATION_NEW') return n.type === 'RESERVATION_NEW';
    if (filter === 'NEW_ORDER') return n.type === 'NEW_ORDER' || n.type === 'ORDER_READY';
    return true;
  });

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-[#164B3B] dark:text-[#F8F5EE]">
            Notification Center
          </h1>
          <p className="text-xs text-slate-500">
            Real-time reservation and order alerts ({unreadCount} unread). Click any reservation alert to open details.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={toggleMute}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] px-3.5 py-2 text-xs font-bold"
          >
            {muted ? <VolumeX className="h-4 w-4 text-rose-500" /> : <Volume2 className="h-4 w-4 text-emerald-600" />}
            <span>{muted ? 'Sound Muted' : 'Sound Active'}</span>
          </button>

          <button
            type="button"
            onClick={handleMarkAllRead}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#164B3B] px-4 py-2 text-xs font-extrabold text-[#F8F5EE] hover:bg-[#0F352A]"
          >
            <CheckCheck className="h-4 w-4 text-[#C9A45C]" />
            <span>Mark All Read</span>
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
        {[
          { id: 'ALL', label: `All (${notifications.length})` },
          { id: 'UNREAD', label: `Unread (${unreadCount})` },
          { id: 'RESERVATION_NEW', label: 'Table Reservations' },
          { id: 'NEW_ORDER', label: 'Kitchen & Orders' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`shrink-0 rounded-xl px-4 py-2 text-xs font-extrabold transition ${
              filter === tab.id
                ? 'bg-[#164B3B] text-[#F8F5EE]'
                : 'bg-white dark:bg-[#18211D] border border-slate-200 dark:border-[#27352E]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {loading ? (
          <div className="py-12 text-center text-xs text-slate-400">Loading notifications...</div>
        ) : filtered.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] p-12 text-center">
            <Bell className="mx-auto h-10 w-10 text-slate-300" />
            <p className="mt-2 text-sm font-bold text-slate-500">No notifications in this filter</p>
          </div>
        ) : (
          filtered.map((n) => {
            const isReservation = n.type === 'RESERVATION_NEW';
            return (
              <button
                key={n.id}
                type="button"
                onClick={() => handleOpenNotification(n)}
                className={`flex w-full items-start gap-3.5 rounded-2xl border p-4 text-left transition ${
                  n.isRead
                    ? 'border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] opacity-85'
                    : 'border-[#C9A45C] bg-[#F8F5EE] dark:bg-[#164B3B]/30 shadow-xs'
                }`}
              >
                <div
                  className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                    isReservation
                      ? 'bg-[#164B3B] text-[#DFC180]'
                      : 'bg-[#C9A45C]/25 text-[#164B3B] dark:text-[#DFC180]'
                  }`}
                >
                  {isReservation ? (
                    <CalendarCheck className="h-4 w-4" />
                  ) : (
                    <ShoppingBag className="h-4 w-4" />
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-extrabold">{n.title}</p>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                      {formatPhnomPenhDateTime(n.createdAt)} (UTC+7)
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{n.message}</p>
                  {isReservation && canManageReservations && (
                    <span className="mt-1.5 inline-block text-[11px] font-extrabold text-[#164B3B] dark:text-[#DFC180] underline">
                      Open Reservation Details →
                    </span>
                  )}
                </div>

                {!n.isRead && (
                  <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-[#C9A45C]" />
                )}
              </button>
            );
          })
        )}
      </div>

      <ReservationDetailModal
        reservation={selectedReservation}
        onClose={() => setSelectedReservation(null)}
        onStatusChange={handleResStatusChange}
        updating={updatingRes}
        canManage={canManageReservations}
      />
    </div>
  );
}
