const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const { prisma } = require('../config/db');
const { JWT_SECRET } = require('../middleware/authMiddleware');
const { logAudit } = require('../utils/auditLogger');
const { validateCambodianPhone } = require('../utils/validation');

function sanitizeUserPhone(phone) {
  if (!phone || /^n\/?a$/i.test(String(phone).trim())) return null;
  return phone;
}

const loginSchema = z.object({
  email: z.string().email('Valid email is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

const registerSchema = z.object({
  email: z.string().email('Valid email is required'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  fullName: z.string().min(2, 'Full name is required'),
  phone: z.string().optional(),
  roleName: z.enum(['SUPER_ADMIN', 'ADMIN', 'CASHIER', 'KITCHEN', 'CUSTOMER']).optional(),
});

function generateToken(user) {
  return jwt.sign(
    {
      userId: user.id,
      email: user.email,
      role: user.role.name,
      restaurantId: user.restaurantId,
    },
    JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '24h' }
  );
}

async function login(req, res, next) {
  try {
    const { email, password } = loginSchema.parse(req.body);

    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
      include: {
        role: { include: { permissions: true } },
        restaurant: true,
      },
    });

    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });
    }

    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        message: 'This account has been deactivated. Please contact the administrator.',
      });
    }

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    await logAudit({
      userId: user.id,
      action: 'USER_LOGIN',
      entityType: 'User',
      entityId: user.id,
      details: { email: user.email, role: user.role.name },
      ipAddress: req.ip,
    });

    const token = generateToken(user);

    return res.json({
      success: true,
      message: 'Login successful',
      data: {
        token,
        user: {
          id: user.id,
          email: user.email,
          fullName: user.fullName,
          phone: sanitizeUserPhone(user.phone),
          role: user.role.name,
          roleDisplayName: user.role.displayName,
          permissions: user.role.permissions.map((p) => p.code),
          restaurantId: user.restaurantId,
        },
      },
    });
  } catch (err) {
    next(err);
  }
}

async function register(req, res, next) {
  try {
    const parsed = registerSchema.parse(req.body);
    const email = parsed.email.toLowerCase().trim();
    const phoneCheck = validateCambodianPhone(parsed.phone, { required: false });
    if (!phoneCheck.valid) {
      return res.status(400).json({
        success: false,
        message: phoneCheck.error,
      });
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email already exists.',
      });
    }

    const targetRoleName = req.user && req.user.role === 'SUPER_ADMIN' && parsed.roleName
      ? parsed.roleName
      : 'CUSTOMER';

    const role = await prisma.role.findUnique({
      where: { name: targetRoleName },
      include: { permissions: true },
    });

    if (!role) {
      return res.status(400).json({
        success: false,
        message: 'Specified role does not exist.',
      });
    }

    const restaurant = await prisma.restaurant.findFirst();
    const passwordHash = await bcrypt.hash(parsed.password, 10);

    const newUser = await prisma.user.create({
      data: {
        email,
        passwordHash,
        fullName: parsed.fullName,
        phone: phoneCheck.canonical,
        roleId: role.id,
        restaurantId: restaurant ? restaurant.id : null,
        isActive: true,
      },
      include: {
        role: { include: { permissions: true } },
      },
    });

    const token = generateToken(newUser);

    return res.status(201).json({
      success: true,
      message: 'Account registered successfully',
      data: {
        token,
        user: {
          id: newUser.id,
          email: newUser.email,
          fullName: newUser.fullName,
          phone: sanitizeUserPhone(newUser.phone),
          role: newUser.role.name,
          roleDisplayName: newUser.role.displayName,
          permissions: newUser.role.permissions.map((p) => p.code),
          restaurantId: newUser.restaurantId,
        },
      },
    });
  } catch (err) {
    next(err);
  }
}

async function logout(req, res) {
  if (req.user) {
    await logAudit({
      userId: req.user.id,
      action: 'USER_LOGOUT',
      entityType: 'User',
      entityId: req.user.id,
      ipAddress: req.ip,
    });
  }
  return res.json({
    success: true,
    message: 'Logged out successfully',
  });
}

