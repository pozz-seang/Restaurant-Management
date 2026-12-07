const { prisma } = require('../config/db');
const { logAudit } = require('../utils/auditLogger');
const { RESTAURANT_CONFIG } = require('../config/restaurantConfig');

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
              khrPerUsd: RESTAURANT_CONFIG.KHR_PER_USD,
              khrRoundTo: RESTAURANT_CONFIG.KHR_ROUND_TO,
              sandboxPaymentEnabled: RESTAURANT_CONFIG.ENABLE_SANDBOX_PAYMENT,
              openTime: RESTAURANT_CONFIG.OPEN_TIME,
              closeTime: RESTAURANT_CONFIG.CLOSE_TIME,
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
      allowDelivery,
      defaultReservationDuration,
      reservationBufferMinutes,
      specialOfferTitle,
      specialOfferDescription,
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
        ...(allowDelivery !== undefined && { allowDelivery: Boolean(allowDelivery) }),
        ...(defaultReservationDuration !== undefined && {
          defaultReservationDuration: Math.max(30, Number(defaultReservationDuration)),
        }),
        ...(reservationBufferMinutes !== undefined && {
          reservationBufferMinutes: Math.max(0, Number(reservationBufferMinutes)),
        }),
        ...(specialOfferTitle !== undefined && { specialOfferTitle }),
        ...(specialOfferDescription !== undefined && { specialOfferDescription }),
        ...(paymentProvider !== undefined && { paymentProvider }),
        ...(receiptFooter !== undefined && { receiptFooter }),
      },
      create: {
        restaurantId: restaurant.id,
        currency: currency || 'USD',
        currencySymbol: currencySymbol || '$',
        taxPercentage: taxPercentage !== undefined ? Number(taxPercentage) : 0.0,
        serviceChargePercentage:
          serviceChargePercentage !== undefined ? Number(serviceChargePercentage) : 0.0,
        openingHours: openingHours || 'Daily: 07:00 AM - 10:00 PM',
        language: language || 'en',
        menuVisible: menuVisible !== undefined ? Boolean(menuVisible) : true,
        orderingEnabled: orderingEnabled !== undefined ? Boolean(orderingEnabled) : true,
        allowTakeaway: allowTakeaway !== undefined ? Boolean(allowTakeaway) : true,
        allowDineIn: allowDineIn !== undefined ? Boolean(allowDineIn) : true,
        allowDelivery: allowDelivery !== undefined ? Boolean(allowDelivery) : true,
        defaultReservationDuration:
          defaultReservationDuration !== undefined ? Number(defaultReservationDuration) : 90,
        reservationBufferMinutes:
          reservationBufferMinutes !== undefined ? Number(reservationBufferMinutes) : 15,
        specialOfferTitle: specialOfferTitle || null,
        specialOfferDescription: specialOfferDescription || null,
        paymentProvider: paymentProvider || 'SANDBOX',
        receiptFooter: receiptFooter || 'សូមអរគុណ! Thank you for dining at SRE KHMER!',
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
