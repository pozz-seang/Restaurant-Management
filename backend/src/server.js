const http = require('http');
const os = require('os');
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const { app, allowedOrigins } = require('./app');
const { initDatabase } = require('./config/db');
const { seedDatabase } = require('../prisma/seed');
const { initSocket } = require('./sockets/socketManager');

const PORT = process.env.PORT || 5000;

function getLocalLanIp() {
  const interfaces = os.networkInterfaces();
  // 1. Prefer Wi-Fi / WLAN adapter first
  for (const name of Object.keys(interfaces)) {
    if (/wi-?fi|wlan|wireless/i.test(name)) {
      for (const iface of interfaces[name] || []) {
        if (iface.family === 'IPv4' && !iface.internal && !iface.address.startsWith('169.254.')) {
          return iface.address;
        }
      }
    }
  }
  // 2. Otherwise pick non-virtual IPv4 adapter
  for (const name of Object.keys(interfaces)) {
    if (/vmware|vbox|virtualbox|vethernet|wsl|docker/i.test(name)) continue;
    for (const iface of interfaces[name] || []) {
      if (
        iface.family === 'IPv4' &&
        !iface.internal &&
        !iface.address.startsWith('169.254.') &&
        iface.address !== '192.168.56.1'
      ) {
        return iface.address;
      }
    }
  }
  return 'localhost';
}

async function startServer() {
  await initDatabase();
  await seedDatabase({ disconnect: false });

  const server = http.createServer(app);
  initSocket(server, '*');

  const lanIp = getLocalLanIp();
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`====================================================================`);
    console.log(`Restaurant Management Backend & Socket.IO Server running on port ${PORT}`);
    console.log(`Local PC API:     http://localhost:${PORT}/api`);
    console.log(`Phone Wi-Fi API:  http://${lanIp}:${PORT}/api`);
    console.log(`Phone Menu URL:   http://${lanIp}:5173/menu`);
    console.log(`====================================================================`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