async function getMe(req, res, next) {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      include: {
        role: { include: { permissions: true } },
        restaurant: true,
      },
    });

    return res.json({
      success: true,
      data: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        phone: sanitizeUserPhone(user.phone),
        role: user.role.name,
        roleDisplayName: user.role.displayName,
        permissions: user.role.permissions.map((p) => p.code),
        restaurantId: user.restaurantId,
        lastLoginAt: user.lastLoginAt,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function listUsers(_req, res, next) {
  try {
    const users = await prisma.user.findMany({
      include: { role: true },
      orderBy: { createdAt: 'desc' },
    });

    return res.json({
      success: true,
      data: users.map((u) => ({
        id: u.id,
        email: u.email,
        fullName: u.fullName,
        phone: u.phone,
        isActive: u.isActive,
        role: u.role.name,
        roleDisplayName: u.role.displayName,
        roleId: u.roleId,
        lastLoginAt: u.lastLoginAt,
        createdAt: u.createdAt,
      })),
    });
  } catch (err) {
    next(err);
  }
}

async function createStaffUser(req, res, next) {
  try {
    const schema = z.object({
      email: z.string().email(),
      password: z.string().min(6),
      fullName: z.string().min(2),
      phone: z.string().optional(),
      roleName: z.enum(['SUPER_ADMIN', 'ADMIN', 'CASHIER', 'KITCHEN', 'CUSTOMER']),
      isActive: z.boolean().optional(),
    });

    const parsed = schema.parse(req.body);
    const email = parsed.email.toLowerCase().trim();

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: 'A user with this email already exists.',
      });
    }

    if (req.user.role !== 'SUPER_ADMIN' && parsed.roleName === 'SUPER_ADMIN') {
      return res.status(403).json({
        success: false,
        message: 'Only Super Admin can assign the SUPER_ADMIN role.',
      });
    }

    const role = await prisma.role.findUnique({ where: { name: parsed.roleName } });
    if (!role) {
      return res.status(400).json({ success: false, message: 'Invalid role.' });
    }

    const restaurant = await prisma.restaurant.findFirst();
    const passwordHash = await bcrypt.hash(parsed.password, 10);

    const user = await prisma.user.create({
      data: {
        email,
        passwordHash,
        fullName: parsed.fullName,
        phone: parsed.phone || null,
        roleId: role.id,
        restaurantId: restaurant ? restaurant.id : null,
        isActive: parsed.isActive !== undefined ? parsed.isActive : true,
      },
      include: { role: true },
    });

    await logAudit({
      userId: req.user.id,
      action: 'CREATE_USER',
      entityType: 'User',
      entityId: user.id,
      details: { email: user.email, role: user.role.name },
      ipAddress: req.ip,
    });

    return res.status(201).json({
      success: true,
      message: 'User created successfully',
      data: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        phone: user.phone,
        isActive: user.isActive,
        role: user.role.name,
        roleDisplayName: user.role.displayName,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function updateStaffUser(req, res, next) {
  try {
    const { id } = req.params;
    const { fullName, email, phone, roleName, isActive, password } = req.body;

    const existing = await prisma.user.findUnique({
      where: { id },
      include: { role: true },
    });

    if (!existing) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    if (req.user.role !== 'SUPER_ADMIN' && existing.role.name === 'SUPER_ADMIN') {
      return res.status(403).json({
        success: false,
        message: 'Only Super Admin can modify a Super Admin account.',
      });
    }

    if (req.user.role !== 'SUPER_ADMIN' && roleName === 'SUPER_ADMIN') {
      return res.status(403).json({
        success: false,
        message: 'Only Super Admin can assign the SUPER_ADMIN role.',
      });
    }

    const updateData = {};
    if (fullName !== undefined) updateData.fullName = fullName.trim();
    if (email !== undefined && email.trim()) updateData.email = email.toLowerCase().trim();
    if (phone !== undefined) updateData.phone = phone;
    if (isActive !== undefined) updateData.isActive = Boolean(isActive);
    if (password && password.length >= 6) {
      updateData.passwordHash = await bcrypt.hash(password, 10);
    }

    if (roleName) {
      const role = await prisma.role.findUnique({ where: { name: roleName } });
      if (!role) {
        return res.status(400).json({ success: false, message: 'Invalid role name' });
      }
      updateData.roleId = role.id;
    }

    const updated = await prisma.user.update({
      where: { id },
      data: updateData,
      include: { role: true },
    });

    await logAudit({
      userId: req.user.id,
      action: 'UPDATE_USER',
      entityType: 'User',
      entityId: updated.id,
      details: { role: updated.role.name, isActive: updated.isActive },
      ipAddress: req.ip,
    });

    return res.json({
      success: true,
      message: 'User updated successfully',
      data: {
        id: updated.id,
        email: updated.email,
        fullName: updated.fullName,
        phone: updated.phone,
        isActive: updated.isActive,
        role: updated.role.name,
        roleDisplayName: updated.role.displayName,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function resetStaffPassword(req, res, next) {
  try {
    const { id } = req.params;
    const schema = z.object({
      newPassword: z.string().min(6, 'New password must be at least 6 characters'),
    });
    const { newPassword } = schema.parse(req.body);

    const existing = await prisma.user.findUnique({
      where: { id },
      include: { role: true },
    });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }
    if (req.user.role !== 'SUPER_ADMIN' && existing.role.name === 'SUPER_ADMIN') {
      return res.status(403).json({
        success: false,
        message: 'Only Super Admin can reset a Super Admin password.',
      });
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({
      where: { id },
      data: { passwordHash },
    });

    await logAudit({
      userId: req.user.id,
      action: 'RESET_USER_PASSWORD',
      entityType: 'User',
      entityId: id,
      details: { email: existing.email },
      ipAddress: req.ip,
    });

    return res.json({
      success: true,
      message: `Password reset successfully for ${existing.email}`,
    });
  } catch (err) {
    next(err);
  }
}

async function deleteStaffUser(req, res, next) {
  try {
    const { id } = req.params;
    if (id === req.user.id) {
      return res.status(400).json({
        success: false,
        message: 'You cannot delete your own active account.',
      });
    }

    const existing = await prisma.user.findUnique({
      where: { id },
      include: { role: true },
    });
    if (!existing) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }
    if (req.user.role !== 'SUPER_ADMIN' && existing.role.name === 'SUPER_ADMIN') {
      return res.status(403).json({
        success: false,
        message: 'Only Super Admin can delete a Super Admin account.',
      });
    }

    await prisma.user.delete({ where: { id } });

    await logAudit({
      userId: req.user.id,
      action: 'DELETE_USER',
      entityType: 'User',
      entityId: id,
      ipAddress: req.ip,
    });

    return res.json({
      success: true,
      message: 'User deleted successfully',
    });
  } catch (err) {
    next(err);
  }
}

async function listRoles(_req, res, next) {
  try {
    const roles = await prisma.role.findMany({
      include: { permissions: true },
      orderBy: { name: 'asc' },
    });
    return res.json({ success: true, data: roles });
  } catch (err) {
    next(err);
  }
}

async function listAuditLogs(req, res, next) {
  try {
    const limit = Math.min(Number(req.query.limit) || 100, 500);
    const logs = await prisma.auditLog.findMany({
      include: {
        user: {
          select: { id: true, fullName: true, email: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return res.json({ success: true, data: logs });
  } catch (err) {
    next(err);
  }
}

async function listCustomers(_req, res, next) {
  try {
    const customers = await prisma.user.findMany({
      where: { role: { name: 'CUSTOMER' } },
      include: {
        role: true,
        customerOrders: {
          select: { id: true, totalAmount: true, status: true, createdAt: true },
        },
        reservations: {
          select: { id: true, status: true, reservationTime: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return res.json({
      success: true,
      data: customers.map((c) => {
        const validOrders = c.customerOrders.filter((o) => o.status !== 'CANCELLED');
        const totalSpent = validOrders.reduce((s, o) => s + Number(o.totalAmount), 0);
        return {
          id: c.id,
          email: c.email,
          fullName: c.fullName,
          phone: c.phone,
          isActive: c.isActive,
          lastLoginAt: c.lastLoginAt,
          createdAt: c.createdAt,
          ordersCount: c.customerOrders.length,
          reservationsCount: c.reservations.length,
          totalSpent: Number(totalSpent.toFixed(2)),
        };
      }),
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  login,
  register,
  logout,
  getMe,
  listUsers,
  listCustomers,
  createStaffUser,
  updateStaffUser,
  resetStaffPassword,
  deleteStaffUser,
  listRoles,
  listAuditLogs,
};
