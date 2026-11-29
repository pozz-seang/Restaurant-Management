const { z } = require('zod');
const { prisma } = require('../config/db');
const { logAudit } = require('../utils/auditLogger');

function slugify(text) {
  return String(text)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function formatMenuItem(item) {
  return {
    ...item,
    price: Number(item.price),
    variants: (item.variants || []).map((v) => ({
      ...v,
      priceAdjustment: Number(v.priceAdjustment),
    })),
    extras: (item.extras || []).map((e) => ({
      ...e,
      price: Number(e.price),
    })),
  };
}

const menuItemSchema = z.object({
  categoryId: z.string().min(1, 'Category is required'),
  name: z.string().min(1, 'Food item name is required'),
  nameKh: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  price: z.coerce.number().positive('Price must be greater than zero'),
  imageUrl: z.string().optional().nullable(),
  isAvailable: z.boolean().optional(),
  isPopular: z.boolean().optional(),
  prepTimeMinutes: z.coerce.number().int().positive().optional(),
  stockCount: z.coerce.number().int().nonnegative().optional().nullable(),
  calories: z.coerce.number().int().optional().nullable(),
  allergens: z.string().optional().nullable(),
  variants: z
    .array(
      z.object({
        name: z.string().min(1),
        priceAdjustment: z.coerce.number().default(0),
        isAvailable: z.boolean().optional().default(true),
      })
    )
    .optional(),
  extras: z
    .array(
      z.object({
        name: z.string().min(1),
        price: z.coerce.number().nonnegative(),
        isAvailable: z.boolean().optional().default(true),
      })
    )
    .optional(),
});

async function getMenuItems(req, res, next) {
  try {
    const { categoryId, search, popular, availableOnly } = req.query;

    const where = {};
    if (categoryId && categoryId !== 'ALL') {
      where.categoryId = categoryId;
    }
    if (popular === 'true') {
      where.isPopular = true;
    }
    if (availableOnly === 'true') {
      where.isAvailable = true;
    }
    if (search && search.trim()) {
      const q = search.trim();
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { nameKh: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } },
      ];
    }

    const items = await prisma.menuItem.findMany({
      where,
      include: {
        category: true,
        images: { orderBy: { sortOrder: 'asc' } },
        variants: { orderBy: { priceAdjustment: 'asc' } },
        extras: { orderBy: { price: 'asc' } },
      },
      orderBy: [{ isPopular: 'desc' }, { name: 'asc' }],
    });

    return res.json({
      success: true,
      data: items.map(formatMenuItem),
    });
  } catch (err) {
    next(err);
  }
}

async function getMenuItemById(req, res, next) {
  try {
    const { id } = req.params;
    const item = await prisma.menuItem.findUnique({
      where: { id },
      include: {
        category: true,
        images: { orderBy: { sortOrder: 'asc' } },
        variants: { orderBy: { priceAdjustment: 'asc' } },
        extras: { orderBy: { price: 'asc' } },
      },
    });

    if (!item) {
      return res.status(404).json({
        success: false,
        message: 'Menu item not found.',
      });
    }

    return res.json({
      success: true,
      data: formatMenuItem(item),
    });
  } catch (err) {
    next(err);
  }
}

async function createMenuItem(req, res, next) {
  try {
    const parsed = menuItemSchema.parse(req.body);
    const restaurant = await prisma.restaurant.findFirst();
    if (!restaurant) {
      return res.status(400).json({ success: false, message: 'Restaurant not initialized.' });
    }

    let slug = slugify(parsed.name);
    const existingSlug = await prisma.menuItem.findUnique({
      where: { restaurantId_slug: { restaurantId: restaurant.id, slug } },
    });
    if (existingSlug) {
      slug = `${slug}-${Date.now().toString().slice(-4)}`;
    }

    const created = await prisma.menuItem.create({
      data: {
        restaurantId: restaurant.id,
        categoryId: parsed.categoryId,
        name: parsed.name.trim(),
        nameKh: parsed.nameKh?.trim() || null,
        slug,
        description: parsed.description || null,
        price: parsed.price,
        imageUrl: parsed.imageUrl || null,
        isAvailable: parsed.isAvailable !== undefined ? parsed.isAvailable : true,
        isPopular: parsed.isPopular !== undefined ? parsed.isPopular : false,
        prepTimeMinutes: parsed.prepTimeMinutes || 15,
        stockCount: parsed.stockCount !== undefined ? parsed.stockCount : null,
        calories: parsed.calories || null,
        allergens: parsed.allergens || null,
        images: parsed.imageUrl
          ? {
              create: [
                {
                  imageUrl: parsed.imageUrl,
                  altText: parsed.name,
                  isPrimary: true,
                  sortOrder: 1,
                },
              ],
            }
          : undefined,
        variants:
          parsed.variants && parsed.variants.length > 0
            ? {
                create: parsed.variants.map((v) => ({
                  name: v.name,
                  priceAdjustment: v.priceAdjustment || 0,
                  isAvailable: v.isAvailable !== undefined ? v.isAvailable : true,
                })),
              }
            : undefined,
        extras:
          parsed.extras && parsed.extras.length > 0
            ? {
                create: parsed.extras.map((e) => ({
                  name: e.name,
                  price: e.price || 0,
                  isAvailable: e.isAvailable !== undefined ? e.isAvailable : true,
                })),
              }
            : undefined,
      },
      include: {
        category: true,
        images: true,
        variants: true,
        extras: true,
      },
    });

    await logAudit({
      userId: req.user?.id,
      action: 'CREATE_MENU_ITEM',
      entityType: 'MenuItem',
      entityId: created.id,
      details: { name: created.name, price: Number(created.price) },
      ipAddress: req.ip,
    });

    return res.status(201).json({
      success: true,
      message: 'Menu item created successfully',
      data: formatMenuItem(created),
    });
  } catch (err) {
    next(err);
  }
}

