const { prisma } = require('../config/db');
const { logAudit } = require('../utils/auditLogger');

async function getRestaurantSettings(_req, res, next) {
  try {
    const restaurant = await prisma.restaurant.findFirst({
      include: { settings: true },
    });

    if (!restaurant) {
      return res.status(404).json({
        success: false,
        message: 'Restaurant configuration not found.',
      });
    }

    return res.json({
      success: true,
      data: {
        ...restaurant,
        settings: restaurant.settings
          ? {
              ...restaurant.settings,
              taxPercentage: Number(restaurant.settings.taxPercentage),
              serviceChargePercentage: Number(restaurant.settings.serviceChargePercentage),
            }
          : null,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function updateRestaurantSettings(req, res, next) {
  try {
    const restaurant = await prisma.restaurant.findFirst({
      include: { settings: true },
    });

    if (!restaurant) {
      return res.status(404).json({
        success: false,
        message: 'Restaurant not found.',
      });
    }

    const {
      name,
      description,
      logoUrl,
      coverImageUrl,
      address,
      phone,
      email,
      currency,
      currencySymbol,
      taxPercentage,
      serviceChargePercentage,
      openingHours,
      language,
      menuVisible,
      orderingEnabled,
      allowTakeaway,
      allowDineIn,
      paymentProvider,
      receiptFooter,
    } = req.body;

    const updatedRestaurant = await prisma.restaurant.update({
      where: { id: restaurant.id },
      data: {
        ...(name !== undefined && { name }),
        ...(description !== undefined && { description }),
        ...(logoUrl !== undefined && { logoUrl }),
        ...(coverImageUrl !== undefined && { coverImageUrl }),
        ...(address !== undefined && { address }),
        ...(phone !== undefined && { phone }),
        ...(email !== undefined && { email }),
      },
    });

    const updatedSettings = await prisma.restaurantSetting.upsert({
      where: { restaurantId: restaurant.id },
      update: {
        ...(currency !== undefined && { currency }),
        ...(currencySymbol !== undefined && { currencySymbol }),
        ...(taxPercentage !== undefined && { taxPercentage: Number(taxPercentage) }),
        ...(serviceChargePercentage !== undefined && {
          serviceChargePercentage: Number(serviceChargePercentage),
        }),
        ...(openingHours !== undefined && { openingHours }),
        ...(language !== undefined && { language }),
        ...(menuVisible !== undefined && { menuVisible: Boolean(menuVisible) }),
        ...(orderingEnabled !== undefined && { orderingEnabled: Boolean(orderingEnabled) }),
        ...(allowTakeaway !== undefined && { allowTakeaway: Boolean(allowTakeaway) }),
        ...(allowDineIn !== undefined && { allowDineIn: Boolean(allowDineIn) }),
        ...(paymentProvider !== undefined && { paymentProvider }),
        ...(receiptFooter !== undefined && { receiptFooter }),
      },
      create: {
        restaurantId: restaurant.id,
        currency: currency || 'USD',
        currencySymbol: currencySymbol || '$',
        taxPercentage: taxPercentage !== undefined ? Number(taxPercentage) : 8.5,
        serviceChargePercentage:
          serviceChargePercentage !== undefined ? Number(serviceChargePercentage) : 5.0,
        openingHours: openingHours || 'Mon-Sun: 08:00 AM - 11:00 PM',
        language: language || 'en',
        menuVisible: menuVisible !== undefined ? Boolean(menuVisible) : true,
        orderingEnabled: orderingEnabled !== undefined ? Boolean(orderingEnabled) : true,
        allowTakeaway: allowTakeaway !== undefined ? Boolean(allowTakeaway) : true,
        allowDineIn: allowDineIn !== undefined ? Boolean(allowDineIn) : true,
        paymentProvider: paymentProvider || 'SANDBOX',
        receiptFooter: receiptFooter || 'Thank you for dining with us!',
      },
    });

    await logAudit({
      userId: req.user?.id,
      action: 'UPDATE_SETTINGS',
      entityType: 'RestaurantSetting',
      entityId: updatedSettings.id,
      details: { name: updatedRestaurant.name, taxPercentage: updatedSettings.taxPercentage },
      ipAddress: req.ip,
    });

    return res.json({
      success: true,
      message: 'Restaurant settings updated successfully',
      data: {
        ...updatedRestaurant,
        settings: {
          ...updatedSettings,
          taxPercentage: Number(updatedSettings.taxPercentage),
          serviceChargePercentage: Number(updatedSettings.serviceChargePercentage),
        },
      },
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getRestaurantSettings,
  updateRestaurantSettings,
};
