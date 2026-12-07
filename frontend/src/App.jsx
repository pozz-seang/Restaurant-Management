import React, { useState } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext';

import CustomerLayout from './layouts/CustomerLayout';
import AdminLayout from './layouts/AdminLayout';

import HomePage from './pages/customer/HomePage';
import DigitalMenuPage from './pages/customer/DigitalMenuPage';
import LiveBookingPage from './pages/customer/LiveBookingPage';
import OrderTrackingPage from './pages/customer/OrderTrackingPage';
import CustomerAccountPage from './pages/customer/CustomerAccountPage';
import LoginPage from './pages/auth/LoginPage';

import DashboardPage from './pages/admin/DashboardPage';
import CashierDashboardPage from './pages/admin/CashierDashboardPage';
import MenuManagementPage from './pages/admin/MenuManagementPage';
import CategoryManagementPage from './pages/admin/CategoryManagementPage';
import QrCodeManagementPage from './pages/admin/QrCodeManagementPage';
import TableManagementPage from './pages/admin/TableManagementPage';
import AdminLiveBookingPage from './pages/admin/AdminLiveBookingPage';
import ReservationsPage from './pages/admin/ReservationsPage';
import KitchenDashboardPage from './pages/admin/KitchenDashboardPage';
import OrderManagementPage from './pages/admin/OrderManagementPage';
import PaymentManagementPage from './pages/admin/PaymentManagementPage';
import CustomerManagementPage from './pages/admin/CustomerManagementPage';
import ReportsAnalyticsPage from './pages/admin/ReportsAnalyticsPage';
import StaffManagementPage from './pages/admin/StaffManagementPage';
import NotificationsPage from './pages/admin/NotificationsPage';
import RestaurantSettingsPage from './pages/admin/RestaurantSettingsPage';

function ProtectedRoute({ allowedRoles, children }) {
  const { user, loading, hasRole } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF9F5] dark:bg-[#111714]">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-[#C9A45C]/30 border-t-[#164B3B]" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !hasRole(...allowedRoles)) {
    if (user.role === 'KITCHEN') return <Navigate to="/admin/kitchen" replace />;
    if (user.role === 'CUSTOMER') return <Navigate to="/menu" replace />;
    return <Navigate to="/admin/dashboard" replace />;
  }

  return children;
}

export default function App() {
  const [cartOpen, setCartOpen] = useState(false);

  return (
    <Routes>
      {/* Customer Website, Digital Menu, Live Table Booking & Tracking Routes */}
      <Route
        element={
          <CustomerLayout
            cartOpen={cartOpen}
            onOpenCart={() => setCartOpen(true)}
            onCloseCart={() => setCartOpen(false)}
          />
        }
      >
        <Route path="/" element={<HomePage />} />
        <Route path="/home" element={<HomePage />} />
        <Route path="/menu" element={<DigitalMenuPage />} />
        <Route path="/reserve" element={<LiveBookingPage />} />
        <Route path="/account" element={<CustomerAccountPage />} />
        <Route path="/track" element={<OrderTrackingPage />} />
        <Route path="/track/:reference" element={<OrderTrackingPage />} />
      </Route>

      {/* Staff Authentication */}
      <Route path="/login" element={<LoginPage />} />

      {/* Protected Staff, Kitchen, Cashier & Admin Management System */}
      <Route
        path="/admin"
        element={
          <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'ADMIN', 'CASHIER', 'KITCHEN']}>
            <AdminLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route
          path="dashboard"
          element={
            <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'ADMIN', 'CASHIER']}>
              <DashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="cashier"
          element={
            <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'ADMIN', 'CASHIER']}>
              <CashierDashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="kitchen"
          element={
            <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'ADMIN', 'KITCHEN']}>
              <KitchenDashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="orders"
          element={
            <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'ADMIN', 'CASHIER']}>
              <OrderManagementPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="live-booking"
          element={
            <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'ADMIN', 'CASHIER']}>
              <AdminLiveBookingPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="reservations"
          element={
            <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'ADMIN', 'CASHIER']}>
              <ReservationsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="tables"
          element={
            <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'ADMIN', 'CASHIER']}>
              <TableManagementPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="menu"
          element={
            <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'ADMIN']}>
              <MenuManagementPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="categories"
          element={
            <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'ADMIN']}>
              <CategoryManagementPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="qr-codes"
          element={
            <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'ADMIN', 'CASHIER']}>
              <QrCodeManagementPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="payments"
          element={
            <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'ADMIN', 'CASHIER']}>
              <PaymentManagementPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="customers"
          element={
            <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'ADMIN', 'CASHIER']}>
              <CustomerManagementPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="staff"
          element={
            <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'ADMIN']}>
              <StaffManagementPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="reports"
          element={
            <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'ADMIN']}>
              <ReportsAnalyticsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="notifications"
          element={
            <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'ADMIN', 'CASHIER', 'KITCHEN']}>
              <NotificationsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="settings"
          element={
            <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'ADMIN']}>
              <RestaurantSettingsPage />
            </ProtectedRoute>
          }
        />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
