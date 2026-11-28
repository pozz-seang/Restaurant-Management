import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { CartProvider, useCart } from '../context/CartContext';
import { ToastProvider } from '../context/ToastContext';
import ReceiptModal from '../components/ReceiptModal';
import CustomerLayout from '../layouts/CustomerLayout';

function CartTester() {
  const {
    cartItems,
    subtotal,
    itemCount,
    tableToken,
    tableNumber,
    setVerifiedTable,
    addToCart,
    updateQuantity,
    removeFromCart,
    clearCart,
  } = useCart();

  return (
    <div>
      <div data-testid="count">{itemCount}</div>
      <div data-testid="subtotal">{subtotal.toFixed(2)}</div>
      <div data-testid="table-token">{tableToken}</div>
      <div data-testid="table-number">{tableNumber}</div>
      <button
        onClick={() =>
          setVerifiedTable({
            token: 'TBL-SECURE123',
            number: 'T01',
            name: 'Table 01',
            code: 'QR-T01',
          })
        }
      >
        Lock Table
      </button>
      <button
        onClick={() =>
          addToCart(
            { id: 'item-1', name: 'Amok Trey', price: 8.5 },
            {
              variant: { id: 'var-1', name: 'Tiger Prawns', priceAdjustment: 2.0 },
              extras: [{ id: 'ext-1', name: 'Jasmine Rice', price: 1.0 }],
              quantity: 2,
              specialInstructions: 'Less spicy',
            }
          )
        }
      >
        Add Dish
      </button>
      {cartItems.map((ci) => (
        <div key={ci.cartKey}>
          <span>{ci.name}</span>
          <button onClick={() => updateQuantity(ci.cartKey, 1)}>Inc</button>
          <button onClick={() => removeFromCart(ci.cartKey)}>Remove</button>
        </div>
      ))}
      <button onClick={clearCart}>Clear</button>
    </div>
  );
}

describe('SRE KHMER Frontend Component & Context Tests', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('calculates cart quantities, variants, extras, subtotal and locks verified table token', () => {
    render(
      <ToastProvider>
        <CartProvider>
          <CartTester />
        </CartProvider>
      </ToastProvider>
    );

    expect(screen.getByTestId('count').textContent).toBe('0');
    fireEvent.click(screen.getByText('Lock Table'));
    expect(screen.getByTestId('table-token').textContent).toBe('TBL-SECURE123');
    expect(screen.getByTestId('table-number').textContent).toBe('T01');

    fireEvent.click(screen.getByText('Add Dish'));
    // Base $8.50 + Variant $2.00 + Extra $1.00 = $11.50 * 2 = $23.00
    expect(screen.getByTestId('count').textContent).toBe('2');
    expect(screen.getByTestId('subtotal').textContent).toBe('23.00');

    fireEvent.click(screen.getByText('Inc'));
    expect(screen.getByTestId('count').textContent).toBe('3');
    expect(screen.getByTestId('subtotal').textContent).toBe('34.50');

    fireEvent.click(screen.getByText('Remove'));
    expect(screen.getByTestId('count').textContent).toBe('0');
  });

  it('renders ReceiptModal with SRE KHMER itemized breakdown and totals', () => {
    const sampleOrder = {
      orderNumber: 'ORD-20261128-1001',
      trackingToken: 'SK-DEMO-1001',
      createdAt: new Date().toISOString(),
      orderType: 'DINE_IN',
      table: { tableNumber: 'T01' },
      customerName: 'Dara Sokha',
      subtotal: 17.0,
      taxAmount: 0,
      serviceChargeAmount: 0,
      totalAmount: 17.0,
      paymentStatus: 'PAID',
      items: [
        {
          id: 'oi-1',
          quantity: 2,
          itemName: 'Amok Trey',
          totalPrice: 17.0,
          variantName: 'River Fish Fillet',
          extras: [{ extraName: 'Jasmine Rice' }],
        },
      ],
    };

    render(
      <MemoryRouter>
        <ReceiptModal
          order={sampleOrder}
          restaurant={{ name: 'SRE KHMER', settings: { currencySymbol: '$' } }}
          onClose={() => {}}
        />
      </MemoryRouter>
    );

    expect(screen.getByText('ORD-20261128-1001')).toBeTruthy();
    expect(screen.getByText('2x Amok Trey')).toBeTruthy();
    expect(screen.getAllByText('$17.00').length).toBeGreaterThan(0);
  });

  it('renders CustomerLayout with SRE KHMER brand, Book Table modal, and ZERO Staff Portal links', () => {
    render(
      <MemoryRouter initialEntries={['/menu']}>
        <ToastProvider>
          <CartProvider>
            <CustomerLayout onOpenCart={() => {}} />
          </CartProvider>
        </ToastProvider>
      </MemoryRouter>
    );

    expect(screen.getByText('SRE KHMER')).toBeTruthy();
    expect(screen.queryByText(/Staff Portal/i)).toBeNull();
    expect(screen.queryByText(/Management Portal/i)).toBeNull();

    fireEvent.click(screen.getAllByText('Book Table')[0]);
    expect(screen.getByText('Reserve a Dining Table')).toBeTruthy();
  });
});
