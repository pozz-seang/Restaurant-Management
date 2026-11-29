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
  });
});
