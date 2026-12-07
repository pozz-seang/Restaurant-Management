const { z } = require('zod');
const { prisma } = require('../config/db');
const { logAudit } = require('../utils/auditLogger');
const { emitInventoryEvent } = require('../sockets/socketManager');

function computeStockStatus(quantity, threshold) {
  const qty = Number(quantity);
  const min = Number(threshold);
  if (qty <= 0) return 'OUT';
  if (qty <= min) return 'LOW';
  return 'IN_STOCK';
}

function formatIngredient(item) {
  const quantity = Number(item.quantity);
  const lowStockThreshold = Number(item.lowStockThreshold);
  return {
    ...item,
    quantity,
    lowStockThreshold,
    stockStatus: computeStockStatus(quantity, lowStockThreshold),
  };
}

function statusSortRank(status) {
  if (status === 'OUT') return 0;
  if (status === 'LOW') return 1;
  return 2;
}

async function getIngredients(req, res, next) {
  try {
    const search = String(req.query.search || '').trim().toLowerCase();
    const filter = String(req.query.filter || 'ALL').toUpperCase();

    const rows = await prisma.ingredientStock.findMany({
      orderBy: { name: 'asc' },
    });

    const formatted = rows
      .map(formatIngredient)
      .sort((a, b) => {
        const rankDiff = statusSortRank(a.stockStatus) - statusSortRank(b.stockStatus);
        if (rankDiff !== 0) return rankDiff;
        return a.name.localeCompare(b.name);
      });

    const outCount = formatted.filter((i) => i.stockStatus === 'OUT').length;
    const lowCount = formatted.filter((i) => i.stockStatus === 'LOW').length;

    const filtered = formatted.filter((item) => {
      if (filter === 'LOW' && item.stockStatus !== 'LOW' && item.stockStatus !== 'OUT') {
        return false;
      }
      if (filter === 'OUT' && item.stockStatus !== 'OUT') {
        return false;
      }
      if (search) {
        const matches =
          item.name.toLowerCase().includes(search) ||
          (item.nameKh || '').toLowerCase().includes(search) ||
          item.category.toLowerCase().includes(search);
        if (!matches) return false;
      }
      return true;
    });

    return res.json({
      success: true,
      data: filtered,
      summary: {
        total: formatted.length,
        lowCount,
        outCount,
        alertCount: lowCount + outCount,
      },
    });
  } catch (err) {
    next(err);
  }
}

const createIngredientSchema = z.object({
  name: z.string().trim().min(1, 'Ingredient name is required').max(120),
  nameKh: z.string().trim().max(120).optional().nullable(),
  category: z.string().trim().min(1).max(60).optional().default('Pantry'),
  unit: z.string().trim().min(1).max(30).optional().default('kg'),
  quantity: z.coerce.number().min(0, 'Quantity cannot be negative').max(100000),
  lowStockThreshold: z.coerce.number().min(0, 'Threshold cannot be negative').max(100000),
});

async function createIngredient(req, res, next) {
  try {
    const parsed = createIngredientSchema.parse(req.body);
    const restaurant = await prisma.restaurant.findFirst();
    if (!restaurant) {
      return res.status(404).json({ success: false, message: 'Restaurant configuration not found.' });
    }

    const created = await prisma.ingredientStock.create({
      data: {
        restaurantId: restaurant.id,
        name: parsed.name,
        nameKh: parsed.nameKh?.trim() || null,
        category: parsed.category,
        unit: parsed.unit,
        quantity: Number(parsed.quantity.toFixed(2)),
        lowStockThreshold: Number(parsed.lowStockThreshold.toFixed(2)),
        lastUpdated: new Date(),
      },
    });

    const formatted = formatIngredient(created);
    emitInventoryEvent('inventory:updated', formatted);

    await logAudit({
      userId: req.user?.id,
      action: 'CREATE_INGREDIENT',
      entityType: 'IngredientStock',
      entityId: created.id,
      details: { name: created.name, quantity: Number(created.quantity), unit: created.unit },
      ipAddress: req.ip,
    });

    return res.status(201).json({
      success: true,
      message: 'Ingredient stock item added.',
      data: formatted,
    });
  } catch (err) {
    next(err);
  }
}

const updateIngredientSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  nameKh: z.string().trim().max(120).optional().nullable(),
  category: z.string().trim().min(1).max(60).optional(),
  unit: z.string().trim().min(1).max(30).optional(),
  quantity: z.coerce.number().min(0).max(100000).optional(),
  lowStockThreshold: z.coerce.number().min(0).max(100000).optional(),
});

async function updateIngredient(req, res, next) {
  try {
    const { id } = req.params;
    const parsed = updateIngredientSchema.parse(req.body);

    const existing = await prisma.ingredientStock.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Ingredient not found.' });
    }

    const updated = await prisma.ingredientStock.update({
      where: { id },
      data: {
        ...(parsed.name !== undefined && { name: parsed.name }),
        ...(parsed.nameKh !== undefined && { nameKh: parsed.nameKh?.trim() || null }),
        ...(parsed.category !== undefined && { category: parsed.category }),
        ...(parsed.unit !== undefined && { unit: parsed.unit }),
        ...(parsed.quantity !== undefined && { quantity: Number(parsed.quantity.toFixed(2)) }),
        ...(parsed.lowStockThreshold !== undefined && {
          lowStockThreshold: Number(parsed.lowStockThreshold.toFixed(2)),
        }),
        lastUpdated: new Date(),
      },
    });

    const formatted = formatIngredient(updated);
    emitInventoryEvent('inventory:updated', formatted);

    await logAudit({
      userId: req.user?.id,
      action: 'UPDATE_INGREDIENT',
      entityType: 'IngredientStock',
      entityId: updated.id,
      details: parsed,
      ipAddress: req.ip,
    });

    return res.json({
      success: true,
      message: 'Ingredient updated.',
      data: formatted,
    });
  } catch (err) {
    next(err);
  }
}

async function adjustIngredientStock(req, res, next) {
  try {
    const { id } = req.params;
    const schema = z
      .object({
        delta: z.coerce.number().min(-100000).max(100000).optional(),
        setQuantity: z.coerce.number().min(0).max(100000).optional(),
        note: z.string().max(200).optional(),
      })
      .refine((v) => v.delta !== undefined || v.setQuantity !== undefined, {
        message: 'Provide delta or setQuantity.',
      });

    const parsed = schema.parse(req.body);

    const updated = await prisma.$transaction(async (tx) => {
      const current = await tx.ingredientStock.findUnique({ where: { id } });
      if (!current) {
        const err = new Error('Ingredient not found.');
        err.statusCode = 404;
        throw err;
      }

      const nextQty =
        parsed.setQuantity !== undefined
          ? Math.max(0, Number(parsed.setQuantity))
          : Math.max(0, Number(current.quantity) + Number(parsed.delta || 0));

      return tx.ingredientStock.update({
        where: { id },
        data: {
          quantity: Number(nextQty.toFixed(2)),
          lastUpdated: new Date(),
        },
      });
    });

    const formatted = formatIngredient(updated);
    emitInventoryEvent('inventory:updated', formatted);

    await logAudit({
      userId: req.user?.id,
      action: 'ADJUST_INGREDIENT_STOCK',
      entityType: 'IngredientStock',
      entityId: updated.id,
      details: {
        name: updated.name,
        newQuantity: formatted.quantity,
        unit: updated.unit,
        note: parsed.note || null,
      },
      ipAddress: req.ip,
    });

    return res.json({
      success: true,
      message: `Updated ${updated.name} stock to ${formatted.quantity} ${updated.unit}.`,
      data: formatted,
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getIngredients,
  createIngredient,
  updateIngredient,
  adjustIngredientStock,
};
