import React, { createContext, useContext, useState, useEffect } from 'react';

const CartContext = createContext(null);

export function CartProvider({ children }) {
  const [cartItems, setCartItems] = useState(() => {
    try {
      const saved = localStorage.getItem('rms_cart_items');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [tableNumber, setTableNumber] = useState(() => {
    return localStorage.getItem('rms_table_number') || '';
  });

  const [tableToken, setTableToken] = useState(() => {
    return localStorage.getItem('rms_table_token') || '';
  });

  const [tableName, setTableName] = useState(() => {
    return localStorage.getItem('rms_table_name') || '';
  });

  const [qrCode, setQrCode] = useState(() => {
    return localStorage.getItem('rms_qr_code') || '';
  });

  const [orderType, setOrderType] = useState(() => {
    return localStorage.getItem('rms_order_type') || 'DINE_IN';
  });

  const [recentOrderRefs, setRecentOrderRefs] = useState(() => {
    try {
      const saved = localStorage.getItem('rms_order_refs');
      return saved ? JSON.parse(saved) : ['SK-DEMO-1002', 'SK-DEMO-1001'];
    } catch {
      return [];
    }
  });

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
    localStorage.setItem('rms_order_type', orderType);
  }, [orderType]);

  const setVerifiedTable = ({ token, number, name, code }) => {
    setTableToken(token || '');
    setTableNumber(number || '');
    setTableName(name || '');
    if (code) setQrCode(code);
    setOrderType('DINE_IN');
  };

  const clearVerifiedTable = () => {
    setTableToken('');
    setTableNumber('');
    setTableName('');
    setQrCode('');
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

    setCartItems((prev) => {
      const existingIndex = prev.findIndex((i) => i.cartKey === cartKey);
      if (existingIndex > -1) {
        const updated = [...prev];
        updated[existingIndex] = {
          ...updated[existingIndex],
          quantity: updated[existingIndex].quantity + quantity,
        };
        return updated;
      }
      return [
        ...prev,
        {
          cartKey,
          menuItemId: menuItem.id,
          name: menuItem.name,
          imageUrl: menuItem.imageUrl,
          basePrice,
          variantId: variant ? variant.id : null,
          variantName: variant ? variant.name : null,
          variantPriceAdjustment: variantAdj,
          extras: extras.map((e) => ({ id: e.id, name: e.name, price: Number(e.price) })),
          extraIds,
          unitTotal,
          quantity,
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
          const nextQty = item.quantity + delta;
          return nextQty > 0 ? { ...item, quantity: nextQty } : null;
        })
        .filter(Boolean)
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
        removeFromCart,
        clearCart,
        recentOrderRefs,
        saveOrderReference,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  return useContext(CartContext);
}
