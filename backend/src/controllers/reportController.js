const PDFDocument = require('pdfkit');
const { prisma } = require('../config/db');

function buildDateFilter(startDate, endDate) {
  if (!startDate && !endDate) return undefined;
  const filter = {};
  if (startDate) filter.gte = new Date(startDate);
  if (endDate) {
    const end = new Date(endDate);
    end.setHours(23, 59, 59, 999);
    filter.lte = end;
  }
  return filter;
}

async function getDashboardStats(req, res, next) {
  try {
    const { startDate, endDate } = req.query;
    const createdAtFilter = buildDateFilter(startDate, endDate);
    const orderWhere = createdAtFilter ? { createdAt: createdAtFilter } : {};

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);

    const [
      allOrders,
      totalMenuItems,
      totalCategories,
      allTables,
      recentOrdersRaw,
      orderItemsWithCategory,
      reservationsTodayCount,
    ] = await Promise.all([
      prisma.order.findMany({
        where: orderWhere,
        select: {
          id: true,
          status: true,
          paymentStatus: true,
          totalAmount: true,
          subtotal: true,
          taxAmount: true,
          serviceChargeAmount: true,
          createdAt: true,
        },
      }),
      prisma.menuItem.count(),
      prisma.category.count(),
      prisma.restaurantTable.findMany(),
      prisma.order.findMany({
        where: orderWhere,
        include: { table: true, items: true },
        orderBy: { createdAt: 'desc' },
        take: 8,
      }),
      prisma.orderItem.findMany({
        where: createdAtFilter ? { order: { createdAt: createdAtFilter } } : {},
        include: {
          menuItem: { include: { category: true } },
          order: { select: { status: true } },
        },
      }),
      prisma.reservation.count({
        where: {
          reservationTime: { gte: todayStart, lte: todayEnd },
          status: { in: ['CONFIRMED', 'ARRIVED', 'COMPLETED'] },
        },
      }),
    ]);

    const validOrders = allOrders.filter((o) => o.status !== 'CANCELLED');
    const totalSales = validOrders.reduce((sum, o) => sum + Number(o.totalAmount), 0);
    const paidSales = validOrders
      .filter((o) => o.paymentStatus === 'PAID')
      .reduce((sum, o) => sum + Number(o.totalAmount), 0);

    const todayOrders = allOrders.filter((o) => new Date(o.createdAt) >= todayStart);
    const todayValidOrders = todayOrders.filter((o) => o.status !== 'CANCELLED');
    const salesToday = todayValidOrders.reduce((sum, o) => sum + Number(o.totalAmount), 0);

    const totalOrders = allOrders.length;
    const ordersToday = todayOrders.length;
    const pendingOrders = allOrders.filter((o) =>
      ['NEW', 'ACCEPTED', 'CONFIRMED'].includes(o.status)
    ).length;
    const preparingOrders = allOrders.filter((o) => o.status === 'PREPARING').length;
    const pendingKitchenOrders = pendingOrders + preparingOrders;
    const readyOrders = allOrders.filter((o) => ['READY', 'SERVED'].includes(o.status)).length;
    const completedOrders = allOrders.filter((o) => o.status === 'COMPLETED').length;
    const cancelledOrders = allOrders.filter((o) => o.status === 'CANCELLED').length;
    const activeTables = allTables.filter(
      (t) => t.isActive && (t.status === 'OCCUPIED' || t.status === 'RESERVED')
    ).length;
    const availableTables = allTables.filter((t) => t.isActive && t.status === 'AVAILABLE').length;
    const occupiedTables = allTables.filter((t) => t.isActive && t.status === 'OCCUPIED').length;
    const reservedTables = allTables.filter((t) => t.isActive && t.status === 'RESERVED').length;
    const enabledTables = allTables.filter((t) => t.isActive).length;

    // Popular items calculation
    const itemStatsMap = {};
    for (const oi of orderItemsWithCategory) {
      if (oi.order?.status === 'CANCELLED') continue;
      const key = oi.menuItemId;
      if (!itemStatsMap[key]) {
        itemStatsMap[key] = {
          menuItemId: key,
          name: oi.itemName,
          categoryName: oi.menuItem?.category?.name || 'Uncategorized',
          quantitySold: 0,
          revenue: 0,
        };
      }
      itemStatsMap[key].quantitySold += oi.quantity;
      itemStatsMap[key].revenue += Number(oi.totalPrice);
    }

    const popularItems = Object.values(itemStatsMap)
      .sort((a, b) => b.quantitySold - a.quantitySold)
      .slice(0, 6)
      .map((item) => ({
        ...item,
        revenue: Number(item.revenue.toFixed(2)),
      }));

    // Daily chart series (last 7 days)
    const dailyMap = {};
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      dailyMap[key] = { date: key, sales: 0, orders: 0 };
    }

    for (const o of validOrders) {
      const key = new Date(o.createdAt).toISOString().slice(0, 10);
      if (!dailyMap[key]) {
        dailyMap[key] = { date: key, sales: 0, orders: 0 };
      }
      dailyMap[key].sales = Number((dailyMap[key].sales + Number(o.totalAmount)).toFixed(2));
      dailyMap[key].orders += 1;
    }

    return res.json({
      success: true,
      data: {
        summary: {
          totalSales: Number(totalSales.toFixed(2)),
          salesToday: Number(salesToday.toFixed(2)),
          paidSales: Number(paidSales.toFixed(2)),
          totalOrders,
          ordersToday,
          pendingOrders,
          preparingOrders,
          pendingKitchenOrders,
          readyOrders,
          completedOrders,
          cancelledOrders,
          reservationsToday: reservationsTodayCount,
          totalMenuItems,
          totalCategories,
          activeTables,
          availableTables,
          occupiedTables,
          reservedTables,
          enabledTables,
          totalTables: allTables.length,
        },
        salesChart: Object.values(dailyMap).sort((a, b) => a.date.localeCompare(b.date)),
        popularItems,
        recentOrders: recentOrdersRaw.map((o) => ({
          ...o,
          subtotal: Number(o.subtotal),
          taxAmount: Number(o.taxAmount),
          serviceChargeAmount: Number(o.serviceChargeAmount),
          totalAmount: Number(o.totalAmount),
        })),
      },
    });
  } catch (err) {
    next(err);
  }
}

