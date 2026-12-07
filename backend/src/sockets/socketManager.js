const { Server } = require('socket.io');

let io = null;

function initSocket(httpServer, allowedOrigins) {
  io = new Server(httpServer, {
    cors: {
      origin: allowedOrigins || '*',
      methods: ['GET', 'POST', 'PUT', 'DELETE'],
      credentials: true,
    },
  });

  io.on('connection', (socket) => {
    socket.on('join:role', (role) => {
      if (role) {
        socket.join(`role:${String(role).toUpperCase()}`);
      }
    });

    socket.on('join:kitchen', () => {
      socket.join('role:KITCHEN');
    });

    socket.on('join:admin', () => {
      socket.join('role:ADMIN');
    });

    socket.on('join:cashier', () => {
      socket.join('role:CASHIER');
    });

    socket.on('join:order', (trackingToken) => {
      if (trackingToken) {
        socket.join(`order:${trackingToken}`);
      }
    });

    socket.on('join:table', (tableNumber) => {
      if (tableNumber) {
        socket.join(`table:${tableNumber}`);
      }
    });
  });

  return io;
}

function getIO() {
  return io;
}

function emitOrderEvent(eventName, orderPayload) {
  if (!io) return;
  io.to('role:KITCHEN')
    .to('role:ADMIN')
    .to('role:SUPER_ADMIN')
    .to('role:CASHIER')
    .emit(eventName, orderPayload);
  if (orderPayload && orderPayload.trackingToken) {
    io.to(`order:${orderPayload.trackingToken}`).emit(eventName, orderPayload);
  }
  if (orderPayload && orderPayload.orderNumber) {
    io.to(`order:${orderPayload.orderNumber}`).emit(eventName, orderPayload);
  }
  if (orderPayload && orderPayload.table && orderPayload.table.tableNumber) {
    io.to(`table:${orderPayload.table.tableNumber}`).emit(eventName, orderPayload);
  }
}

function emitTableEvent(eventName, tablePayload) {
  if (!io) return;
  io.emit(eventName, tablePayload);
}

function emitReservationEvent(eventName, reservationPayload) {
  if (!io) return;
  io.to('role:ADMIN')
    .to('role:SUPER_ADMIN')
    .to('role:CASHIER')
    .emit(eventName, reservationPayload);
}

function emitNotificationToRoles(roles, notificationPayload) {
  if (!io || !Array.isArray(roles)) return;
  let broadcaster = io;
  for (const r of roles) {
    broadcaster = broadcaster.to(`role:${String(r).toUpperCase()}`);
  }
  broadcaster.emit('notification:new', notificationPayload);
}

function emitInventoryEvent(eventName, payload) {
  if (!io) return;
  io.to('role:KITCHEN')
    .to('role:ADMIN')
    .to('role:SUPER_ADMIN')
    .emit(eventName, payload);
}

module.exports = {
  initSocket,
  getIO,
  emitOrderEvent,
  emitTableEvent,
  emitReservationEvent,
  emitNotificationToRoles,
  emitInventoryEvent,
};
