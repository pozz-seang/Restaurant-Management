import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShoppingBag,
  X,
  Plus,
  Minus,
  Trash2,
  QrCode,
  ArrowRight,
  ShieldCheck,
  Truck,
  Camera,
  KeyRound,
  MapPin,
  UtensilsCrossed,
} from 'lucide-react';
import api from '../services/api';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  RESTAURANT_CONFIG,
  normalizeKhmerDigits,
  formatUsdKhr,
  formatExchangeRateNote,
} from '../config/restaurantConfig';
import PhoneInput from './PhoneInput';
import ConfirmDialog from './ConfirmDialog';
import { cleanPhoneValue, validateCambodianPhone } from '../utils/validation';

const DeliveryMapPicker = lazy(() => import('./DeliveryMapPicker'));

function generateIdempotencyKey() {
  return `ORD-KEY-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function CartDrawer({ open, onClose, restaurant }) {
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();

  const {
    cartItems,
    subtotal,
    tableNumber,
    tableToken,
    tableName,
    setVerifiedTable,
    clearVerifiedTable,
    qrCode,
    orderType,
    setOrderType,
    updateQuantity,
    setCartItemQuantity,
    removeFromCart,
    clearCart,
    saveOrderReference,
    guestToken,
  } = useCart();

  // Checkout Form State
  const [customerName, setCustomerName] = useState(user?.fullName || '');
  const [customerPhone, setCustomerPhone] = useState(cleanPhoneValue(user?.phone));
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryLat, setDeliveryLat] = useState(null);
  const [deliveryLng, setDeliveryLng] = useState(null);
  const [deliveryNote, setDeliveryNote] = useState('');
  const [allowAddressOnlyFallback, setAllowAddressOnlyFallback] = useState(false);
  const [suggestedPinAddress, setSuggestedPinAddress] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const idempotencyKeyRef = useRef(generateIdempotencyKey());

  // [UI-12] Cart item remove confirmation state
  const [removeTarget, setRemoveTarget] = useState(null);

  // [M-2] Table QR recovery state (manual code entry + optional camera scanner)
  const [showCodeEntry, setShowCodeEntry] = useState(false);
  const [tableCodeInput, setTableCodeInput] = useState('');
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [tableCodeError, setTableCodeError] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerError, setScannerError] = useState('');
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  useEffect(() => {
    if (user && user.role === 'CUSTOMER') {
      const cleaned = cleanPhoneValue(user.phone);
      setCustomerName((prev) => prev || user.fullName || '');
      setCustomerPhone((prev) => cleanPhoneValue(prev) || cleaned);
    }
  }, [user]);

  useEffect(() => {
    idempotencyKeyRef.current = generateIdempotencyKey();
  }, [cartItems]);

  const stopScanner = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScannerOpen(false);
  };

  useEffect(() => {
    if (!open) {
      stopScanner();
    }
    return () => stopScanner();
  }, [open]);

  // Close drawer on Escape when confirm dialog is not open
  useEffect(() => {
    if (!open || removeTarget) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, removeTarget, onClose]);

  const verifyTableCode = async (rawCode) => {
    const trimmed = String(rawCode || '').trim();
    if (!trimmed) {
      setTableCodeError('Please enter a table code (e.g. from your table tent / QR card).');
      return;
    }
    setVerifyingCode(true);
    setTableCodeError('');
    try {
      const res = await api.get(`/qr-codes/verify/${encodeURIComponent(trimmed)}`);
      const verified = res.data.data;
      if (verified.table) {
        setVerifiedTable({
          token: verified.tableToken || verified.table.tableToken || trimmed,
          number: verified.table.tableNumber,
          name: verified.table.name,
          code: verified.code,
        });
        setShowCodeEntry(false);
        stopScanner();
        toast.success(`Connected to Table ${verified.table.tableNumber}`);
      } else {
        setTableCodeError('This QR code is general-menu only. Ask staff for your table code.');
      }
    } catch (err) {
      setTableCodeError(
        err.response?.data?.message || 'Table code not recognized. Please check with our staff.'
      );
    } finally {
      setVerifyingCode(false);
    }
  };

  const handleStartScanner = async () => {
    setScannerError('');
    setScannerOpen(true);
    setShowCodeEntry(true);

    if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setScannerError('Camera access is not supported in this browser — enter your table code below.');
      return;
    }
    if (!('BarcodeDetector' in window)) {
      setScannerError(
        'In-browser QR detection is unavailable on this device — please scan with your phone camera app or enter the table code below.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      const scanFrame = async () => {
        if (!streamRef.current || !videoRef.current) return;
        try {
          const codes = await detector.detect(videoRef.current);
          if (codes && codes.length > 0 && codes[0].rawValue) {
            const raw = codes[0].rawValue;
            const parsedUrl = raw.startsWith('http') ? new URL(raw) : null;
            const extracted = parsedUrl
              ? parsedUrl.searchParams.get('table') || parsedUrl.searchParams.get('qr') || raw
              : raw;
            await verifyTableCode(extracted);
            return;
          }
        } catch {
          // ignore transient detection frame errors
        }
        if (streamRef.current) requestAnimationFrame(scanFrame);
      };
      requestAnimationFrame(scanFrame);
    } catch {
      setScannerError('Camera permission denied or unavailable — enter your table code below.');
    }
  };

  const currencySymbol = restaurant?.settings?.currencySymbol || '$';
  const khrPerUsd = restaurant?.settings?.khrPerUsd || RESTAURANT_CONFIG.KHR_PER_USD;
  const allowDelivery = restaurant?.settings?.allowDelivery !== false;
  const taxRate = restaurant?.settings ? Number(restaurant.settings.taxPercentage) / 100 : 0;
  const serviceRate =
    orderType === 'DINE_IN' && restaurant?.settings
      ? Number(restaurant.settings.serviceChargePercentage) / 100
      : 0;

  const taxAmount = Number((subtotal * taxRate).toFixed(2));
  const serviceChargeAmount = Number((subtotal * serviceRate).toFixed(2));
  const totalAmount = Number((subtotal + taxAmount + serviceChargeAmount).toFixed(2));

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    if (submittingOrder) return;
    setCheckoutError('');

    if (cartItems.length === 0) {
      setCheckoutError('Your cart is empty.');
      return;
    }

    if (orderType === 'DINE_IN' && !tableToken && !qrCode) {
      setCheckoutError(
        'Please connect your dining table (scan QR or enter table code), or switch to Takeaway / Delivery.'
      );
      return;
    }

    const phoneCheck = validateCambodianPhone(customerPhone, {
      required: orderType === 'DELIVERY',
    });
    if (!phoneCheck.valid) {
      setCheckoutError(phoneCheck.error);
      return;
    }

    if (orderType === 'DELIVERY') {
      if (!deliveryAddress.trim()) {
        setCheckoutError('Please enter a delivery address.');
        return;
      }
      if (!allowAddressOnlyFallback && (deliveryLat == null || deliveryLng == null)) {
        setCheckoutError(
          'Please drop your delivery pin on the map (or select "Can\'t load map? Enter address only").'
        );
        return;
      }
    }

    setSubmittingOrder(true);
    try {
      const payload = {
        tableToken: orderType === 'DINE_IN' ? tableToken || null : null,
        qrCode: qrCode || null,
        idempotencyKey: idempotencyKeyRef.current,
        guestToken: guestToken || null,
        orderType,
        customerName: customerName.trim() || 'Guest Customer',
        customerPhone: phoneCheck.canonical || null,
        deliveryAddress: orderType === 'DELIVERY' ? deliveryAddress.trim() : null,
        deliveryLat: orderType === 'DELIVERY' && !allowAddressOnlyFallback ? deliveryLat : null,
        deliveryLng: orderType === 'DELIVERY' && !allowAddressOnlyFallback ? deliveryLng : null,
        deliveryNote: orderType === 'DELIVERY' ? deliveryNote.trim() || null : null,
        specialInstructions: orderNotes.trim() || null,
        items: cartItems.map((item) => ({
          menuItemId: item.menuItemId,
          quantity: item.quantity,
          variantId: item.variantId,
          extraIds: item.extraIds,
          specialInstructions: item.specialInstructions || null,
        })),
      };

      const res = await api.post('/orders', payload, {
        headers: {
          'X-Idempotency-Key': idempotencyKeyRef.current,
          ...(guestToken ? { 'X-Guest-Token': guestToken } : {}),
        },
      });
      const createdOrder = res.data.data;

      saveOrderReference(createdOrder.trackingToken);
      clearCart();
      onClose?.();
      toast.success(`Order ${createdOrder.orderNumber} sent to the kitchen!`);
      navigate(`/track/${createdOrder.trackingToken}`);
    } catch (err) {
      const msg =
        err.response?.data?.message ||
        'Unable to submit order. Please verify your items and try again.';
      setCheckoutError(msg);
      toast.error(msg);
    } finally {
      setSubmittingOrder(false);
    }
  };

  if (!open) return null;

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Your Order Cart"
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#202824]/65 p-0 sm:p-4 backdrop-blur-xs animate-backdrop-in"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose?.();
        }}
      >
        <div className="flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#18211D] shadow-2xl border-t-4 border-[#C9A45C] animate-sheet-up">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#27352E] px-5 py-4">
            <div className="flex items-center gap-2">
              <ShoppingBag className="h-5 w-5 text-[#C9A45C]" />
              <h2 className="text-lg font-extrabold text-[#164B3B] dark:text-[#F8F5EE]">
                Your Order Cart
              </h2>
            </div>
            <button
              type="button"
              aria-label="Close cart"
              onClick={() => onClose?.()}
              className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto no-scrollbar p-5 space-y-5">
            {cartItems.length === 0 ? (
              <div className="py-12 text-center space-y-4">
                <ShoppingBag className="mx-auto h-12 w-12 text-slate-300 dark:text-slate-600" />
                <div>
                  <p className="text-sm font-extrabold text-[#164B3B] dark:text-[#F8F5EE]">
                    Your cart is empty
                  </p>
                  {/* TODO: native Khmer review */}
                  <p lang="km" className="mt-1 text-xs font-bold text-[#A6833E] dark:text-[#DFC180]">
                    កន្ត្រករបស់អ្នកមិនទាន់មានមុខម្ហូបទេ
                  </p>
                  <p className="mt-1 text-xs font-semibold text-slate-500">
                    Tap any dish on the SRE KHMER menu to begin your order.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose?.();
                    navigate('/menu');
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl bg-[#164B3B] px-5 py-2.5 text-xs font-extrabold text-[#F8F5EE] shadow-sm hover:bg-[#0F352A]"
                >
                  <UtensilsCrossed className="h-4 w-4 text-[#C9A45C]" />
                  <span>Browse Menu · </span>
                  <span lang="km">មើលមុខម្ហូប</span>
                </button>
              </div>
            ) : (
              <>
                <div className="space-y-3">
                  {cartItems.map((item) => (
                    <div
                      key={item.cartKey}
                      className="rounded-2xl border border-slate-200 dark:border-[#27352E] p-3.5 space-y-2.5 bg-[#F8F5EE]/60 dark:bg-[#111714]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h4 className="text-sm font-extrabold">{item.name}</h4>
                          {item.variantName && (
                            <p className="text-xs font-semibold text-slate-500">
                              Option: {item.variantName}
                            </p>
                          )}
                          {item.extras && item.extras.length > 0 && (
                            <p className="text-xs font-semibold text-slate-500">
                              Extras: {item.extras.map((e) => e.name).join(', ')}
                            </p>
                          )}
                          {item.specialInstructions && (
                            <p className="text-xs font-bold italic text-[#A6833E]">
                              Note: &quot;{item.specialInstructions}&quot;
                            </p>
                          )}
                        </div>
                        <span className="text-sm font-extrabold text-[#164B3B] dark:text-[#DFC180] text-right">
                          {formatUsdKhr(item.unitTotal * item.quantity, currencySymbol, khrPerUsd)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between pt-1">
                        <div className="flex items-center gap-1 rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] px-1.5 py-0.5">
                          <button
                            type="button"
                            aria-label={`Decrease ${item.name} quantity`}
                            onClick={() => {
                              if (item.quantity <= 1) {
                                setRemoveTarget({
                                  cartKey: item.cartKey,
                                  name: item.name,
                                  nameKh: item.nameKh,
                                });
                              } else {
                                updateQuantity(item.cartKey, -1);
                              }
                            }}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center p-1.5"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <input
                            type="text"
                            inputMode="numeric"
                            aria-label={`${item.name} quantity`}
                            value={item.quantity}
                            onChange={(e) => {
                              const cleaned = normalizeKhmerDigits(e.target.value).replace(/\D/g, '');
                              if (!cleaned) return;
                              const num = Number(cleaned);
                              if (num > RESTAURANT_CONFIG.MAX_QTY_PER_ITEM) {
                                toast.info(
                                  `Max ${RESTAURANT_CONFIG.MAX_QTY_PER_ITEM} per item; call us for larger orders`
                                );
                              }
                              setCartItemQuantity(item.cartKey, num);
                            }}
                            className="w-10 bg-transparent text-center text-xs font-extrabold focus:outline-none"
                          />
                          <button
                            type="button"
                            aria-label={`Increase ${item.name} quantity`}
                            disabled={item.quantity >= RESTAURANT_CONFIG.MAX_QTY_PER_ITEM}
                            onClick={() => updateQuantity(item.cartKey, 1)}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center p-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setRemoveTarget({
                              cartKey: item.cartKey,
                              name: item.name,
                              nameKh: item.nameKh,
                            })
                          }
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2 text-xs font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <form
                  id="checkout-form"
                  onSubmit={handlePlaceOrder}
                  className="space-y-4 border-t border-slate-200 dark:border-[#27352E] pt-4"
                >
                  <div>
                    <label className="block text-xs font-extrabold uppercase tracking-wider">
                      Order Type
                    </label>
                    <div className={`mt-2 grid gap-2 ${allowDelivery ? 'grid-cols-3' : 'grid-cols-2'}`}>
                      <button
                        type="button"
                        onClick={() => setOrderType('DINE_IN')}
                        className={`rounded-xl border-2 py-2.5 text-[11px] font-extrabold transition ${
                          orderType === 'DINE_IN'
                            ? 'border-[#164B3B] bg-[#164B3B] text-[#F8F5EE]'
                            : 'border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714]'
                        }`}
                      >
                        Dine-In (QR)
                      </button>
                      <button
                        type="button"
                        onClick={() => setOrderType('TAKEAWAY')}
                        className={`rounded-xl border-2 py-2.5 text-[11px] font-extrabold transition ${
                          orderType === 'TAKEAWAY'
                            ? 'border-[#164B3B] bg-[#164B3B] text-[#F8F5EE]'
                            : 'border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714]'
                        }`}
                      >
                        Takeaway
                      </button>
                      {allowDelivery && (
                        <button
                          type="button"
                          onClick={() => setOrderType('DELIVERY')}
                          className={`rounded-xl border-2 py-2.5 text-[11px] font-extrabold transition ${
                            orderType === 'DELIVERY'
                              ? 'border-[#164B3B] bg-[#164B3B] text-[#F8F5EE]'
                              : 'border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714]'
                          }`}
                        >
                          Delivery
                        </button>
                      )}
                    </div>
                  </div>

                  {orderType === 'DINE_IN' && (
                    <div className="space-y-2.5">
                      {tableToken && tableNumber ? (
                        <div className="flex items-center justify-between gap-2 rounded-2xl border-2 border-[#C9A45C]/50 bg-[#F8F5EE] dark:bg-[#111714] px-3.5 py-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <ShieldCheck className="h-5 w-5 text-[#164B3B] dark:text-[#C9A45C] shrink-0" />
                            <div className="min-w-0">
                              <p className="text-xs font-extrabold truncate">
                                Table {tableNumber} ✓ {tableName ? `— ${tableName}` : ''}
                              </p>
                              <p className="text-[11px] font-semibold text-[#A6833E]">
                                Connected via table QR · <span lang="km">ភ្ជាប់តុរួចរាល់</span>
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              clearVerifiedTable();
                              setShowCodeEntry(true);
                            }}
                            className="shrink-0 min-h-[36px] rounded-xl border border-slate-300 dark:border-[#27352E] bg-white dark:bg-[#18211D] px-2.5 py-1 text-[11px] font-extrabold text-[#164B3B] dark:text-[#DFC180] hover:border-[#C9A45C]"
                          >
                            Change
                          </button>
                        </div>
                      ) : (
                        <div className="rounded-2xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 p-3.5 text-xs text-amber-950 dark:text-amber-100 space-y-2.5">
                          <div>
                            <p className="font-extrabold flex items-center gap-1.5">
                              <QrCode className="h-4 w-4 text-amber-700 dark:text-amber-300 shrink-0" />
                              <span>Table QR Code Not Scanned</span>
                            </p>
                            {/* TODO: native Khmer review */}
                            <p
                              lang="km"
                              className="mt-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-200"
                            >
                              មិនទាន់បានស្កេន QR តុទេ។ សូមជ្រើសជម្រើសខាងក្រោម៖
                            </p>
                          </div>

                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => setOrderType('TAKEAWAY')}
                              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-[#164B3B] px-3 py-2 text-[11px] font-extrabold text-[#F8F5EE] shadow-xs hover:bg-[#0F352A]"
                            >
                              Switch to Takeaway · <span lang="km">ខ្ចប់</span>
                            </button>
                            <button
                              type="button"
                              onClick={handleStartScanner}
                              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-amber-400 bg-white dark:bg-[#18211D] px-3 py-2 text-[11px] font-extrabold text-[#164B3B] dark:text-[#DFC180]"
                            >
                              <Camera className="h-3.5 w-3.5" />
                              Scan table QR
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowCodeEntry((prev) => !prev)}
                              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-amber-400 bg-white dark:bg-[#18211D] px-3 py-2 text-[11px] font-extrabold text-[#164B3B] dark:text-[#DFC180]"
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                              Enter table code
                            </button>
                          </div>

                          {scannerOpen && (
                            <div className="rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] p-2.5 space-y-2">
                              <div className="flex items-center justify-between">
                                <span className="text-[11px] font-extrabold">Camera QR Scanner</span>
                                <button
                                  type="button"
                                  onClick={stopScanner}
                                  className="rounded-lg px-2 py-1 text-[11px] font-bold text-rose-600"
                                >
                                  Close
                                </button>
                              </div>
                              {scannerError ? (
                                <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                                  {scannerError}
                                </p>
                              ) : (
                                <video
                                  ref={videoRef}
                                  muted
                                  playsInline
                                  className="h-40 w-full rounded-lg bg-black object-cover"
                                />
                              )}
                            </div>
                          )}

                          {showCodeEntry && (
                            <div className="flex flex-col sm:flex-row gap-2 pt-1">
                              <input
                                type="text"
                                value={tableCodeInput}
                                onChange={(e) => setTableCodeInput(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    verifyTableCode(tableCodeInput);
                                  }
                                }}
                                placeholder="Enter table code from QR card"
                                aria-label="Table code"
                                className="min-h-[44px] flex-1 rounded-xl border-2 border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#111714] px-3 py-2 text-xs font-bold text-[#202824] dark:text-[#F8F5EE] focus:border-[#C9A45C] focus:outline-none"
                              />
                              <button
                                type="button"
                                disabled={verifyingCode}
                                onClick={() => verifyTableCode(tableCodeInput)}
                                className="min-h-[44px] rounded-xl bg-[#C9A45C] px-4 py-2 text-xs font-extrabold text-[#164B3B] hover:bg-[#DFC180] disabled:opacity-50"
                              >
                                {verifyingCode ? 'Checking...' : 'Verify'}
                              </button>
                            </div>
                          )}
                          {tableCodeError && (
                            <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400">
                              {tableCodeError}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {orderType === 'DELIVERY' && (
                    <div className="space-y-3">
                      {!allowAddressOnlyFallback && (
                        <Suspense
                          fallback={
                            <div className="h-[220px] w-full animate-pulse rounded-2xl bg-slate-100 dark:bg-[#111714]" />
                          }
                        >
                          <DeliveryMapPicker
                            lat={deliveryLat}
                            lng={deliveryLng}
                            onLocationChange={(nextLat, nextLng) => {
                              setDeliveryLat(nextLat);
                              setDeliveryLng(nextLng);
                            }}
                            onSuggestedAddress={(suggestedAddress) => {
                              if (suggestedAddress) {
                                setSuggestedPinAddress(suggestedAddress);
                                if (!deliveryAddress.trim()) {
                                  setDeliveryAddress(suggestedAddress);
                                }
                              }
                            }}
                          />
                        </Suspense>
                      )}

                      {suggestedPinAddress && !allowAddressOnlyFallback && (
                        <button
                          type="button"
                          onClick={() => setDeliveryAddress(suggestedPinAddress)}
                          className="flex w-full items-start gap-1.5 rounded-xl border border-[#C9A45C]/50 bg-[#F8F5EE] dark:bg-[#111714] px-3 py-2 text-left text-[11px] font-bold text-[#164B3B] dark:text-[#DFC180]"
                        >
                          <MapPin className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#C9A45C]" />
                          <span className="line-clamp-2">
                            Use pin suggestion: {suggestedPinAddress}
                          </span>
                        </button>
                      )}

                      <div>
                        <label className="flex items-center gap-1.5 text-xs font-bold">
                          <Truck className="h-3.5 w-3.5 text-[#C9A45C]" />
                          Delivery Address *
                        </label>
                        <input
                          type="text"
                          required
                          value={deliveryAddress}
                          onChange={(e) => setDeliveryAddress(e.target.value)}
                          placeholder="Street, Sangkat, Khan, Phnom Penh..."
                          className="mt-1 w-full rounded-xl border-2 border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-3.5 py-2.5 text-sm font-semibold focus:border-[#C9A45C] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold">
                          Delivery Note (optional) ·{' '}
                          <span lang="km" className="font-semibold text-slate-500">
                            សម្គាល់ទីតាំង
                          </span>
                        </label>
                        <input
                          type="text"
                          value={deliveryNote}
                          onChange={(e) => setDeliveryNote(e.target.value)}
                          placeholder="Gate color, building, floor, call on arrival..."
                          className="mt-1 w-full rounded-xl border-2 border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-3.5 py-2 text-xs font-semibold focus:border-[#C9A45C] focus:outline-none"
                        />
                      </div>

                      <label className="flex items-center gap-2 text-[11px] font-bold text-slate-600 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={allowAddressOnlyFallback}
                          onChange={(e) => setAllowAddressOnlyFallback(e.target.checked)}
                          className="h-4 w-4 accent-[#164B3B]"
                        />
                        <span>Can&apos;t load map? Enter address only</span>
                      </label>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-xs font-bold">Your Name</label>
                      <input
                        type="text"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="Guest Name"
                        className="mt-1 w-full rounded-xl border-2 border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-3.5 py-2.5 text-sm font-semibold focus:border-[#C9A45C] focus:outline-none"
                      />
                    </div>
                    <PhoneInput
                      id="checkout-phone"
                      required={orderType === 'DELIVERY'}
                      label={orderType === 'DELIVERY' ? 'Phone' : 'Phone (Optional)'}
                      value={customerPhone}
                      onChange={setCustomerPhone}
                      placeholder="012 345 678 or +855 12 345 678"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold">
                      Special Instructions for Kitchen
                    </label>
                    <textarea
                      rows={2}
                      value={orderNotes}
                      onChange={(e) => setOrderNotes(e.target.value)}
                      placeholder="Allergies, spice level, serve drinks first..."
                      className="mt-1 w-full rounded-xl border-2 border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-3.5 py-2 text-sm font-medium focus:border-[#C9A45C] focus:outline-none"
                    />
                  </div>

                  {checkoutError && (
                    <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-bold text-rose-700">
                      {checkoutError}
                    </div>
                  )}
                </form>
              </>
            )}
          </div>

          {cartItems.length > 0 && (
            <div className="border-t border-slate-200 dark:border-[#27352E] bg-[#F8F5EE] dark:bg-[#111714] p-4 sm:p-5 space-y-3">
              <div className="space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span className="font-bold">
                    {currencySymbol}
                    {subtotal.toFixed(2)}
                  </span>
                </div>
                {taxAmount > 0 && (
                  <div className="flex justify-between">
                    <span>Tax ({restaurant?.settings?.taxPercentage}%)</span>
                    <span className="font-bold">
                      {currencySymbol}
                      {taxAmount.toFixed(2)}
                    </span>
                  </div>
                )}
                {serviceChargeAmount > 0 && (
                  <div className="flex justify-between">
                    <span>Service Charge ({restaurant?.settings?.serviceChargePercentage}%)</span>
                    <span className="font-bold">
                      {currencySymbol}
                      {serviceChargeAmount.toFixed(2)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between border-t border-slate-200 dark:border-[#27352E] pt-2 text-base font-extrabold text-[#164B3B] dark:text-[#DFC180]">
                  <span>Total (USD / KHR)</span>
                  <span className="text-right">
                    {formatUsdKhr(totalAmount, currencySymbol, khrPerUsd)}
                  </span>
                </div>
                <p className="pr-1 text-[10px] font-bold leading-relaxed text-slate-500 text-right">
                  {formatExchangeRateNote(khrPerUsd)}
                </p>
              </div>

              {orderType === 'DINE_IN' && !tableToken && !qrCode && (
                <p className="text-[11px] font-bold text-amber-700 dark:text-amber-300 text-center">
                  Connect a table QR / code above or switch to Takeaway to submit.
                </p>
              )}

              <button
                type="submit"
                form="checkout-form"
                disabled={submittingOrder || (orderType === 'DINE_IN' && !tableToken && !qrCode)}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-[#164B3B] py-3.5 text-sm font-extrabold text-[#F8F5EE] shadow-md hover:bg-[#0F352A] active:scale-[0.99] disabled:bg-slate-300 disabled:text-slate-500"
              >
                <span>{submittingOrder ? 'Sending to Kitchen...' : 'Submit Order to Kitchen'}</span>
                <ArrowRight className="h-4 w-4 text-[#C9A45C]" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* [UI-12] Accessible Cart Remove Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(removeTarget)}
        title={`Remove ${removeTarget?.name || 'item'} from cart?`}
        message={`Are you sure you want to remove "${removeTarget?.name || ''}" from your order?`}
        messageKm={`តើអ្នកពិតជាចង់ដក "${removeTarget?.nameKh || removeTarget?.name || ''}" ចេញពីកន្ត្រកមែនទេ?`}
        confirmLabel="Remove · ដកចេញ"
        cancelLabel="Keep · រក្សាទុក"
        variant="danger"
        onCancel={() => setRemoveTarget(null)}
        onConfirm={() => {
          if (removeTarget?.cartKey) {
            removeFromCart(removeTarget.cartKey);
          }
          setRemoveTarget(null);
        }}
      />
    </>
  );
}
