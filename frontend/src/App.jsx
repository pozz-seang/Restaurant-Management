import React, { useState } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext';

import CustomerLayout from './layouts/CustomerLayout';
import AdminLayout from './layouts/AdminLayout';

import DigitalMenuPage from './pages/customer/DigitalMenuPage';
import OrderTrackingPage from './pages/customer/OrderTrackingPage';
import LoginPage from './pages/auth/LoginPage';

import DashboardPage from './pages/admin/DashboardPage';
import MenuManagementPage from './pages/admin/MenuManagementPage';
import CategoryManagementPage from './pages/admin/CategoryManagementPage';
import QrCodeManagementPage from './pages/admin/QrCodeManagementPage';
import TableManagementPage from './pages/admin/TableManagementPage';
import KitchenDashboardPage from './pages/admin/KitchenDashboardPage';
import OrderManagementPage from './pages/admin/OrderManagementPage';
import PaymentManagementPage from './pages/admin/PaymentManagementPage';
import ReportsAnalyticsPage from './pages/admin/ReportsAnalyticsPage';
import StaffManagementPage from './pages/admin/StaffManagementPage';
import RestaurantSettingsPage from './pages/admin/RestaurantSettingsPage';

function ProtectedRoute({ allowedRoles, children }) {
  const { user, loading, hasRole } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-violet-200 border-t-violet-600" />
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
      {/* Customer Digital Menu & Ordering Routes (No Account Required) */}
      <Route element={<CustomerLayout onOpenCart={() => setCartOpen(true)} />}>
        <Route path="/" element={<Navigate to="/menu" replace />} />
        <Route
          path="/menu"
          element={<DigitalMenuPage cartOpen={cartOpen} setCartOpen={setCartOpen} />}
        />
        <Route path="/track" element={<OrderTrackingPage />} />
        <Route path="/track/:reference" element={<OrderTrackingPage />} />
      </Route>

      {/* Staff Authentication */}
      <Route path="/login" element={<LoginPage />} />

      {/* Protected Staff, Kitchen & Admin Management System */}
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
          path="tables"
          element={
            <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'ADMIN', 'CASHIER']}>
              <TableManagementPage />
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
          path="settings"
          element={
            <ProtectedRoute allowedRoles={['SUPER_ADMIN', 'ADMIN']}>
              <RestaurantSettingsPage />
            </ProtectedRoute>
          }
        />
      </Route>

      <Route path="*" element={<Navigate to="/menu" replace />} />
    </Routes>
  );
}
