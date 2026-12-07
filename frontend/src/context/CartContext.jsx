import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { RESTAURANT_CONFIG } from '../config/restaurantConfig';
import { ensureValidBookingTime, getDefaultBookingDateTime } from '../utils/validation';

const CartContext = createContext(null);

function generateGuestToken() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `guest-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function readInitialTableSession() {
  try {
    const rawSession = localStorage.getItem('rms_table_session');
    if (rawSession) {
      const parsed = JSON.parse(rawSession);
      if (parsed?.token && parsed?.verifiedAt) {
        if (Date.now() - Number(parsed.verifiedAt) <= RESTAURANT_CONFIG.DINE_IN_QR_TTL_MS) {
          return parsed;
        }
        // Expired table session -> clean up
        localStorage.removeItem('rms_table_session');
        localStorage.removeItem('rms_table_token');
        localStorage.removeItem('rms_table_number');
        localStorage.removeItem('rms_table_name');
        localStorage.removeItem('rms_qr_code');
        return null;
      }
    }
    const token = localStorage.getItem('rms_table_token') || '';
    const number = localStorage.getItem('rms_table_number') || '';
    const name = localStorage.getItem('rms_table_name') || '';
    const code = localStorage.getItem('rms_qr_code') || '';
    if (token || number) {
      return { token, number, name, code, verifiedAt: Date.now() };
    }
  } catch {
    // ignore storage read error
  }
  return null;
}

export function CartProvider({ children }) {
  const initialSession = readInitialTableSession();

  const [cartItems, setCartItems] = useState(() => {
    try {
      const saved = localStorage.getItem('rms_cart_items');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [tableNumber, setTableNumber] = useState(() => initialSession?.number || '');
  const [tableToken, setTableToken] = useState(() => initialSession?.token || '');
  const [tableName, setTableName] = useState(() => initialSession?.name || '');
  const [qrCode, setQrCode] = useState(() => initialSession?.code || '');
  const [tableVerifiedAt, setTableVerifiedAt] = useState(
    () => initialSession?.verifiedAt || null
  );

  const [orderType, setOrderType] = useState(() => {
    return localStorage.getItem('rms_order_type') || 'DINE_IN';
  });

  // Unguessable per-device guest token for [M-4] guest order isolation
  const [guestToken, setGuestToken] = useState(() => {
    try {
      const existing = localStorage.getItem('rms_guest_token');
      if (existing) return existing;
      const fresh = generateGuestToken();
      localStorage.setItem('rms_guest_token', fresh);
      return fresh;
    } catch {
      return generateGuestToken();
    }
  });

  // Never pre-seed SK-DEMO-* refs into real users' browser history ([M-4])
  const [recentOrderRefs, setRecentOrderRefs] = useState(() => {
    try {
      const saved = localStorage.getItem('rms_order_refs');
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((r) => typeof r === 'string' && !r.startsWith('SK-DEMO-'));
    } catch {
      return [];
    }
  });

  // Shared booking date/time/guests/duration state across HomePage, LiveBookingPage, and CustomerLayout modal [UI-9]
  const [bookingSelection, setBookingSelection] = useState(() => {
    const initial = getDefaultBookingDateTime(90);
    return {
      date: initial.date,
      time: initial.time,
      guestCount: 2,
      durationMinutes: 90,
    };
  });

  const updateBookingSelection = useCallback((patch) => {
    setBookingSelection((prev) => {
      const next = { ...prev, ...patch };
      const validTime = ensureValidBookingTime(next.date, next.time, next.durationMinutes);
      return { ...next, time: validTime };
    });
  }, []);

  useEffect(() => {
    localStorage.setItem('rms_cart_items', JSON.stringify(cartItems));
  }, [cartItems]);

  useEffect(() => {
    if (tableNumber) localStorage.setItem('rms_table_number', tableNumber);
    else localStorage.removeItem('rms_table_number');
  }, [tableNumber]);

  useEffect(() => {
    if (tableToken) localStorage.setItem('rms_table_token', tableToken);
    else localStorage.removeItem('rms_table_token');
  }, [tableToken]);

  useEffect(() => {
    if (tableName) localStorage.setItem('rms_table_name', tableName);
    else localStorage.removeItem('rms_table_name');
  }, [tableName]);

  useEffect(() => {
    if (qrCode) localStorage.setItem('rms_qr_code', qrCode);
    else localStorage.removeItem('rms_qr_code');
  }, [qrCode]);

  useEffect(() => {
    try {
      if (tableToken || tableNumber) {
        const verifiedAt = tableVerifiedAt || Date.now();
        localStorage.setItem(
          'rms_table_session',
          JSON.stringify({
            token: tableToken,
            number: tableNumber,
            name: tableName,
            code: qrCode,
            verifiedAt,
          })
        );
      } else {
        localStorage.removeItem('rms_table_session');
      }
    } catch {
      // ignore
    }
  }, [tableToken, tableNumber, tableName, qrCode, tableVerifiedAt]);

  useEffect(() => {
    localStorage.setItem('rms_order_type', orderType);
  }, [orderType]);

  const setVerifiedTable = ({ token, number, name, code }) => {
    setTableToken(token || '');
    setTableNumber(number || '');
    setTableName(name || '');
    if (code) setQrCode(code);
    setTableVerifiedAt(Date.now());
    setOrderType('DINE_IN');
  };

  const clearVerifiedTable = () => {
    setTableToken('');
    setTableNumber('');
    setTableName('');
    setQrCode('');
    setTableVerifiedAt(null);
  };

  const resetGuestHistory = () => {
    setRecentOrderRefs([]);
    try {
      localStorage.removeItem('rms_order_refs');
    } catch {
      // ignore
    }
  };

  const saveOrderReference = (refToken) => {
    if (!refToken) return;
    setRecentOrderRefs((prev) => {
      const updated = [refToken, ...prev.filter((r) => r !== refToken)].slice(0, 15);
      localStorage.setItem('rms_order_refs', JSON.stringify(updated));
      return updated;
    });
  };

  const addToCart = (
    menuItem,
    { variant = null, extras = [], quantity = 1, specialInstructions = '' } = {}
  ) => {
    const extraIds = extras.map((e) => e.id).sort();
    const cartKey = `${menuItem.id}__${variant ? variant.id : 'none'}__${extraIds.join(',')}__${specialInstructions.trim()}`;

    const basePrice = Number(menuItem.price);
    const variantAdj = variant ? Number(variant.priceAdjustment) : 0;
    const extrasPrice = extras.reduce((sum, e) => sum + Number(e.price), 0);
    const unitTotal = Number((basePrice + variantAdj + extrasPrice).toFixed(2));

    const safeQty = Math.min(
      RESTAURANT_CONFIG.MAX_QTY_PER_ITEM,
      Math.max(1, Math.floor(Number(quantity) || 1))
    );

    setCartItems((prev) => {
      const existingIndex = prev.findIndex((i) => i.cartKey === cartKey);
      if (existingIndex > -1) {
        const updated = [...prev];
        updated[existingIndex] = {
          ...updated[existingIndex],
          quantity: Math.min(
            RESTAURANT_CONFIG.MAX_QTY_PER_ITEM,
            updated[existingIndex].quantity + safeQty
          ),
        };
        return updated;
      }
      return [
        ...prev,
        {
          cartKey,
          menuItemId: menuItem.id,
          name: menuItem.name,
          nameKh: menuItem.nameKh || null,
          imageUrl: menuItem.imageUrl,
          basePrice,
          variantId: variant ? variant.id : null,
          variantName: variant ? variant.name : null,
          variantPriceAdjustment: variantAdj,
          extras: extras.map((e) => ({ id: e.id, name: e.name, price: Number(e.price) })),
          extraIds,
          unitTotal,
          quantity: safeQty,
          specialInstructions: specialInstructions.trim(),
        },
      ];
    });
  };

  const updateQuantity = (cartKey, delta) => {
    setCartItems((prev) =>
      prev
        .map((item) => {
          if (item.cartKey !== cartKey) return item;
          const nextQty = Math.min(
            RESTAURANT_CONFIG.MAX_QTY_PER_ITEM,
            item.quantity + delta
          );
          return nextQty > 0 ? { ...item, quantity: nextQty } : null;
        })
        .filter(Boolean)
    );
  };

  const setCartItemQuantity = (cartKey, nextQuantity) => {
    const safeQty = Math.min(
      RESTAURANT_CONFIG.MAX_QTY_PER_ITEM,
      Math.max(1, Math.floor(Number(nextQuantity) || 1))
    );
    setCartItems((prev) =>
      prev.map((item) => (item.cartKey === cartKey ? { ...item, quantity: safeQty } : item))
    );
  };

  const removeFromCart = (cartKey) => {
    setCartItems((prev) => prev.filter((item) => item.cartKey !== cartKey));
  };

  const clearCart = () => {
    setCartItems([]);
  };

  const subtotal = Number(
    cartItems.reduce((sum, item) => sum + item.unitTotal * item.quantity, 0).toFixed(2)
  );

  const itemCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <CartContext.Provider
      value={{
        cartItems,
        itemCount,
        subtotal,
        tableNumber,
        setTableNumber,
        tableToken,
        setTableToken,
        tableName,
        setVerifiedTable,
        clearVerifiedTable,
        qrCode,
        setQrCode,
        orderType,
        setOrderType,
        addToCart,
        updateQuantity,
        setCartItemQuantity,
        removeFromCart,
        clearCart,
        recentOrderRefs,
        saveOrderReference,
        resetGuestHistory,
        guestToken,
        setGuestToken,
        bookingSelection,
        updateBookingSelection,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  return useContext(CartContext);
}
