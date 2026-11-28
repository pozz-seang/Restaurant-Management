import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.USE_PGLITE = 'true';

const { app } = require('../src/app');
const { initDatabase } = require('../src/config/db');
const { seedDatabase } = require('../prisma/seed');

describe('SRE KHMER Restaurant QR Ordering & Management System — End-to-End & Security Suite', () => {
  let adminToken = '';
  let kitchenToken = '';
  let cashierToken = '';

  let createdCategoryId = '';
  let createdMenuItemId = '';
  let createdVariantId = '';
  let createdExtraId = '';
  let createdTableId = '';
  let createdTableToken = '';
  let createdQrCodeId = '';
  let createdQrCodeToken = '';
  let customerOrderId = '';
  let customerOrderNumber = '';
  let customerTrackingToken = '';
  let createdStaffId = '';
  let createdPaymentId = '';

  beforeAll(async () => {
    await initDatabase();
    await seedDatabase({ disconnect: false });
  }, 60000);

  it('Step 1: Admin, Kitchen, and Cashier log in and strict RBAC isolation is enforced', async () => {
    const adminRes = await request(app).post('/api/auth/login').send({
      email: 'admin@srekhmer.com',
      password: 'Password123!',
    });
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.data.user.role).toBe('ADMIN');
    adminToken = adminRes.body.data.token;

    const kitchenRes = await request(app).post('/api/auth/login').send({
      email: 'kitchen@srekhmer.com',
      password: 'Password123!',
    });
    expect(kitchenRes.status).toBe(200);
    expect(kitchenRes.body.data.user.role).toBe('KITCHEN');
    kitchenToken = kitchenRes.body.data.token;

    const cashierRes = await request(app).post('/api/auth/login').send({
      email: 'cashier@srekhmer.com',
      password: 'Password123!',
    });
    expect(cashierRes.status).toBe(200);
    cashierToken = cashierRes.body.data.token;

    // RBAC: Kitchen CANNOT create categories, CANNOT manage staff, CANNOT access settings or reports
    const forbiddenCat = await request(app)
      .post('/api/categories')
      .set('Authorization', `Bearer ${kitchenToken}`)
      .send({ name: 'Unauthorized' });
    expect(forbiddenCat.status).toBe(403);

    const forbiddenStaff = await request(app)
      .get('/api/auth/users')
      .set('Authorization', `Bearer ${kitchenToken}`);
    expect(forbiddenStaff.status).toBe(403);

    const forbiddenReports = await request(app)
      .get('/api/reports/sales')
      .set('Authorization', `Bearer ${kitchenToken}`);
    expect(forbiddenReports.status).toBe(403);
  });

  it('Step 2: Admin manages staff accounts (create, edit, reset password, toggle active, delete)', async () => {
    const createRes = await request(app)
      .post('/api/auth/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Sokha Kitchen Helper',
        email: 'helper@srekhmer.com',
        password: 'Password123!',
        roleName: 'KITCHEN',
      });
    expect(createRes.status).toBe(201);
    createdStaffId = createRes.body.data.id;

    const resetRes = await request(app)
      .post(`/api/auth/users/${createdStaffId}/reset-password`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ newPassword: 'NewPassword123!' });
    expect(resetRes.status).toBe(200);

    const deactivateRes = await request(app)
      .put(`/api/auth/users/${createdStaffId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false });
    expect(deactivateRes.status).toBe(200);
    expect(deactivateRes.body.data.isActive).toBe(false);

    const delRes = await request(app)
      .delete(`/api/auth/users/${createdStaffId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delRes.status).toBe(200);
  });

  it('Step 3: Admin creates a category and Cambodian product with variants and extras', async () => {
    const catRes = await request(app)
      .post('/api/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Khmer Grilled Specialties',
        description: 'Charcoal-grilled Cambodian dishes',
        sortOrder: 7,
        isActive: true,
      });
    expect(catRes.status).toBe(201);
    createdCategoryId = catRes.body.data.id;

    const itemRes = await request(app)
      .post('/api/menu')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        categoryId: createdCategoryId,
        name: 'Sach Ko Ang (Grilled Lemongrass Beef)',
        description: 'Char-grilled beef skewers marinated in kroeung and served with pickled papaya.',
        price: 9.0,
        isAvailable: true,
        isPopular: true,
        prepTimeMinutes: 14,
        variants: [
          { name: 'Regular (3 Skewers)', priceAdjustment: 0.0 },
          { name: 'Large (6 Skewers)', priceAdjustment: 7.0 },
        ],
        extras: [{ name: 'Sticky Rice', price: 1.5 }],
      });
    expect(itemRes.status).toBe(201);
    createdMenuItemId = itemRes.body.data.id;
    createdVariantId = itemRes.body.data.variants.find((v) => v.name === 'Large (6 Skewers)').id;
    createdExtraId = itemRes.body.data.extras.find((e) => e.name === 'Sticky Rice').id;
  });

  it('Step 4 & 5: Admin creates a table with secure tableToken and generates QR code URL', async () => {
    const tblRes = await request(app)
      .post('/api/tables')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        tableNumber: 'T09',
        name: 'Table 09 - Angkor Terrace',
        capacity: 4,
        floorZone: 'Garden Patio',
        status: 'AVAILABLE',
        autoGenerateQr: true,
      });
    expect(tblRes.status).toBe(201);
    expect(tblRes.body.data.tableToken).toMatch(/^TBL-/);
    createdTableId = tblRes.body.data.id;
    createdTableToken = tblRes.body.data.tableToken;
    createdQrCodeId = tblRes.body.data.qrCodes[0].id;
    createdQrCodeToken = tblRes.body.data.qrCodes[0].code;

    // Customer scans table QR code -> verifies via tableToken
    const verifyRes = await request(app).get(`/api/qr-codes/verify/${createdTableToken}`);
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.table.tableNumber).toBe('T09');
    expect(verifyRes.body.data.tableToken).toBe(createdTableToken);
  });

  it('Step 6 & 7: Security - Rejects spoofed tableNumber/invalid tableToken; validates DB prices & blocks duplicate orders', async () => {
    // Attempt 1: Spoofed tableNumber without valid tableToken must be REJECTED
    const spoofRes = await request(app)
      .post('/api/orders')
      .send({
        tableNumber: 'T09',
        orderType: 'DINE_IN',
        items: [{ menuItemId: createdMenuItemId, quantity: 1 }],
      });
    expect(spoofRes.status).toBe(400);

    // Attempt 2: Fake tableToken must be REJECTED with 403
    const fakeTokenRes = await request(app)
      .post('/api/orders')
      .send({
        tableToken: 'TBL-FAKE-99999',
        orderType: 'DINE_IN',
        items: [{ menuItemId: createdMenuItemId, quantity: 1 }],
      });
    expect(fakeTokenRes.status).toBe(403);

    // Attempt 3: Valid tableToken + tampered client unitPrice + idempotencyKey
    // Base $9.00 + Variant $7.00 + Extra $1.50 = $17.50 * 2 = $35.00
    const idemKey = `TEST-IDEM-${Date.now()}`;
    const validRes = await request(app)
      .post('/api/orders')
      .send({
        tableToken: createdTableToken,
        idempotencyKey: idemKey,
        orderType: 'DINE_IN',
        customerName: 'Dara Guest',
        specialInstructions: 'No spicy chili',
        items: [
          {
            menuItemId: createdMenuItemId,
            quantity: 2,
            variantId: createdVariantId,
            extraIds: [createdExtraId],
            unitPrice: 0.01, // Tampered frontend price ignored by backend
          },
        ],
      });
    expect(validRes.status).toBe(201);
    expect(validRes.body.data.subtotal).toBe(35.0);
    expect(validRes.body.data.table.tableNumber).toBe('T09');
    expect(validRes.body.data.status).toBe('NEW');
    expect(validRes.body.data.statusHistory.length).toBe(1);

    customerOrderId = validRes.body.data.id;
    customerOrderNumber = validRes.body.data.orderNumber;
    customerTrackingToken = validRes.body.data.trackingToken;

    // Attempt 4: Duplicate submission with same idempotencyKey must NOT create a second order
    const dupRes = await request(app)
      .post('/api/orders')
      .send({
        tableToken: createdTableToken,
        idempotencyKey: idemKey,
        orderType: 'DINE_IN',
        items: [{ menuItemId: createdMenuItemId, quantity: 2 }],
      });
    expect(dupRes.status).toBe(200);
    expect(dupRes.body.duplicatePrevented).toBe(true);
    expect(dupRes.body.data.id).toBe(customerOrderId);
  });

  it('Step 8: Kitchen processes order NEW -> ACCEPTED -> PREPARING -> READY -> COMPLETED and cannot CANCEL', async () => {
    // Kitchen cannot set status to CANCELLED
    const forbidCancel = await request(app)
      .put(`/api/orders/${customerOrderId}/status`)
      .set('Authorization', `Bearer ${kitchenToken}`)
      .send({ status: 'CANCELLED' });
    expect(forbidCancel.status).toBe(403);

    for (const nextStatus of ['ACCEPTED', 'PREPARING', 'READY', 'COMPLETED']) {
      const res = await request(app)
        .put(`/api/orders/${customerOrderId}/status`)
        .set('Authorization', `Bearer ${kitchenToken}`)
        .send({ status: nextStatus });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe(nextStatus);
    }

    // Customer tracks order and sees complete statusHistory
    const trackRes = await request(app).get(`/api/orders/track/${customerTrackingToken}`);
    expect(trackRes.status).toBe(200);
    expect(trackRes.body.data.status).toBe('COMPLETED');
    expect(trackRes.body.data.statusHistory.length).toBe(5);
  });

  it('Step 9: Sandbox payment verification & Admin reports/dashboard today metrics', async () => {
    const payRes = await request(app).post('/api/payments').send({
      orderId: customerOrderId,
      paymentMethod: 'ONLINE_SANDBOX',
    });
    expect(payRes.status).toBe(201);
    expect(payRes.body.data.status).toBe('PENDING');
    createdPaymentId = payRes.body.data.id;

    const confirmRes = await request(app)
      .post(`/api/payments/${createdPaymentId}/confirm`)
      .send({
        outcome: 'SUCCESS',
        providerConfirmationToken: payRes.body.data.sandboxSession.confirmationToken,
      });
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.data.status).toBe('PAID');

    const dashRes = await request(app)
      .get('/api/reports/dashboard')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(dashRes.status).toBe(200);
    expect(dashRes.body.data.summary.ordersToday).toBeGreaterThan(0);
    expect(dashRes.body.data.summary.salesToday).toBeGreaterThan(0);

    const salesRes = await request(app)
      .get('/api/reports/sales?period=daily')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(salesRes.status).toBe(200);
    expect(salesRes.body.data.overview.totalRevenue).toBeGreaterThan(0);

    // Regenerating QR code invalidates old tableToken
    const regenRes = await request(app)
      .put(`/api/qr-codes/${createdQrCodeId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ regenerate: true });
    expect(regenRes.status).toBe(200);
    const oldVerifyRes = await request(app).get(`/api/qr-codes/verify/${createdTableToken}`);
    expect(oldVerifyRes.status).toBe(404);
  });
});
