const { prisma } = require('../config/db');

async function logAudit({ userId = null, action, entityType, entityId = null, details = null, ipAddress = null }) {
  try {
    await prisma.auditLog.create({
      data: {
        userId,
        action,
        entityType,
        entityId: entityId ? String(entityId) : null,
        details: typeof details === 'object' ? JSON.stringify(details) : details,
        ipAddress,
      },
    });
  } catch (err) {
    // Do not block primary operation if audit log fails
    console.error('Audit log warning:', err.message);
  }
}

module.exports = { logAudit };
