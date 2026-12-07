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
const ingredientController = require('../controllers/ingredientController');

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
router.get('/auth/customers', authenticate, authorizeRoles('SUPER_ADMIN', 'ADMIN', 'CASHIER'), authController.listCustomers);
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
router.get('/tables', optionalAuth, tableController.getTables);
router.get('/tables/availability', tableController.getTableAvailability);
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
router.put(
  '/tables/reservations/:id/status',
  authenticate,
  tableController.updateReservationStatus
);
router.get(
  '/reservations',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN', 'CASHIER'),
  tableController.getReservations
);
router.get('/reservations/my', authenticate, tableController.getMyReservations);
router.get('/reservations/lookup/:reservationNumber', optionalAuth, tableController.lookupReservation);
router.get('/reservations/:id', authenticate, tableController.getReservationById);
router.post('/reservations', optionalAuth, tableController.createReservation);
router.put('/reservations/:id/status', authenticate, tableController.updateReservationStatus);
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
router.get('/orders/track/:reference', optionalAuth, orderController.trackOrderByReference);
router.get('/orders/history', optionalAuth, orderController.getCustomerOrderHistory);
router.post('/orders/claim-guest', authenticate, orderController.claimGuestOrders);
router.get('/orders/my', authenticate, orderController.getMyOrders);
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
router.put(
  '/orders/:id/discount',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN', 'CASHIER'),
  orderController.applyOrderDiscount
);
router.post(
  '/orders/:id/cancel',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN', 'CASHIER'),
  orderController.cancelOrder
);
router.post(
  '/orders/:id/void-refund',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN', 'CASHIER'),
  orderController.voidOrRefundOrder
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
function buildNotificationScope(user) {
  if (user.role === 'SUPER_ADMIN') {
    return { OR: [{ targetRole: { in: ['SUPER_ADMIN', 'ADMIN'] } }, { userId: user.id }] };
  }
  if (user.role === 'ADMIN' || user.role === 'CASHIER' || user.role === 'KITCHEN') {
    return { OR: [{ targetRole: user.role }, { userId: user.id }] };
  }
  return { userId: user.id };
}

router.get('/notifications', authenticate, async (req, res, next) => {
  try {
    const notifications = await prisma.notification.findMany({
      where: buildNotificationScope(req.user),
      include: {
        reservation: { include: { table: true } },
        order: { include: { table: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 80,
    });

    // Deduplicate identical event notifications per entity (keeping most recent)
    const seen = new Set();
    const deduped = [];
    for (const n of notifications) {
      const entityKey = n.orderId
        ? `${n.type}:ORD:${n.orderId}:${n.targetRole || ''}`
        : n.reservationId
        ? `${n.type}:RES:${n.reservationId}:${n.targetRole || ''}`
        : n.id;
      if (seen.has(entityKey)) continue;
      seen.add(entityKey);
      deduped.push(n);
    }

    res.json({ success: true, data: deduped.slice(0, 60) });
  } catch (err) {
    next(err);
  }
});

router.put('/notifications/:id/read', authenticate, async (req, res, next) => {
  try {
    const scope = buildNotificationScope(req.user);
    const updated = await prisma.notification.updateMany({
      where: { id: req.params.id, ...scope },
      data: { isRead: true },
    });
    if (updated.count === 0) {
      return res.status(404).json({ success: false, message: 'Notification not found.' });
    }
    res.json({ success: true, message: 'Notification marked as read' });
  } catch (err) {
    next(err);
  }
});

router.put('/notifications/read-all', authenticate, async (req, res, next) => {
  try {
    await prisma.notification.updateMany({
      where: {
        ...buildNotificationScope(req.user),
        isRead: false,
      },
      data: { isRead: true },
    });
    res.json({ success: true, message: 'Notifications marked as read' });
  } catch (err) {
    next(err);
  }
});

// 12. Kitchen Ingredient Stock Routes (Phase G - [CH-2])
router.get(
  '/ingredients',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN', 'KITCHEN'),
  ingredientController.getIngredients
);
router.post(
  '/ingredients',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN', 'KITCHEN'),
  ingredientController.createIngredient
);
router.put(
  '/ingredients/:id',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN', 'KITCHEN'),
  ingredientController.updateIngredient
);
router.post(
  '/ingredients/:id/adjust',
  authenticate,
  authorizeRoles('SUPER_ADMIN', 'ADMIN', 'KITCHEN'),
  ingredientController.adjustIngredientStock
);

module.exports = router;