async function getSalesReport(req, res, next) {
  try {
    const { startDate, endDate, period = 'daily' } = req.query;
    const createdAtFilter = buildDateFilter(startDate, endDate);

    const orders = await prisma.order.findMany({
      where: createdAtFilter ? { createdAt: createdAtFilter } : {},
      include: {
        items: {
          include: {
            menuItem: { include: { category: true } },
          },
        },
        payments: true,
      },
      orderBy: { createdAt: 'asc' },
    });

    const validOrders = orders.filter((o) => o.status !== 'CANCELLED');
    const cancelledOrders = orders.filter((o) => o.status === 'CANCELLED');

    const totalRevenue = validOrders.reduce((s, o) => s + Number(o.totalAmount), 0);
    const totalSubtotal = validOrders.reduce((s, o) => s + Number(o.subtotal), 0);
    const totalTax = validOrders.reduce((s, o) => s + Number(o.taxAmount), 0);
    const totalServiceCharge = validOrders.reduce((s, o) => s + Number(o.serviceChargeAmount), 0);

    // Group by period (daily, weekly, monthly, annual)
    const seriesMap = {};
    for (const o of validOrders) {
      const dt = new Date(o.createdAt);
      let bucketKey = dt.toISOString().slice(0, 10);
      if (period === 'monthly') {
        bucketKey = dt.toISOString().slice(0, 7);
      } else if (period === 'annual') {
        bucketKey = String(dt.getFullYear());
      } else if (period === 'weekly') {
        const firstDayOfYear = new Date(dt.getFullYear(), 0, 1);
        const pastDaysOfYear = (dt - firstDayOfYear) / 86400000;
        const weekNum = Math.ceil((pastDaysOfYear + firstDayOfYear.getDay() + 1) / 7);
        bucketKey = `${dt.getFullYear()}-W${String(weekNum).padStart(2, '0')}`;
      }

      if (!seriesMap[bucketKey]) {
        seriesMap[bucketKey] = {
          period: bucketKey,
          ordersCount: 0,
          subtotal: 0,
          tax: 0,
          serviceCharge: 0,
          revenue: 0,
        };
      }
      seriesMap[bucketKey].ordersCount += 1;
      seriesMap[bucketKey].subtotal = Number(
        (seriesMap[bucketKey].subtotal + Number(o.subtotal)).toFixed(2)
      );
      seriesMap[bucketKey].tax = Number((seriesMap[bucketKey].tax + Number(o.taxAmount)).toFixed(2));
      seriesMap[bucketKey].serviceCharge = Number(
        (seriesMap[bucketKey].serviceCharge + Number(o.serviceChargeAmount)).toFixed(2)
      );
      seriesMap[bucketKey].revenue = Number(
        (seriesMap[bucketKey].revenue + Number(o.totalAmount)).toFixed(2)
      );
    }

    // Category Sales Breakdown
    const categorySalesMap = {};
    for (const o of validOrders) {
      for (const item of o.items) {
        const catName = item.menuItem?.category?.name || 'Other';
        if (!categorySalesMap[catName]) {
          categorySalesMap[catName] = {
            category: catName,
            quantitySold: 0,
            revenue: 0,
          };
        }
        categorySalesMap[catName].quantitySold += item.quantity;
        categorySalesMap[catName].revenue = Number(
          (categorySalesMap[catName].revenue + Number(item.totalPrice)).toFixed(2)
        );
      }
    }

    // Payment Method Breakdown
    const paymentMethodMap = {};
    for (const o of validOrders) {
      for (const p of o.payments) {
        if (p.status !== 'PAID') continue;
        const method = p.paymentMethod;
        if (!paymentMethodMap[method]) {
          paymentMethodMap[method] = {
            paymentMethod: method,
            count: 0,
            totalAmount: 0,
          };
        }
        paymentMethodMap[method].count += 1;
        paymentMethodMap[method].totalAmount = Number(
          (paymentMethodMap[method].totalAmount + Number(p.amount)).toFixed(2)
        );
      }
    }

    return res.json({
      success: true,
      data: {
        overview: {
          totalOrders: orders.length,
          validOrdersCount: validOrders.length,
          cancelledOrdersCount: cancelledOrders.length,
          totalSubtotal: Number(totalSubtotal.toFixed(2)),
          totalTax: Number(totalTax.toFixed(2)),
          totalServiceCharge: Number(totalServiceCharge.toFixed(2)),
          totalRevenue: Number(totalRevenue.toFixed(2)),
          averageOrderValue:
            validOrders.length > 0 ? Number((totalRevenue / validOrders.length).toFixed(2)) : 0,
        },
        timeSeries: Object.values(seriesMap),
        categorySales: Object.values(categorySalesMap).sort((a, b) => b.revenue - a.revenue),
        paymentMethods: Object.values(paymentMethodMap).sort((a, b) => b.totalAmount - a.totalAmount),
        cancelledOrders: cancelledOrders.map((c) => ({
          id: c.id,
          orderNumber: c.orderNumber,
          customerName: c.customerName,
          totalAmount: Number(c.totalAmount),
          cancelReason: c.cancelReason,
          cancelledAt: c.cancelledAt || c.updatedAt,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
}

async function getOrdersReport(req, res, next) {
  try {
    const { startDate, endDate, status } = req.query;
    const createdAtFilter = buildDateFilter(startDate, endDate);
    const where = {};
    if (createdAtFilter) where.createdAt = createdAtFilter;
    if (status && status !== 'ALL') where.status = status;

    const orders = await prisma.order.findMany({
      where,
      include: { table: true, items: true, payments: true },
      orderBy: { createdAt: 'desc' },
    });

    const statusCounts = {};
    for (const o of orders) {
      statusCounts[o.status] = (statusCounts[o.status] || 0) + 1;
    }

    return res.json({
      success: true,
      data: {
        totalCount: orders.length,
        statusBreakdown: statusCounts,
        orders: orders.map((o) => ({
          id: o.id,
          orderNumber: o.orderNumber,
          orderType: o.orderType,
          tableNumber: o.table?.tableNumber || 'Takeaway',
          customerName: o.customerName,
          status: o.status,
          paymentStatus: o.paymentStatus,
          itemCount: o.items.reduce((s, i) => s + i.quantity, 0),
          subtotal: Number(o.subtotal),
          taxAmount: Number(o.taxAmount),
          serviceChargeAmount: Number(o.serviceChargeAmount),
          totalAmount: Number(o.totalAmount),
          cancelReason: o.cancelReason,
          createdAt: o.createdAt,
        })),
      },
    });
  } catch (err) {
    next(err);
  }
}

async function getPopularItemsReport(req, res, next) {
  try {
    const { startDate, endDate } = req.query;
    const createdAtFilter = buildDateFilter(startDate, endDate);

    const orderItems = await prisma.orderItem.findMany({
      where: createdAtFilter ? { order: { createdAt: createdAtFilter } } : {},
      include: {
        menuItem: { include: { category: true } },
        order: { select: { status: true } },
      },
    });

    const stats = {};
    for (const item of orderItems) {
      if (item.order?.status === 'CANCELLED') continue;
      const id = item.menuItemId;
      if (!stats[id]) {
        stats[id] = {
          menuItemId: id,
          name: item.itemName,
          category: item.menuItem?.category?.name || 'Uncategorized',
          unitPrice: Number(item.unitPrice),
          quantitySold: 0,
          totalRevenue: 0,
        };
      }
      stats[id].quantitySold += item.quantity;
      stats[id].totalRevenue = Number((stats[id].totalRevenue + Number(item.totalPrice)).toFixed(2));
    }

    const sorted = Object.values(stats).sort((a, b) => b.quantitySold - a.quantitySold);

    return res.json({
      success: true,
      data: sorted,
    });
  } catch (err) {
    next(err);
  }
}

async function exportReportPdf(req, res, next) {
  try {
    const { startDate, endDate } = req.query;
    const createdAtFilter = buildDateFilter(startDate, endDate);

    const [restaurant, orders] = await Promise.all([
      prisma.restaurant.findFirst({ include: { settings: true } }),
      prisma.order.findMany({
        where: createdAtFilter ? { createdAt: createdAtFilter } : {},
        include: { table: true, items: true },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const validOrders = orders.filter((o) => o.status !== 'CANCELLED');
    const totalRevenue = validOrders.reduce((s, o) => s + Number(o.totalAmount), 0);

    const doc = new PDFDocument({ size: 'A4', margin: 45 });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="restaurant-sales-report.pdf"');
    doc.pipe(res);

    doc.fontSize(20).font('Helvetica-Bold').text(restaurant?.name || 'Restaurant Management System');
    doc.fontSize(12).font('Helvetica').fillColor('#475569').text('Official Sales & Operations Report');
    doc.fontSize(10).text(`Generated: ${new Date().toLocaleString()}`);
    doc.moveDown(1);

    doc.fontSize(12).font('Helvetica-Bold').fillColor('#0f172a').text('Executive Summary');
    doc.moveDown(0.3);
    doc.fontSize(10).font('Helvetica').text(`Total Orders: ${orders.length}`);
    doc.text(`Completed/Active Orders: ${validOrders.length}`);
    doc.text(`Cancelled Orders: ${orders.length - validOrders.length}`);
    doc.text(`Total Revenue: $${totalRevenue.toFixed(2)}`);
    doc.moveDown(1);

    doc.fontSize(12).font('Helvetica-Bold').text('Order Ledger');
    doc.moveDown(0.5);

    for (const o of orders.slice(0, 50)) {
      doc
        .fontSize(9)
        .font('Helvetica')
        .text(
          `${o.orderNumber} | ${new Date(o.createdAt).toISOString().slice(0, 10)} | ${
            o.table ? o.table.tableNumber : 'Takeaway'
          } | ${o.status} | ${o.paymentStatus} | $${Number(o.totalAmount).toFixed(2)}`
        );
    }

    doc.end();
  } catch (err) {
    next(err);
  }
}

async function exportReportExcel(req, res, next) {
  try {
    const { startDate, endDate } = req.query;
    const createdAtFilter = buildDateFilter(startDate, endDate);

    const orders = await prisma.order.findMany({
      where: createdAtFilter ? { createdAt: createdAtFilter } : {},
      include: { table: true, items: true },
      orderBy: { createdAt: 'desc' },
    });

    const headers = [
      'Order Number',
      'Date',
      'Order Type',
      'Table',
      'Customer',
      'Status',
      'Payment Status',
      'Items Count',
      'Subtotal',
      'Tax',
      'Service Charge',
      'Total Amount',
    ];

    const rows = orders.map((o) => [
      o.orderNumber,
      new Date(o.createdAt).toISOString(),
      o.orderType,
      o.table ? o.table.tableNumber : 'Takeaway',
      `"${(o.customerName || 'Guest').replace(/"/g, '""')}"`,
      o.status,
      o.paymentStatus,
      o.items.reduce((s, i) => s + i.quantity, 0),
      Number(o.subtotal).toFixed(2),
      Number(o.taxAmount).toFixed(2),
      Number(o.serviceChargeAmount).toFixed(2),
      Number(o.totalAmount).toFixed(2),
    ]);

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="restaurant-sales-report.csv"');
    return res.send(csvContent);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getDashboardStats,
  getSalesReport,
  getOrdersReport,
  getPopularItemsReport,
  exportReportPdf,
  exportReportExcel,
};
