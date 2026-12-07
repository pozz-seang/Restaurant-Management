import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.USE_PGLITE = 'true';

const { app } = require('../src/app');
const { initDatabase } = require('../src/config/db');
const { seedDatabase } = require('../prisma/seed');

describe('SRE KHMER Live Table Booking, Concurrency, Notifications & Cashier Suite', () => {
  let adminToken = '';
  let cashierToken = '';
  let kitchenToken = '';
  let customerToken = '';
  let tableId = '';
  let tableNumber = '';
  let reservationId = '';
  let reservationNumber = '';
  let deliveryOrderId = '';

  beforeAll(async () => {
    await initDatabase();
    await seedDatabase({ disconnect: false });

    const [adminRes, cashierRes, kitchenRes] = await Promise.all([
      request(app).post('/api/auth/login').send({
        email: 'admin@srekhmer.com',
        password: 'Password123!',
      }),
      request(app).post('/api/auth/login').send({
        email: 'cashier@srekhmer.com',
        password: 'Password123!',
      }),
      request(app).post('/api/auth/login').send({
        email: 'kitchen@srekhmer.com',
        password: 'Password123!',
      }),
    ]);

    adminToken = adminRes.body.data.token;
    cashierToken = cashierRes.body.data.token;
    kitchenToken = kitchenRes.body.data.token;

    const tblRes = await request(app).get('/api/tables?includeInactive=false');
    const fourSeatTable = tblRes.body.data.find((t) => t.capacity >= 4 && t.isActive);
    tableId = fourSeatTable.id;
    tableNumber = fourSeatTable.tableNumber;
  }, 60000);

  it('1. Customer registration & login works and enforces CUSTOMER role', async () => {
    const email = `guest.${Date.now()}@srekhmer.com`;
    const regRes = await request(app).post('/api/auth/register').send({
      fullName: 'Bopha Meas',
      email,
      phone: '+855 12 777 888',
      password: 'Password123!',
      roleName: 'ADMIN', // Must be ignored for public registration
    });
    expect(regRes.status).toBe(201);
    expect(regRes.body.data.user.role).toBe('CUSTOMER');
    customerToken = regRes.body.data.token;

    const loginRes = await request(app).post('/api/auth/login').send({
      email,
      password: 'Password123!',
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.user.fullName).toBe('Bopha Meas');
  });

  it('2. Real-time availability checks date/time/guests and excludes PII publicly', async () => {
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const availRes = await request(app).get(
      `/api/tables/availability?date=${tomorrow}&time=18:30&guests=4`
    );
    expect(availRes.status).toBe(200);
    const target = availRes.body.data.tables.find((t) => t.id === tableId);
    expect(target).toBeTruthy();
    expect(target.bookingStatus).toBe('AVAILABLE');
    expect(target.isBookable).toBe(true);

    // Public tables endpoint must not expose customer names/phones
    const publicTblRes = await request(app).get('/api/tables');
    expect(publicTblRes.status).toBe(200);
    for (const t of publicTblRes.body.data) {
      for (const r of t.reservations || []) {
        expect(r.customerName).toBeUndefined();
        expect(r.customerPhone).toBeUndefined();
      }
    }
  });

  it('3. Simultaneous booking attempts for the same table & time allow only 1 winner and reject conflicts', async () => {
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

    const payloadA = {
      tableId,
      date: tomorrow,
      time: '19:00',
      guestCount: 4,
      customerName: 'Dara Simultaneous A',
      customerPhone: '+855 12 111 222',
      notes: 'Window seat please',
    };
    const payloadB = {
      tableId,
      date: tomorrow,
      time: '19:30', // Overlaps 19:00 + 90m + 15m buffer
      guestCount: 3,
      customerName: 'Srey Simultaneous B',
      customerPhone: '+855 12 333 444',
    };

    const [resA, resB] = await Promise.all([
      request(app)
        .post('/api/tables/reservations')
        .set('Authorization', `Bearer ${customerToken}`)
        .send(payloadA),
      request(app).post('/api/tables/reservations').send(payloadB),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const winner = resA.status === 201 ? resA.body.data : resB.body.data;
    expect(winner.status).toBe('CONFIRMED'); // Auto-approved
    expect(winner.reservationNumber).toMatch(/^RES-/);
    reservationId = winner.id;
    reservationNumber = winner.reservationNumber;

    // Booking for the NEXT day (same table) must still be AVAILABLE!
    const dayAfter = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    const dayAfterRes = await request(app).get(
      `/api/tables/availability?date=${dayAfter}&time=19:00&guests=4`
    );
    const dayAfterTbl = dayAfterRes.body.data.tables.find((t) => t.id === tableId);
    expect(dayAfterTbl.bookingStatus).toBe('AVAILABLE');
    expect(dayAfterTbl.isBookable).toBe(true);
  });

  it('4. Admin & Cashier receive reservation notification after commit; Kitchen is isolated from reservation PII', async () => {
    const [adminNotifs, cashierNotifs, kitchenNotifs] = await Promise.all([
      request(app).get('/api/notifications').set('Authorization', `Bearer ${adminToken}`),
      request(app).get('/api/notifications').set('Authorization', `Bearer ${cashierToken}`),
      request(app).get('/api/notifications').set('Authorization', `Bearer ${kitchenToken}`),
    ]);

    expect(adminNotifs.status).toBe(200);
    expect(cashierNotifs.status).toBe(200);

    const adminMatch = adminNotifs.body.data.find(
      (n) => n.type === 'RESERVATION_NEW' && n.reservationId === reservationId
    );
    const cashierMatch = cashierNotifs.body.data.find(
      (n) => n.type === 'RESERVATION_NEW' && n.reservationId === reservationId
    );
    expect(adminMatch).toBeTruthy();
    expect(cashierMatch).toBeTruthy();
    expect(adminMatch.title).toContain(reservationNumber);
    expect(adminMatch.message).toContain(tableNumber);
    const meta = JSON.parse(adminMatch.metadata || '{}');
    expect(meta.reservationNumber).toBe(reservationNumber);
    expect(meta.tableNumber).toBe(tableNumber);

    const kitchenMatch = kitchenNotifs.body.data.find((n) => n.type === 'RESERVATION_NEW');
    expect(kitchenMatch).toBeUndefined();

    // Kitchen cannot list or modify reservations
    const kitchenResList = await request(app)
      .get('/api/reservations')
      .set('Authorization', `Bearer ${kitchenToken}`);
    expect(kitchenResList.status).toBe(403);

    const kitchenMarkArrived = await request(app)
      .put(`/api/reservations/${reservationId}/status`)
      .set('Authorization', `Bearer ${kitchenToken}`)
      .send({ status: 'ARRIVED' });
    expect(kitchenMarkArrived.status).toBe(403);
  });

  it('5. Cashier manages reservation lifecycle (ARRIVED -> COMPLETED) and settles Delivery order with discount & KHQR', async () => {
    const arriveRes = await request(app)
      .put(`/api/reservations/${reservationId}/status`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ status: 'ARRIVED' });
    expect(arriveRes.status).toBe(200);
    expect(arriveRes.body.data.status).toBe('ARRIVED');

    const completeRes = await request(app)
      .put(`/api/reservations/${reservationId}/status`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ status: 'COMPLETED' });
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.data.status).toBe('COMPLETED');

    // Place a DELIVERY order as customer, walk Kitchen through SERVED, Cashier applies discount & pays via KHQR
    const menuRes = await request(app).get('/api/menu');
    const firstDish = menuRes.body.data[0];

    const ordRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({
        orderType: 'DELIVERY',
        deliveryAddress: 'Street 240, Phnom Penh',
        customerName: 'Bopha Meas',
        customerPhone: '+855 12 777 888',
        items: [{ menuItemId: firstDish.id, quantity: 2 }],
      });
    expect(ordRes.status).toBe(201);
    deliveryOrderId = ordRes.body.data.id;

    for (const st of ['ACCEPTED', 'PREPARING', 'READY', 'SERVED']) {
      const kRes = await request(app)
        .put(`/api/orders/${deliveryOrderId}/status`)
        .set('Authorization', `Bearer ${kitchenToken}`)
        .send({ status: st });
      expect(kRes.status).toBe(200);
      expect(kRes.body.data.status).toBe(st);
    }

    const discRes = await request(app)
      .put(`/api/orders/${deliveryOrderId}/discount`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ discountAmount: 2.0, discountReason: 'Loyalty discount' });
    expect(discRes.status).toBe(200);
    expect(discRes.body.data.discountAmount).toBe(2);

    const payRes = await request(app)
      .post('/api/payments')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        orderId: deliveryOrderId,
        paymentMethod: 'KHQR',
        confirmImmediately: true,
        completeOrder: true,
      });
    expect(payRes.status).toBe(201);
    expect(payRes.body.data.status).toBe('PAID');
    expect(payRes.body.data.transactions.length).toBeGreaterThan(0);

    const finalOrderRes = await request(app).get(`/api/orders/${deliveryOrderId}`);
    expect(finalOrderRes.body.data.paymentStatus).toBe('PAID');
    expect(finalOrderRes.body.data.status).toBe('COMPLETED');
    expect(finalOrderRes.body.data.orderOrigin).toBe('DELIVERY');
  });

  it('6. Dashboard scopes sensitive all-time metrics by role and uses Asia/Phnom_Penh UTC+7 timezone', async () => {
    const [adminDash, cashierDash] = await Promise.all([
      request(app).get('/api/reports/dashboard').set('Authorization', `Bearer ${adminToken}`),
      request(app).get('/api/reports/dashboard').set('Authorization', `Bearer ${cashierToken}`),
    ]);

    expect(adminDash.status).toBe(200);
    expect(adminDash.body.data.timezone).toBe('Asia/Phnom_Penh');
    expect(adminDash.body.data.summary.totalSales).toBeDefined();
    expect(adminDash.body.data.summary.totalMenuItems).toBeGreaterThan(0);
    expect(adminDash.body.data.salesChart.length).toBeGreaterThanOrEqual(7);

    expect(cashierDash.status).toBe(200);
    expect(cashierDash.body.data.roleScope).toBe('CASHIER');
    expect(cashierDash.body.data.summary.salesToday).toBeDefined();
    expect(cashierDash.body.data.summary.totalSales).toBeUndefined();
    expect(cashierDash.body.data.summary.totalMenuItems).toBeUndefined();
    expect(cashierDash.body.data.salesChart).toEqual([]);
  });

  it('7. State machine blocks cancelling COMPLETED/PAID orders via dropdown/cancel and requires Void / Refund', async () => {
    const directStatusCancel = await request(app)
      .put(`/api/orders/${deliveryOrderId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'CANCELLED' });
    expect(directStatusCancel.status).toBe(400);

    const directCancel = await request(app)
      .post(`/api/orders/${deliveryOrderId}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Try direct cancel' });
    expect(directCancel.status).toBe(400);

    const badVoid = await request(app)
      .post(`/api/orders/${deliveryOrderId}/void-refund`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ reason: 'no' });
    expect(badVoid.status).toBe(400);

    const voidRes = await request(app)
      .post(`/api/orders/${deliveryOrderId}/void-refund`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ reason: 'Customer returned unopened order' });
    expect(voidRes.status).toBe(200);
    expect(voidRes.body.data.status).toBe('CANCELLED');
    expect(voidRes.body.data.paymentStatus).toBe('REFUNDED');
  });

  it('8. Percentage discount math, idempotent payment submission, and inactive table protection work cleanly', async () => {
    const [menuRes, availTblRes] = await Promise.all([
      request(app).get('/api/menu'),
      request(app).get('/api/tables?includeInactive=false'),
    ]);
    const dish = menuRes.body.data.find((i) => i.isAvailable);
    const cleanTable = availTblRes.body.data.find(
      (t) => t.status === 'AVAILABLE' && t.isActive && !t.activeOrder
    );
    expect(cleanTable).toBeTruthy();
    const testTableId = cleanTable.id;

    // Inactive table test
    const deactRes = await request(app)
      .put(`/api/tables/${testTableId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false });
    expect(deactRes.status).toBe(200);
    expect(deactRes.body.data.status).toBe('UNAVAILABLE');

    const inactiveOrdAttempt = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        orderType: 'DINE_IN',
        tableId: testTableId,
        items: [{ menuItemId: dish.id, quantity: 1 }],
      });
    expect(inactiveOrdAttempt.status).toBe(403);

    // Re-activate table cleanly
    const reactRes = await request(app)
      .put(`/api/tables/${testTableId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: true });
    expect(reactRes.status).toBe(200);
    expect(reactRes.body.data.status).toBe('AVAILABLE');

    // Create POS Walk-In order & test 10% discount + duplicate payment prevention
    const posOrdRes = await request(app)
      .post('/api/orders')
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({
        orderType: 'DINE_IN',
        tableId: testTableId,
        customerName: 'Walk-In Guest',
        items: [{ menuItemId: dish.id, quantity: 2 }],
      });
    expect(posOrdRes.status).toBe(201);
    const posOrder = posOrdRes.body.data;
    expect(posOrder.orderOrigin).toBe('WALK_IN');

    const gross = Number(
      (Number(posOrder.subtotal) + Number(posOrder.taxAmount) + Number(posOrder.serviceChargeAmount)).toFixed(2)
    );
    const pctRes = await request(app)
      .put(`/api/orders/${posOrder.id}/discount`)
      .set('Authorization', `Bearer ${cashierToken}`)
      .send({ discountType: 'PERCENT', discountValue: 10 });
    expect(pctRes.status).toBe(200);
    const expectedDisc = Number((gross * 0.1).toFixed(2));
    expect(pctRes.body.data.discountAmount).toBe(expectedDisc);
    expect(pctRes.body.data.totalAmount).toBe(Number((gross - expectedDisc).toFixed(2)));

    // Concurrent duplicate payment submissions (row lock stops 2nd)
    const [p1, p2] = await Promise.all([
      request(app)
        .post('/api/payments')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          orderId: posOrder.id,
          paymentMethod: 'CASH',
          confirmImmediately: true,
          completeOrder: true,
        }),
      request(app)
        .post('/api/payments')
        .set('Authorization', `Bearer ${cashierToken}`)
        .send({
          orderId: posOrder.id,
          paymentMethod: 'CASH',
          confirmImmediately: true,
          completeOrder: true,
        }),
    ]);
    const statuses = [p1.status, p2.status].sort();
    expect(statuses).toEqual([201, 400]);

    // Table returns to AVAILABLE once its active order is settled and completed
    const afterTblRes = await request(app).get('/api/tables?includeInactive=true');
    const updatedTbl = afterTblRes.body.data.find((t) => t.id === testTableId);
    expect(updatedTbl.status).toBe('AVAILABLE');
  });

  it('9. [UI-7, UI-9, UI-10] Enforces max qty 50, operating hours 07:00-22:00, and Cambodian phone validation', async () => {
    const [menuRes, availTblRes] = await Promise.all([
      request(app).get('/api/menu'),
      request(app).get('/api/tables?includeInactive=false'),
    ]);
    const dish = menuRes.body.data.find((i) => i.isAvailable);
    const cleanTbl = availTblRes.body.data.find((t) => t.isActive);

    // Qty > 50 rejected on server
    const overQtyRes = await request(app)
      .post('/api/orders')
      .send({
        orderType: 'TAKEAWAY',
        customerName: 'Bulk Test',
        customerPhone: '012 345 678',
        items: [{ menuItemId: dish.id, quantity: 51 }],
      });
    expect(overQtyRes.status).toBe(400);

    // Invalid Cambodian phone rejected
    const badPhoneRes = await request(app)
      .post('/api/orders')
      .send({
        orderType: 'TAKEAWAY',
        customerName: 'Phone Test',
        customerPhone: 'abc',
        items: [{ menuItemId: dish.id, quantity: 1 }],
      });
    expect(badPhoneRes.status).toBe(400);

    // Operating hours outside 07:00 - 22:00 rejected
    const futureDate = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const tooEarlyRes = await request(app)
      .post('/api/tables/reservations')
      .send({
        tableId: cleanTbl.id,
        customerName: 'Early Guest',
        customerPhone: '012 345 678',
        guestCount: 2,
        date: futureDate,
        time: '06:00',
        durationMinutes: 90,
      });
    expect(tooEarlyRes.status).toBe(400);

    const endsLateRes = await request(app)
      .post('/api/tables/reservations')
      .send({
        tableId: cleanTbl.id,
        customerName: 'Late Guest',
        customerPhone: '០១២ ៣៤៥ ៦៧៨',
        guestCount: 2,
        date: futureDate,
        time: '21:30',
        durationMinutes: 90,
      });
    expect(endsLateRes.status).toBe(400);

    // Valid slot inside operating hours succeeds with Khmer digits normalized
    const validRes = await request(app)
      .post('/api/tables/reservations')
      .send({
        tableId: cleanTbl.id,
        customerName: 'Khmer Digits Guest',
        customerPhone: '០១២ ៣៤៥ ៦៧៨',
        guestCount: 2,
        date: futureDate,
        time: '18:00',
        durationMinutes: 90,
      });
    expect(validRes.status).toBe(201);
    expect(validRes.body.data.customerPhone).toBe('+85512345678');
  });

  it('10. [M-2, M-3, M-5b] Verifies QR codes case-insensitively, persists delivery lat/lng, and snapshots KHR', async () => {
    const qrListRes = await request(app)
      .get('/api/qr-codes')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(qrListRes.status).toBe(200);
    const t01Qr = qrListRes.body.data.find((q) => q.table?.tableNumber === 'T01');
    expect(t01Qr).toBeTruthy();

    const qrLower = await request(app).get(
      `/api/qr-codes/verify/${encodeURIComponent(t01Qr.code.toLowerCase())}`
    );
    expect(qrLower.status).toBe(200);
    expect(qrLower.body.data.table.tableNumber).toBe('T01');

    // Also verify unique >= 6-char suffix of tableToken
    const tokenSuffix = t01Qr.table.tableToken.slice(-8).toLowerCase();
    const suffixRes = await request(app).get(`/api/qr-codes/verify/${tokenSuffix}`);
    expect(suffixRes.status).toBe(200);
    expect(suffixRes.body.data.table.tableNumber).toBe('T01');

    const menuRes = await request(app).get('/api/menu');
    const dish = menuRes.body.data.find((i) => i.isAvailable);

    const delivRes = await request(app)
      .post('/api/orders')
      .send({
        orderType: 'DELIVERY',
        customerName: 'Pin Guest',
        customerPhone: '+855 12 888 999',
        deliveryAddress: 'St 240, Daun Penh, Phnom Penh',
        deliveryLat: 11.5564,
        deliveryLng: 104.9282,
        deliveryNote: 'Blue gate near corner',
        items: [{ menuItemId: dish.id, quantity: 2 }],
      });
    expect(delivRes.status).toBe(201);
    const created = delivRes.body.data;
    expect(created.deliveryLat).toBeCloseTo(11.5564, 4);
    expect(created.deliveryLng).toBeCloseTo(104.9282, 4);
    expect(created.deliveryNote).toBe('Blue gate near corner');
    expect(created.exchangeRateKhr).toBe(4100);
    const expectedKhr = Math.round((Number(created.totalAmount) * 4100) / 100) * 100;
    expect(created.totalAmountKhr).toBe(expectedKhr);
  });

  it('11. [M-4] Isolates guest device history, excludes SK-DEMO rows, guards order# lookup with phone, and claims guest orders on login', async () => {
    const menuRes = await request(app).get('/api/menu');
    const dish = menuRes.body.data.find((i) => i.isAvailable);
    const guestA = 'guest-uuid-aaaa-1111';
    const guestB = 'guest-uuid-bbbb-2222';

    const ordARes = await request(app)
      .post('/api/orders')
      .send({
        orderType: 'TAKEAWAY',
        guestToken: guestA,
        customerName: 'Guest A',
        customerPhone: '012 999 001',
        items: [{ menuItemId: dish.id, quantity: 1 }],
      });
    expect(ordARes.status).toBe(201);
    const ordA = ordARes.body.data;
    expect(ordA.trackingToken).toMatch(/^SK-[0-9A-F]{12}$/);

    // Guest B must NOT see Guest A or any SK-DEMO-* orders
    const histB = await request(app).get(`/api/orders/history?guestToken=${guestB}`);
    expect(histB.status).toBe(200);
    expect(histB.body.data.length).toBe(0);

    // Guest A sees only its own non-demo order
    const histA = await request(app).get(`/api/orders/history?guestToken=${guestA}`);
    expect(histA.status).toBe(200);
    expect(histA.body.data.some((o) => o.id === ordA.id)).toBe(true);
    expect(histA.body.data.some((o) => o.isDemo === true || o.orderNumber.startsWith('SK-DEMO'))).toBe(
      false
    );

    // Tracking by sequential orderNumber without matching phone is blocked (404)
    const noPhoneTrack = await request(app).get(`/api/orders/track/${ordA.orderNumber}`);
    expect(noPhoneTrack.status).toBe(404);

    // Tracking by orderNumber WITH matching phone succeeds
    const withPhoneTrack = await request(app).get(
      `/api/orders/track/${ordA.orderNumber}?phone=012999001`
    );
    expect(withPhoneTrack.status).toBe(200);
    expect(withPhoneTrack.body.data.id).toBe(ordA.id);

    // Customer registers & claims Guest A orders
    const regCust = await request(app).post('/api/auth/register').send({
      fullName: 'Claim Tester',
      email: `claim.${Date.now()}@srekhmer.com`,
      phone: '012999001',
      password: 'Password123!',
    });
    expect(regCust.status).toBe(201);
    customerToken = regCust.body.data.token;

    const claimRes = await request(app)
      .post('/api/orders/claim-guest')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ guestToken: guestA });
    expect(claimRes.status).toBe(200);
    expect(claimRes.body.data.claimedCount).toBe(1);

    const myOrdersRes = await request(app)
      .get('/api/orders/my')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(myOrdersRes.status).toBe(200);
    expect(myOrdersRes.body.data.some((o) => o.id === ordA.id)).toBe(true);
  });

  it('12. [CH-1] Head Chef transitions PREPARING -> READY reliably even under concurrent taps', async () => {
    const menuRes = await request(app).get('/api/menu');
    const dish = menuRes.body.data.find((i) => i.isAvailable);

    const kOrdRes = await request(app)
      .post('/api/orders')
      .send({
        orderType: 'TAKEAWAY',
        customerName: 'Chef Order',
        customerPhone: '012 333 444',
        items: [{ menuItemId: dish.id, quantity: 1 }],
      });
    expect(kOrdRes.status).toBe(201);
    const kOrdId = kOrdRes.body.data.id;

    await request(app)
      .put(`/api/orders/${kOrdId}/status`)
      .set('Authorization', `Bearer ${kitchenToken}`)
      .send({ status: 'ACCEPTED' });
    await request(app)
      .put(`/api/orders/${kOrdId}/status`)
      .set('Authorization', `Bearer ${kitchenToken}`)
      .send({ status: 'PREPARING' });

    const [r1, r2] = await Promise.all([
      request(app)
        .put(`/api/orders/${kOrdId}/status`)
        .set('Authorization', `Bearer ${kitchenToken}`)
        .send({ status: 'READY' }),
      request(app)
        .put(`/api/orders/${kOrdId}/status`)
        .set('Authorization', `Bearer ${kitchenToken}`)
        .send({ status: 'READY' }),
    ]);

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r1.body.data.status).toBe('READY');
    expect(r2.body.data.status).toBe('READY');
    expect(r1.body.data.readyAt).toBeTruthy();
  });

  it('13. [CH-2] Kitchen IngredientStock enforces RBAC, supports Low/Out filters and atomic stock adjustments', async () => {
    const custDenied = await request(app)
      .get('/api/ingredients')
      .set('Authorization', `Bearer ${customerToken}`);
    expect(custDenied.status).toBe(403);

    const listRes = await request(app)
      .get('/api/ingredients')
      .set('Authorization', `Bearer ${kitchenToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.length).toBeGreaterThan(0);

    const createRes = await request(app)
      .post('/api/ingredients')
      .set('Authorization', `Bearer ${kitchenToken}`)
      .send({
        name: 'Kampot Black Pepper',
        nameKh: 'ម្រេចកំពត',
        category: 'Spices',
        unit: 'kg',
        quantity: 2,
        lowStockThreshold: 3,
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.data.stockStatus).toBe('LOW');

    const lowRes = await request(app)
      .get('/api/ingredients?filter=LOW&search=Kampot')
      .set('Authorization', `Bearer ${kitchenToken}`);
    expect(lowRes.status).toBe(200);
    expect(lowRes.body.data.some((i) => i.id === createRes.body.data.id)).toBe(true);

    // Adjust -5 clamps cleanly at 0 (OUT)
    const zeroRes = await request(app)
      .post(`/api/ingredients/${createRes.body.data.id}/adjust`)
      .set('Authorization', `Bearer ${kitchenToken}`)
      .send({ delta: -5 });
    expect(zeroRes.status).toBe(200);
    expect(zeroRes.body.data.quantity).toBe(0);
    expect(zeroRes.body.data.stockStatus).toBe('OUT');
  });
});
