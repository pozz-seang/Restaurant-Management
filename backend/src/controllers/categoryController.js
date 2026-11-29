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

const categorySchema = z.object({
  name: z.string().min(1, 'Category name is required'),
  nameKh: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  imageUrl: z.string().optional().nullable(),
  sortOrder: z.coerce.number().int().optional(),
  isActive: z.boolean().optional(),
});

async function getCategories(req, res, next) {
  try {
    const includeInactive = req.query.includeInactive === 'true';
    const categories = await prisma.category.findMany({
      where: includeInactive ? {} : { isActive: true },
      include: {
        _count: {
          select: { menuItems: true },
        },
      },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });

    return res.json({
      success: true,
      data: categories.map((c) => ({
        ...c,
        itemCount: c._count.menuItems,
      })),
    });
  } catch (err) {
    next(err);
  }
}

async function createCategory(req, res, next) {
  try {
    const parsed = categorySchema.parse(req.body);
    const restaurant = await prisma.restaurant.findFirst();
    if (!restaurant) {
      return res.status(400).json({ success: false, message: 'Restaurant not initialized.' });
    }

    let slug = slugify(parsed.name);
    const existing = await prisma.category.findUnique({
      where: { restaurantId_slug: { restaurantId: restaurant.id, slug } },
    });
    if (existing) {
      slug = `${slug}-${Date.now().toString().slice(-4)}`;
    }

    const category = await prisma.category.create({
      data: {
        restaurantId: restaurant.id,
        name: parsed.name.trim(),
        nameKh: parsed.nameKh?.trim() || null,
        slug,
        description: parsed.description || null,
        imageUrl: parsed.imageUrl || null,
        sortOrder: parsed.sortOrder ?? 0,
        isActive: parsed.isActive !== undefined ? parsed.isActive : true,
      },
    });

    await logAudit({
      userId: req.user?.id,
      action: 'CREATE_CATEGORY',
      entityType: 'Category',
      entityId: category.id,
      details: { name: category.name },
      ipAddress: req.ip,
    });

    return res.status(201).json({
      success: true,
      message: 'Category created successfully',
      data: category,
    });
  } catch (err) {
    next(err);
  }
}

async function updateCategory(req, res, next) {
  try {
    const { id } = req.params;
    const { name, nameKh, description, imageUrl, sortOrder, isActive } = req.body;

    const existing = await prisma.category.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Category not found.' });
    }

    const updated = await prisma.category.update({
      where: { id },
      data: {
        ...(name !== undefined && { name: name.trim() }),
        ...(nameKh !== undefined && { nameKh: nameKh ? nameKh.trim() : null }),
        ...(description !== undefined && { description }),
        ...(imageUrl !== undefined && { imageUrl }),
        ...(sortOrder !== undefined && { sortOrder: Number(sortOrder) }),
        ...(isActive !== undefined && { isActive: Boolean(isActive) }),
      },
    });

    await logAudit({
      userId: req.user?.id,
      action: 'UPDATE_CATEGORY',
      entityType: 'Category',
      entityId: updated.id,
      details: { name: updated.name, isActive: updated.isActive },
      ipAddress: req.ip,
    });

    return res.json({
      success: true,
      message: 'Category updated successfully',
      data: updated,
    });
  } catch (err) {
    next(err);
  }
}

async function deleteCategory(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await prisma.category.findUnique({ where: { id } });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Category not found.' });
    }

    await prisma.category.delete({ where: { id } });

    await logAudit({
      userId: req.user?.id,
      action: 'DELETE_CATEGORY',
      entityType: 'Category',
      entityId: id,
      details: { name: existing.name },
      ipAddress: req.ip,
    });

    return res.json({
      success: true,
      message: 'Category deleted successfully',
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getCategories,
  createCategory,
  updateCategory,
  deleteCategory,
};
