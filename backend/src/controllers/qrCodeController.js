const os = require('os');
const crypto = require('crypto');
const QRCode = require('qrcode');
const PDFDocument = require('pdfkit');
const { z } = require('zod');
const { prisma } = require('../config/db');
const { logAudit } = require('../utils/auditLogger');

function generateSecureToken(prefix = 'TBL') {
  return `${prefix}-${crypto.randomBytes(10).toString('hex').toUpperCase()}`;
}

function getLocalLanIp() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    if (/wi-?fi|wlan|wireless/i.test(name)) {
      for (const iface of interfaces[name] || []) {
        if (iface.family === 'IPv4' && !iface.internal && !iface.address.startsWith('169.254.')) {
          return iface.address;
        }
      }
    }
  }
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

function resolveLanTargetUrl(rawUrl) {
  if (!rawUrl) return rawUrl;
  const configuredFrontendUrl = process.env.FRONTEND_URL?.trim().replace(/\/+$/, '');
  const isLocalOrPrivateOrigin =
    /^https?:\/\/(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|192\.168\.\d+\.\d+)(:\d+)?(\/|$)/i;

  if (
    configuredFrontendUrl &&
    !isLocalOrPrivateOrigin.test(configuredFrontendUrl) &&
    isLocalOrPrivateOrigin.test(rawUrl)
  ) {
    return rawUrl.replace(/^https?:\/\/[^/]+/i, configuredFrontendUrl);
  }

  const lanIp = getLocalLanIp();
  if (lanIp && lanIp !== 'localhost') {
    return rawUrl.replace(/\/\/(localhost|127\.0\.0\.1)(:\d+)?/i, `//${lanIp}$2`);
  }
  return rawUrl;
}

function buildTableTargetUrl(baseUrl, tableToken, qrCode) {
  if (tableToken) {
    return `${baseUrl}/menu?table=${tableToken}`;
  }
  return `${baseUrl}/menu?qr=${qrCode}`;
}

async function attachQrDataUrl(qrRecord) {
  const effectiveUrl = resolveLanTargetUrl(qrRecord.targetUrl);
  const qrDataUrl = await QRCode.toDataURL(effectiveUrl, {
    width: 400,
    margin: 2,
    color: {
      dark: '#1e1b4b',
      light: '#ffffff',
    },
  });
  return {
    ...qrRecord,
    targetUrl: effectiveUrl,
    qrDataUrl,
  };
}

async function getQrCodes(_req, res, next) {
  try {
    const qrCodes = await prisma.qrCode.findMany({
      include: { table: true },
      orderBy: [{ type: 'asc' }, { label: 'asc' }],
    });

    const enriched = await Promise.all(qrCodes.map(attachQrDataUrl));

    return res.json({
      success: true,
      data: enriched,
    });
  } catch (err) {
    next(err);
  }
}

async function getQrCodeById(req, res, next) {
  try {
    const { id } = req.params;
    const qr = await prisma.qrCode.findUnique({
      where: { id },
      include: { table: true },
    });

    if (!qr) {
      return res.status(404).json({ success: false, message: 'QR Code not found.' });
    }

    const enriched = await attachQrDataUrl(qr);
    return res.json({ success: true, data: enriched });
  } catch (err) {
    next(err);
  }
}

