import React from 'react';
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AuthProvider } from '../context/AuthContext';
import { ThemeProvider } from '../context/ThemeContext';
import { CartProvider, useCart } from '../context/CartContext';
import { ToastProvider } from '../context/ToastContext';
import ReceiptModal from '../components/ReceiptModal';
import InteractiveTableMap from '../components/InteractiveTableMap';
import ConfirmDialog from '../components/ConfirmDialog';
import CustomerLayout from '../layouts/CustomerLayout';
import PhoneInput from '../components/PhoneInput';
import { formatReservationSlot, formatPhnomPenhDateTime } from '../utils/datetime';
import { getOrderOriginMeta } from '../utils/orderOrigin';
import {
  normalizeKhmerDigits,
  usdToKhr,
  formatUsdKhr,
} from '../config/restaurantConfig';
import {
  validateCambodianPhone,
  cleanPhoneValue,
  generateBookingSlots,
} from '../utils/validation';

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
    sessionStorage.clear();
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

  it('renders CustomerLayout globally with working Cart drawer on Home, session-only Table badge, and ZERO Staff Portal links', () => {
    // Legacy persistent localStorage table data must be ignored & cleared on startup
    localStorage.setItem('rms_table_number', 'T01');
    localStorage.setItem('rms_table_token', 'TBL-STALE');
    localStorage.setItem(
      'rms_table_session',
      JSON.stringify({ token: 'TBL-STALE', number: 'T01', verifiedAt: Date.now() })
    );

    render(
      <MemoryRouter initialEntries={['/']}>
        <ThemeProvider>
          <ToastProvider>
            <AuthProvider>
              <CartProvider>
                <CustomerLayout />
              </CartProvider>
            </AuthProvider>
          </ToastProvider>
        </ThemeProvider>
      </MemoryRouter>
    );

    expect(screen.getByText('SRE KHMER')).toBeTruthy();
    expect(screen.queryByText(/Staff Portal/i)).toBeNull();
    expect(screen.queryByText(/Management Portal/i)).toBeNull();

    // Stale Table T01 badge must NOT appear and legacy localStorage keys must be cleared
    expect(screen.queryByText('Table T01')).toBeNull();
    expect(localStorage.getItem('rms_table_session')).toBeNull();
    expect(localStorage.getItem('rms_table_number')).toBeNull();

    // Clicking Cart on Home ("/") must open the global Cart Drawer
    fireEvent.click(screen.getByLabelText(/Open cart/i));
    expect(screen.getByText('Your Order Cart')).toBeTruthy();
    expect(screen.getByText('Your cart is empty')).toBeTruthy();

    // Close drawer cleanly
    fireEvent.click(screen.getByLabelText('Close cart'));
    expect(screen.queryByText('Your Order Cart')).toBeNull();
  });

  it('stores active Table badge in sessionStorage only and clears it when dismissed', () => {
    sessionStorage.setItem(
      'rms_table_session',
      JSON.stringify({ token: 'TBL-LIVE123', number: 'T01', name: 'Lotus Window', verifiedAt: Date.now() })
    );

    render(
      <MemoryRouter initialEntries={['/menu?table=TBL-LIVE123']}>
        <ThemeProvider>
          <ToastProvider>
            <AuthProvider>
              <CartProvider>
                <CustomerLayout />
              </CartProvider>
            </AuthProvider>
          </ToastProvider>
        </ThemeProvider>
      </MemoryRouter>
    );

    expect(screen.getByText('Table T01')).toBeTruthy();
    expect(localStorage.getItem('rms_table_session')).toBeNull();
    expect(sessionStorage.getItem('rms_table_session')).toContain('TBL-LIVE123');

    fireEvent.click(screen.getByLabelText('Clear active table'));
    expect(screen.queryByText('Table T01')).toBeNull();
    expect(sessionStorage.getItem('rms_table_session')).toBeNull();
  });

  it('renders InteractiveTableMap with available/occupied/reserved/unavailable tables and prevents selecting disabled tables', () => {
    const selectedIds = [];
    const sampleTables = [
      {
        id: 't-1',
        tableNumber: 'T01',
        name: 'Lotus Window',
        capacity: 2,
        floorZone: 'Main Hall',
        tableShape: 'ROUND',
        bookingStatus: 'AVAILABLE',
        isBookable: true,
      },
      {
        id: 't-2',
        tableNumber: 'T02',
        name: 'Center Dining',
        capacity: 4,
        floorZone: 'Main Hall',
        tableShape: 'SQUARE',
        bookingStatus: 'RESERVED',
        isBookable: false,
        unavailableReason: 'Reserved for an overlapping time slot',
      },
      {
        id: 't-3',
        tableNumber: 'T03',
        name: 'VIP Room',
        capacity: 8,
        floorZone: 'Private VIP',
        tableShape: 'VIP_BOOTH',
        bookingStatus: 'OCCUPIED',
        isBookable: false,
        unavailableReason: 'Currently occupied by dining guests',
      },
    ];

    render(
      <InteractiveTableMap
        tables={sampleTables}
        selectedTableId=""
        guestCount={2}
        onSelectTable={(t) => selectedIds.push(t.id)}
      />
    );

    expect(screen.getByText('T01')).toBeTruthy();
    expect(screen.getByText('T02')).toBeTruthy();
    expect(screen.getByText('T03')).toBeTruthy();

    fireEvent.click(screen.getByText('T02'));
    fireEvent.click(screen.getByText('T03'));
    expect(selectedIds.length).toBe(0);

    fireEvent.click(screen.getByText('T01'));
    expect(selectedIds).toEqual(['t-1']);
  });

  it('renders ConfirmDialog and triggers confirm/cancel callbacks cleanly', () => {
    let confirmed = false;
    let cancelled = false;
    render(
      <ConfirmDialog
        open
        title="Delete Item?"
        message="Are you sure?"
        confirmLabel="Yes Delete"
        onConfirm={() => {
          confirmed = true;
        }}
        onCancel={() => {
          cancelled = true;
        }}
      />
    );

    fireEvent.click(screen.getByText('Yes Delete'));
    expect(confirmed).toBe(true);
    fireEvent.click(screen.getByText('Cancel'));
    expect(cancelled).toBe(true);
  });

  it('formats reservation slot durations clearly in Asia/Phnom_Penh UTC+7 and labels order origins', () => {
    const slotLabel = formatReservationSlot('2026-12-03T18:00:00+07:00', 90);
    expect(slotLabel).toContain('6:00 PM');
    expect(slotLabel).toContain('7:30 PM');
    expect(slotLabel).toContain('90-min reservation slot');

    const dateTimeLabel = formatPhnomPenhDateTime('2026-12-03T18:00:00+07:00');
    expect(dateTimeLabel).toContain('6:00 PM');

    expect(getOrderOriginMeta({ orderOrigin: 'QR_TABLE' }).label).toBe('QR Table Order');
    expect(getOrderOriginMeta({ orderOrigin: 'WALK_IN' }).label).toBe('Walk-In / POS');
    expect(getOrderOriginMeta({ orderOrigin: 'RESERVATION' }).label).toBe('Reservation');
  });

  it('[UI-7, UI-9, UI-10, M-5b] Normalizes Khmer digits, validates Cambodian phones, enforces 07:00-22:00 slots, and formats USD + KHR', () => {
    expect(normalizeKhmerDigits('២០')).toBe('20');
    expect(usdToKhr(10, 4100, 100)).toBe(41000);
    expect(formatUsdKhr(9.5, '$', 4100)).toBe('$9.50 · ៛39,000');

    expect(cleanPhoneValue('N/A')).toBe('');
    expect(validateCambodianPhone('abc', { required: false }).valid).toBe(false);
    expect(validateCambodianPhone('០១២ ៣៤៥ ៦៧៨', { required: true })).toMatchObject({
      valid: true,
      canonical: '+85512345678',
    });

    const slots90 = generateBookingSlots(90);
    expect(slots90[0].value).toBe('07:00');
    expect(slots90[slots90.length - 1].value).toBe('20:30');
    expect(slots90.some((s) => s.value === '21:30')).toBe(false);
  });

  it('[UI-10, UI-12] PhoneInput strips letters while converting Khmer digits, and ConfirmDialog closes on Escape', () => {
    let val = '';
    const onChange = (next) => {
      val = next;
    };
    const { rerender } = render(<PhoneInput value={val} onChange={onChange} />);
    const input = screen.getByRole('textbox');
    fireEvent.change(input, { target: { value: '០១២ abc ៣៤៥' } });
    expect(val).toBe('012 345');

    let cancelled = false;
    rerender(
      <ConfirmDialog
        open
        title="Sign Out?"
        message="Leave account?"
        confirmLabel="Sign Out"
        onConfirm={() => {}}
        onCancel={() => {
          cancelled = true;
        }}
      />
    );
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(cancelled).toBe(true);
  });
});
