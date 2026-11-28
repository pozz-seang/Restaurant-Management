const express = require('express');
const router = express.Router();

const { authenticate, optionalAuth, authorizeRoles } = require('../middleware/authMiddleware');
const { upload } = require('../middleware/uploadMiddleware');
const { prisma } = require('../config/db');

const authController = require('../controllers/authController');
const settingsController = require('../controllers/settingsController');
const categoryController = require('../controllers/categoryController');
const menuController = require('../controllers/menuController');
const tableController = require('../controllers/tableController');
const qrCodeController = require('../controllers/qrCodeController');
const orderController = require('../controllers/orderController');
const paymentController = require('../controllers/paymentController');
const reportController = require('../controllers/reportController');

// Health check
router.get('/health', (_req, res) => {
  res.json({
    success: true,
    status: 'OK',
    timestamp: new Date().toISOString(),
  });
});

// 1. Authentication & User Management Routes
router.post('/auth/login', authController.login);
router.post('/auth/register', optionalAuth, authController.register);
router.post('/auth/logout', optionalAuth, authController.logout);
router.get('/auth/me', authenticate, authController.getMe);
router.get('/auth/roles', authenticate, authorizeRoles('SUPER_ADMIN', 'ADMIN'), authController.listRoles);
router.get('/auth/users', authenticate, authorizeRoles('SUPER_ADMIN', 'ADMIN'), authController.listUsers);
router.post('/auth/users', authenticate, authorizeRoles('SUPER_ADMIN', 'ADMIN'), authController.createStaffUser);
router.put('/auth/users/:id', authenticate, authorizeRoles('SUPER_ADMIN', 'ADMIN'), authController.updateStaffUser);
router.post('/auth/users/:id/reset-password', authenticate, authorizeRoles('SUPER_ADMIN', 'ADMIN'), authController.resetStaffPassword);
router.delete('/auth/users/:id', authenticate, authorizeRoles('SUPER_ADMIN', 'ADMIN'), authController.deleteStaffUser);
router.get('/auth/audit-logs', authenticate, authorizeRoles('SUPER_ADMIN', 'ADMIN'), authController.listAuditLogs);

// 2. Restaurant Settings Routes
router.get('/settings', settingsController.getRestaurantSettings);
router.put(
  '/settings',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN'),
  settingsController.updateRestaurantSettings
);

// 3. Categories Routes
router.get('/categories', categoryController.getCategories);
router.post(
  '/categories',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN'),
  categoryController.createCategory
);
router.put(
  '/categories/:id',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN'),
  categoryController.updateCategory
);
router.delete(
  '/categories/:id',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN'),
  categoryController.deleteCategory
);

// 4. Menu Items Routes
router.get('/menu', menuController.getMenuItems);
router.get('/menu/:id', menuController.getMenuItemById);
router.post('/menu', authenticate, authorizeRoles('SUPER_ADMIN', 'ADMIN'), menuController.createMenuItem);
router.put(
  '/menu/:id',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN'),
  menuController.updateMenuItem
);
router.delete(
  '/menu/:id',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN'),
  menuController.deleteMenuItem
);

// 5. QR Codes Routes
router.get('/qr-codes/verify/:code', qrCodeController.verifyQrCode);
router.get(
  '/qr-codes',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN', 'CASHIER'),
  qrCodeController.getQrCodes
);
router.post(
  '/qr-codes',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN'),
  qrCodeController.createQrCode
);
router.get(
  '/qr-codes/:id/pdf',
  optionalAuth,
  qrCodeController.downloadQrCodePdf
);
router.get(
  '/qr-codes/:id',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN', 'CASHIER'),
  qrCodeController.getQrCodeById
);
router.put(
  '/qr-codes/:id',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN'),
  qrCodeController.updateQrCode
);
router.delete(
  '/qr-codes/:id',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN'),
  qrCodeController.deleteQrCode
);

// 6. Tables & Reservations Routes
router.get('/tables', tableController.getTables);
router.get(
  '/tables/reservations',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN', 'CASHIER'),
  tableController.getReservations
);
router.post(
  '/tables/reservations',
  optionalAuth,
  tableController.createReservation
);
router.post(
  '/tables',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN'),
  tableController.createTable
);
router.put(
  '/tables/:id',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN', 'CASHIER'),
  tableController.updateTable
);
router.delete(
  '/tables/:id',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN'),
  tableController.deleteTable
);

// 7. Orders Routes
router.post('/orders', optionalAuth, orderController.createOrder);
router.get('/orders/track/:reference', orderController.trackOrderByReference);
router.get('/orders/history', orderController.getCustomerOrderHistory);
router.get(
  '/orders',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN', 'CASHIER', 'KITCHEN'),
  orderController.getOrders
);
router.get(
  '/orders/:id',
  optionalAuth,
  orderController.getOrderById
);
router.put(
  '/orders/:id/status',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN', 'CASHIER', 'KITCHEN'),
  orderController.updateOrderStatus
);
router.post(
  '/orders/:id/cancel',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN', 'CASHIER'),
  orderController.cancelOrder
);

// 8. Payments Routes
router.get(
  '/payments',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN', 'CASHIER'),
  paymentController.getPayments
);
router.post('/payments', optionalAuth, paymentController.createPayment);
router.get(
  '/payments/:id',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN', 'CASHIER'),
  paymentController.getPaymentById
);
router.post('/payments/:id/confirm', optionalAuth, paymentController.confirmPayment);
router.post(
  '/payments/:id/refund',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN', 'CASHIER'),
  paymentController.refundPayment
);

// 9. Reports & Analytics Routes
router.get(
  '/reports/dashboard',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN', 'CASHIER'),
  reportController.getDashboardStats
);
router.get(
  '/reports/sales',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN'),
  reportController.getSalesReport
);
router.get(
  '/reports/orders',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN'),
  reportController.getOrdersReport
);
router.get(
  '/reports/popular-items',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN'),
  reportController.getPopularItemsReport
);
router.get(
  '/reports/export/pdf',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN'),
  reportController.exportReportPdf
);
router.get(
  '/reports/export/excel',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN'),
  reportController.exportReportExcel
);

// 10. Image Upload Route
router.post(
  '/upload',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN'),
  upload.single('image'),
  (req, res) => {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'No valid image file uploaded.',
      });
    }
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    return res.status(201).json({
      success: true,
      message: 'Image uploaded successfully',
      data: {
        filename: req.file.filename,
        url: `${baseUrl}/uploads/${req.file.filename}`,
        relativePath: `/uploads/${req.file.filename}`,
      },
    });
  }
);

// 11. Notifications Routes
router.get('/notifications', authenticate, async (req, res, next) => {
  try {
    const notifications = await prisma.notification.findMany({
      where: {
        OR: [{ targetRole: req.user.role }, { targetRole: null }, { userId: req.user.id }],
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    res.json({ success: true, data: notifications });
  } catch (err) {
    next(err);
  }
});

router.put('/notifications/read-all', authenticate, async (req, res, next) => {
  try {
    await prisma.notification.updateMany({
      where: {
        OR: [{ targetRole: req.user.role }, { targetRole: null }, { userId: req.user.id }],
        isRead: false,
      },
      data: { isRead: true },
    });
    res.json({ success: true, message: 'Notifications marked as read' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