async function verifyQrCode(req, res, next) {
  try {
    const rawToken = String(req.params.code || '').trim();
    if (!rawToken) {
      return res.status(400).json({ success: false, message: 'Missing table or QR token.' });
    }
    const tokenUpper = rawToken.toUpperCase();

    // 1. Check by RestaurantTable.tableToken (exact or unique >=6-char table code suffix)
    let tableByToken = await prisma.restaurantTable.findUnique({
      where: { tableToken: tokenUpper },
      include: {
        qrCodes: { orderBy: { createdAt: 'desc' }, take: 1 },
        restaurant: { include: { settings: true } },
      },
    });

    if (!tableByToken && tokenUpper.length >= 6) {
      const suffixMatches = await prisma.restaurantTable.findMany({
        where: { tableToken: { endsWith: tokenUpper } },
        include: {
          qrCodes: { orderBy: { createdAt: 'desc' }, take: 1 },
          restaurant: { include: { settings: true } },
        },
        take: 2,
      });
      if (suffixMatches.length === 1) {
        tableByToken = suffixMatches[0];
      }
    }

    if (tableByToken) {
      if (!tableByToken.isActive) {
        return res.status(403).json({
          success: false,
          message: 'This table is currently deactivated. Please ask a staff member for assistance.',
        });
      }

      const linkedQr = tableByToken.qrCodes?.[0] || null;
      if (linkedQr && !linkedQr.isActive) {
        return res.status(403).json({
          success: false,
          message: 'This table QR code has been disabled by the restaurant.',
        });
      }

      let scanCount = linkedQr?.scanCount || 0;
      if (linkedQr) {
        const updatedQr = await prisma.qrCode.update({
          where: { id: linkedQr.id },
          data: { scanCount: { increment: 1 }, lastScannedAt: new Date() },
        });
        scanCount = updatedQr.scanCount;
      }

      return res.json({
        success: true,
        data: {
          id: linkedQr?.id || tableByToken.id,
          code: linkedQr?.code || tableByToken.tableToken,
          tableToken: tableByToken.tableToken,
          type: 'TABLE',
          label: linkedQr?.label || `${tableByToken.tableNumber} - ${tableByToken.name}`,
          table: {
            id: tableByToken.id,
            tableNumber: tableByToken.tableNumber,
            name: tableByToken.name,
            capacity: tableByToken.capacity,
            floorZone: tableByToken.floorZone,
            status: tableByToken.status,
            isActive: tableByToken.isActive,
            tableToken: tableByToken.tableToken,
          },
          scanCount,
        },
      });
    }

    // 2. Fallback: Check by QrCode.code case-insensitively (e.g., QR-T04 / qr-t04)
    const qr = await prisma.qrCode.findFirst({
      where: { code: { equals: rawToken, mode: 'insensitive' } },
      include: {
        table: true,
        restaurant: { include: { settings: true } },
      },
    });

    if (!qr) {
      return res.status(404).json({
        success: false,
        message: 'Invalid or expired table QR code.',
      });
    }

    if (!qr.isActive) {
      return res.status(403).json({
        success: false,
        message: 'This QR code has been disabled by the restaurant.',
      });
    }

    if (qr.table && !qr.table.isActive) {
      return res.status(403).json({
        success: false,
        message: 'This table is currently deactivated.',
      });
    }

    const updated = await prisma.qrCode.update({
      where: { id: qr.id },
      data: {
        scanCount: { increment: 1 },
        lastScannedAt: new Date(),
      },
      include: {
        table: true,
      },
    });

    return res.json({
      success: true,
      data: {
        id: updated.id,
        code: updated.code,
        tableToken: updated.table?.tableToken || null,
        type: updated.type,
        label: updated.label,
        table: updated.table,
        scanCount: updated.scanCount,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function createQrCode(req, res, next) {
  try {
    const schema = z.object({
      tableId: z.string().optional().nullable(),
      label: z.string().optional(),
      type: z.enum(['RESTAURANT', 'TABLE']).optional().default('TABLE'),
      frontendBaseUrl: z.string().optional(),
    });

    const parsed = schema.parse(req.body);
    const restaurant = await prisma.restaurant.findFirst();
    if (!restaurant) {
      return res.status(400).json({ success: false, message: 'Restaurant not initialized.' });
    }

    const lanIp = getLocalLanIp();
    const defaultBase = `http://${lanIp}:5173`;
    const baseUrl = resolveLanTargetUrl(parsed.frontendBaseUrl || process.env.FRONTEND_URL || defaultBase);
    let table = null;

    if (parsed.tableId) {
      table = await prisma.restaurantTable.findUnique({ where: { id: parsed.tableId } });
      if (!table) {
        return res.status(404).json({ success: false, message: 'Assigned table not found.' });
      }
      if (!table.tableToken) {
        table = await prisma.restaurantTable.update({
          where: { id: table.id },
          data: { tableToken: generateSecureToken('TBL') },
        });
      }
    }

    const code = table ? generateSecureToken(`QR-${table.tableNumber}`) : generateSecureToken('QR-MENU');
    const label = parsed.label || (table ? `${table.tableNumber} - ${table.name}` : 'Main Restaurant Digital Menu');
    const targetUrl = table
      ? buildTableTargetUrl(baseUrl, table.tableToken, code)
      : `${baseUrl}/menu?qr=${code}`;

    const created = await prisma.qrCode.create({
      data: {
        restaurantId: restaurant.id,
        tableId: table ? table.id : null,
        code,
        label,
        type: table ? 'TABLE' : parsed.type,
        targetUrl,
        isActive: true,
      },
      include: { table: true },
    });

    const enriched = await attachQrDataUrl(created);

    await logAudit({
      userId: req.user?.id,
      action: 'CREATE_QR_CODE',
      entityType: 'QrCode',
      entityId: created.id,
      details: { code: created.code, label: created.label, tableId: table?.id || null },
      ipAddress: req.ip,
    });

    return res.status(201).json({
      success: true,
      message: 'QR Code generated successfully',
      data: enriched,
    });
  } catch (err) {
    next(err);
  }
}

async function updateQrCode(req, res, next) {
  try {
    const { id } = req.params;
    const { isActive, label, regenerate, frontendBaseUrl } = req.body;

    const existing = await prisma.qrCode.findUnique({
      where: { id },
      include: { table: true },
    });

    if (!existing) {
      return res.status(404).json({ success: false, message: 'QR Code not found.' });
    }

    const lanIp = getLocalLanIp();
    const baseUrl = resolveLanTargetUrl(
      frontendBaseUrl || process.env.FRONTEND_URL || `http://${lanIp}:5173`
    );

    let code = existing.code;
    let tableToken = existing.table?.tableToken || null;
    let targetUrl = resolveLanTargetUrl(existing.targetUrl);

    if (regenerate) {
      if (existing.table) {
        tableToken = generateSecureToken('TBL');
        await prisma.restaurantTable.update({
          where: { id: existing.table.id },
          data: { tableToken },
        });
        code = generateSecureToken(`QR-${existing.table.tableNumber}`);
        targetUrl = buildTableTargetUrl(baseUrl, tableToken, code);
      } else {
        code = generateSecureToken('QR-MENU');
        targetUrl = `${baseUrl}/menu?qr=${code}`;
      }
    } else if (frontendBaseUrl) {
      targetUrl = existing.table
        ? buildTableTargetUrl(baseUrl, tableToken, code)
        : `${baseUrl}/menu?qr=${code}`;
    }

    const updated = await prisma.qrCode.update({
      where: { id },
      data: {
        ...(isActive !== undefined && { isActive: Boolean(isActive) }),
        ...(label !== undefined && { label }),
        code,
        targetUrl,
      },
      include: { table: true },
    });

    const enriched = await attachQrDataUrl(updated);

    await logAudit({
      userId: req.user?.id,
      action: regenerate ? 'REGENERATE_QR_CODE' : 'UPDATE_QR_CODE',
      entityType: 'QrCode',
      entityId: updated.id,
      details: { code: updated.code, isActive: updated.isActive },
      ipAddress: req.ip,
    });

    return res.json({
      success: true,
      message: regenerate ? 'QR Code & secure table token regenerated' : 'QR Code updated successfully',
      data: enriched,
    });
  } catch (err) {
    next(err);
  }
}

async function downloadQrCodePdf(req, res, next) {
  try {
    const { id } = req.params;
    const qr = await prisma.qrCode.findUnique({
      where: { id },
      include: { table: true, restaurant: true },
    });

    if (!qr) {
      return res.status(404).json({ success: false, message: 'QR Code not found.' });
    }

    const effectiveUrl = resolveLanTargetUrl(qr.targetUrl);
    const qrBuffer = await QRCode.toBuffer(effectiveUrl, {
      width: 320,
      margin: 2,
      color: { dark: '#1e1b4b', light: '#ffffff' },
    });

    const doc = new PDFDocument({ size: 'A5', margin: 40 });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${qr.code}.pdf"`);
    doc.pipe(res);

    doc.fontSize(22).font('Helvetica-Bold').fillColor('#5b21b6').text(qr.restaurant.name, { align: 'center' });
    doc.moveDown(0.3);
    doc.fontSize(11).font('Helvetica').fillColor('#475569').text('SCAN QR CODE TO VIEW MENU & ORDER', {
      align: 'center',
    });
    doc.moveDown(1.1);

    const pageWidth = doc.page.width;
    const imgSize = 220;
    const xPos = (pageWidth - imgSize) / 2;
    doc.image(qrBuffer, xPos, doc.y, { width: imgSize, height: imgSize });
    doc.y += imgSize + 20;

    doc
      .fontSize(18)
      .font('Helvetica-Bold')
      .fillColor('#0f172a')
      .text(qr.table ? `TABLE ${qr.table.tableNumber}` : 'DIGITAL MENU', { align: 'center' });

    doc.moveDown(0.3);
    doc.fontSize(11).font('Helvetica').fillColor('#64748b').text(qr.label, { align: 'center' });
    doc.moveDown(0.6);
    doc.fontSize(8).fillColor('#64748b').text(effectiveUrl, { align: 'center' });
    doc.moveDown(0.5);
    doc.fontSize(9).fillColor('#94a3b8').text(`Ref: ${qr.code}`, { align: 'center' });

    doc.end();
  } catch (err) {
    next(err);
  }
}

async function deleteQrCode(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await prisma.qrCode.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'QR Code not found.' });
    }

    await prisma.qrCode.delete({ where: { id } });

    await logAudit({
      userId: req.user?.id,
      action: 'DELETE_QR_CODE',
      entityType: 'QrCode',
      entityId: id,
      details: { code: existing.code },
      ipAddress: req.ip,
    });

    return res.json({
      success: true,
      message: 'QR Code deleted successfully',
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  generateSecureToken,
  getLocalLanIp,
  resolveLanTargetUrl,
  buildTableTargetUrl,
  getQrCodes,
  getQrCodeById,
  verifyQrCode,
  createQrCode,
  updateQrCode,
  downloadQrCodePdf,
  deleteQrCode,
};