async function updateMenuItem(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await prisma.menuItem.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Menu item not found.' });
    }

    const {
      categoryId,
      name,
      nameKh,
      description,
      price,
      imageUrl,
      isAvailable,
      isPopular,
      prepTimeMinutes,
      stockCount,
      calories,
      allergens,
      variants,
      extras,
    } = req.body;

    if (Array.isArray(variants)) {
      await prisma.menuItemVariant.deleteMany({ where: { menuItemId: id } });
      if (variants.length > 0) {
        await prisma.menuItemVariant.createMany({
          data: variants.map((v) => ({
            menuItemId: id,
            name: v.name,
            priceAdjustment: Number(v.priceAdjustment || 0),
            isAvailable: v.isAvailable !== undefined ? Boolean(v.isAvailable) : true,
          })),
        });
      }
    }

    if (Array.isArray(extras)) {
      await prisma.menuItemExtra.deleteMany({ where: { menuItemId: id } });
      if (extras.length > 0) {
        await prisma.menuItemExtra.createMany({
          data: extras.map((e) => ({
            menuItemId: id,
            name: e.name,
            price: Number(e.price || 0),
            isAvailable: e.isAvailable !== undefined ? Boolean(e.isAvailable) : true,
          })),
        });
      }
    }

    const updated = await prisma.menuItem.update({
      where: { id },
      data: {
        ...(categoryId !== undefined && { categoryId }),
        ...(name !== undefined && { name: name.trim() }),
        ...(nameKh !== undefined && { nameKh: nameKh ? nameKh.trim() : null }),
        ...(description !== undefined && { description }),
        ...(price !== undefined && { price: Number(price) }),
        ...(imageUrl !== undefined && { imageUrl }),
        ...(isAvailable !== undefined && { isAvailable: Boolean(isAvailable) }),
        ...(isPopular !== undefined && { isPopular: Boolean(isPopular) }),
        ...(prepTimeMinutes !== undefined && { prepTimeMinutes: Number(prepTimeMinutes) }),
        ...(stockCount !== undefined && {
          stockCount: stockCount === '' || stockCount === null ? null : Number(stockCount),
        }),
        ...(calories !== undefined && { calories: calories ? Number(calories) : null }),
        ...(allergens !== undefined && { allergens }),
      },
      include: {
        category: true,
        images: true,
        variants: true,
        extras: true,
      },
    });

    await logAudit({
      userId: req.user?.id,
      action: 'UPDATE_MENU_ITEM',
      entityType: 'MenuItem',
      entityId: updated.id,
      details: { name: updated.name, isAvailable: updated.isAvailable, price: Number(updated.price) },
      ipAddress: req.ip,
    });

    return res.json({
      success: true,
      message: 'Menu item updated successfully',
      data: formatMenuItem(updated),
    });
  } catch (err) {
    next(err);
  }
}

async function deleteMenuItem(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await prisma.menuItem.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Menu item not found.' });
    }

    // Check if referenced in order_items; if so, remove order_items or cascade cleanly
    await prisma.orderItem.deleteMany({ where: { menuItemId: id } });
    await prisma.menuItem.delete({ where: { id } });

    await logAudit({
      userId: req.user?.id,
      action: 'DELETE_MENU_ITEM',
      entityType: 'MenuItem',
      entityId: id,
      details: { name: existing.name },
      ipAddress: req.ip,
    });

    return res.json({
      success: true,
      message: 'Menu item deleted successfully',
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getMenuItems,
  getMenuItemById,
  createMenuItem,
  updateMenuItem,
  deleteMenuItem,
};
