import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  Search,
  Sparkles,
  Clock,
  Plus,
  Minus,
  Trash2,
  ShoppingBag,
  X,
  Check,
  QrCode,
  AlertCircle,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Lock,
  Truck,
} from 'lucide-react';
import api, { resolveImageUrl } from '../../services/api';
import { useCart } from '../../context/CartContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { PLACEHOLDER_ASSETS, RESTAURANT_BRAND } from '../../config/assets';

function generateIdempotencyKey() {
  return `ORD-KEY-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function DigitalMenuPage({ cartOpen, setCartOpen }) {
  const [searchParams] = useSearchParams();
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
    qrCode,
    setQrCode,
    orderType,
    setOrderType,
    addToCart,
    updateQuantity,
    removeFromCart,
    clearCart,
    saveOrderReference,
  } = useCart();

  const [restaurant, setRestaurant] = useState(null);
  const [categories, setCategories] = useState([]);
  const [menuItems, setMenuItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const [selectedCategory, setSelectedCategory] = useState(searchParams.get('category') || 'ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [popularOnly, setPopularOnly] = useState(false);
  const [bannerIndex, setBannerIndex] = useState(0);

  const [qrBannerMessage, setQrBannerMessage] = useState('');
  const [qrError, setQrError] = useState('');

  // Food Detail Modal State
  const [activeFood, setActiveFood] = useState(null);
  const [selectedVariant, setSelectedVariant] = useState(null);
  const [selectedExtras, setSelectedExtras] = useState([]);
  const [itemQuantity, setItemQuantity] = useState(1);
  const [itemNotes, setItemNotes] = useState('');

  // Checkout Form State
  const [customerName, setCustomerName] = useState(user?.fullName || '');
  const [customerPhone, setCustomerPhone] = useState(user?.phone || '');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const idempotencyKeyRef = useRef(generateIdempotencyKey());

  useEffect(() => {
    if (user && user.role === 'CUSTOMER') {
      setCustomerName((prev) => prev || user.fullName || '');
      setCustomerPhone((prev) => prev || user.phone || '');
    }
  }, [user]);

  useEffect(() => {
    const catParam = searchParams.get('category');
    if (catParam) setSelectedCategory(catParam);
  }, [searchParams]);

  const banners = useMemo(() => {
    const base = [...PLACEHOLDER_ASSETS.banners];
    if (restaurant?.coverImageUrl) {
      base[0] = {
        ...base[0],
        title: `Welcome to ${restaurant.name || RESTAURANT_BRAND.name}`,
        subtitle: restaurant.description || base[0].subtitle,
        imageUrl: resolveImageUrl(restaurant.coverImageUrl),
      };
    }
    return base;
  }, [restaurant]);

  useEffect(() => {
    const timer = setInterval(() => {
      setBannerIndex((prev) => (prev + 1) % banners.length);
    }, 6000);
    return () => clearInterval(timer);
  }, [banners.length]);

  useEffect(() => {
    async function loadInitialData() {
      setLoading(true);
      try {
        const [settingsRes, catRes, menuRes] = await Promise.all([
          api.get('/settings'),
          api.get('/categories'),
          api.get('/menu'),
        ]);
        setRestaurant(settingsRes.data.data);
        setCategories(catRes.data.data || []);
        setMenuItems(menuRes.data.data || []);
      } catch (err) {
        console.error('Failed to load digital menu:', err);
        toast.error('Could not load menu. Please refresh the page.');
      } finally {
        setLoading(false);
      }
    }
    loadInitialData();
  }, []);

  useEffect(() => {
    const urlTableParam = searchParams.get('table');
    const urlQrParam = searchParams.get('qr');
    const tokenToVerify = urlTableParam || urlQrParam;

    if (!tokenToVerify) return;

    api
      .get(`/qr-codes/verify/${encodeURIComponent(tokenToVerify.trim())}`)
      .then((res) => {
        const verified = res.data.data;
        if (verified.table) {
          setVerifiedTable({
            token: verified.tableToken || verified.table.tableToken || tokenToVerify,
            number: verified.table.tableNumber,
            name: verified.table.name,
            code: verified.code,
          });
          setQrBannerMessage(
            `Table ${verified.table.tableNumber} (${verified.table.name}) verified. Your dishes will be served directly to your table.`
          );
          toast.info(`Connected to Table ${verified.table.tableNumber}`);
        } else {
          setQrCode(verified.code);
          setQrBannerMessage('សូមស្វាគមន៍! Welcome to SRE KHMER Digital Menu.');
        }
        setQrError('');
      })
      .catch((err) => {
        setQrError(
          err.response?.data?.message ||
            'Scanned table QR code is invalid or inactive. Please ask staff for assistance.'
        );
      });
  }, [searchParams]);

  useEffect(() => {
    idempotencyKeyRef.current = generateIdempotencyKey();
  }, [cartItems]);

  const filteredMenu = useMemo(() => {
    return menuItems.filter((item) => {
      if (selectedCategory !== 'ALL' && item.categoryId !== selectedCategory) return false;
      if (popularOnly && !item.isPopular) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = item.name.toLowerCase().includes(q);
        const matchKh = (item.nameKh || '').toLowerCase().includes(q);
        const matchDesc = (item.description || '').toLowerCase().includes(q);
        const matchCat = (item.category?.name || '').toLowerCase().includes(q);
        if (!matchName && !matchKh && !matchDesc && !matchCat) return false;
      }
      return true;
    });
  }, [menuItems, selectedCategory, popularOnly, searchQuery]);

  const openFoodDetail = (item) => {
    setActiveFood(item);
    setSelectedVariant(item.variants && item.variants.length > 0 ? item.variants[0] : null);
    setSelectedExtras([]);
    setItemQuantity(1);
    setItemNotes('');
  };

  const getSimpleCartItem = (item) => {
    if (item.variants?.length > 1 || item.extras?.length > 0) return null;
    const defaultVarId = item.variants?.[0]?.id || 'none';
    const key = `${item.id}__${defaultVarId}____`;
    return cartItems.find((ci) => ci.cartKey === key) || null;
  };

  const handleQuickAdd = (e, item) => {
    e.stopPropagation();
    if (!item.isAvailable) return;
    if ((item.variants && item.variants.length > 1) || (item.extras && item.extras.length > 0)) {
      openFoodDetail(item);
      return;
    }
    addToCart(item, {
      variant: item.variants?.[0] || null,
      extras: [],
      quantity: 1,
      specialInstructions: '',
    });
    toast.success(`Added ${item.name} to cart`);
  };

  const toggleExtra = (extra) => {
    setSelectedExtras((prev) =>
      prev.some((e) => e.id === extra.id)
        ? prev.filter((e) => e.id !== extra.id)
        : [...prev, extra]
    );
  };

  const handleAddFromModal = () => {
    if (!activeFood || !activeFood.isAvailable) return;
    addToCart(activeFood, {
      variant: selectedVariant,
      extras: selectedExtras,
      quantity: itemQuantity,
      specialInstructions: itemNotes,
    });
    toast.success(`Added ${itemQuantity}x ${activeFood.name} to cart`);
    setActiveFood(null);
  };

  const currencySymbol = restaurant?.settings?.currencySymbol || '$';
  const taxRate = restaurant?.settings ? Number(restaurant.settings.taxPercentage) / 100 : 0;
  const serviceRate =
    orderType === 'DINE_IN' && restaurant?.settings
      ? Number(restaurant.settings.serviceChargePercentage) / 100
      : 0;

  const taxAmount = Number((subtotal * taxRate).toFixed(2));
  const serviceChargeAmount = Number((subtotal * serviceRate).toFixed(2));
  const totalAmount = Number((subtotal + taxAmount + serviceChargeAmount).toFixed(2));

  const modalUnitPrice = useMemo(() => {
    if (!activeFood) return 0;
    const base = Number(activeFood.price);
    const vAdj = selectedVariant ? Number(selectedVariant.priceAdjustment) : 0;
    const extSum = selectedExtras.reduce((s, e) => s + Number(e.price), 0);
    return Number((base + vAdj + extSum).toFixed(2));
  }, [activeFood, selectedVariant, selectedExtras]);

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
        'Please scan the QR code on your dining table to place a Dine-In order, or switch to Takeaway / Delivery.'
      );
      return;
    }

    if (orderType === 'DELIVERY' && !deliveryAddress.trim()) {
      setCheckoutError('Please enter a delivery address.');
      return;
    }

    setSubmittingOrder(true);
    try {
      const payload = {
        tableToken: orderType === 'DINE_IN' ? tableToken || null : null,
        qrCode: qrCode || null,
        idempotencyKey: idempotencyKeyRef.current,
        orderType,
        customerName: customerName.trim() || 'Guest Customer',
        customerPhone: customerPhone.trim() || null,
        deliveryAddress: orderType === 'DELIVERY' ? deliveryAddress.trim() : null,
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
        headers: { 'X-Idempotency-Key': idempotencyKeyRef.current },
      });
      const createdOrder = res.data.data;

      saveOrderReference(createdOrder.trackingToken);
      clearCart();
      setCartOpen(false);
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

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 space-y-6">
        <div className="h-52 w-full animate-pulse rounded-3xl bg-[#F8F5EE] dark:bg-[#18211D]" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="h-64 animate-pulse rounded-3xl bg-[#F8F5EE] dark:bg-[#18211D]"
            />
          ))}
        </div>
      </div>
    );
  }

  if (restaurant?.settings && !restaurant.settings.menuVisible) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <AlertCircle className="mx-auto h-12 w-12 text-[#C9A45C]" />
        <h2 className="mt-4 text-2xl font-extrabold text-[#164B3B] dark:text-[#F8F5EE]">
          Digital Menu Temporarily Offline
        </h2>
        <p className="mt-2 text-sm font-semibold text-slate-600 dark:text-slate-300">
          Our kitchen is currently updating today’s menu. Please ask our staff for assistance.
        </p>
      </div>
    );
  }

  const activeBanner = banners[bannerIndex];
  const allowDelivery = restaurant?.settings?.allowDelivery !== false;

  return (
    <div className="mx-auto max-w-6xl px-3.5 sm:px-6 pt-4 pb-8">
      {/* Modern Khmer Cultural Hero Banner Slider */}
      <section className="relative overflow-hidden rounded-3xl bg-[#164B3B] shadow-lg border-2 border-[#C9A45C]/45">
        <div className="relative h-48 sm:h-64 w-full">
          <img
            src={activeBanner.imageUrl}
            alt={activeBanner.title}
            className="h-full w-full object-cover opacity-40 transition-all duration-500"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0F352A]/95 via-[#164B3B]/75 to-transparent" />

          <div className="absolute inset-0 flex flex-col justify-end p-5 sm:p-8 text-[#F8F5EE]">
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-[#C9A45C] px-3 py-1 text-[11px] font-extrabold tracking-wide text-[#164B3B] shadow-sm">
              <Sparkles className="h-3 w-3" />
              {activeBanner.badge}
            </span>
            {activeBanner.khmerTitle && (
              <p className="mt-2 font-khmer-moul text-sm sm:text-lg text-[#DFC180]">
                {activeBanner.khmerTitle}
              </p>
            )}
            <h1 className="mt-0.5 text-2xl sm:text-4xl font-extrabold tracking-tight text-white">
              {activeBanner.title}
            </h1>
            <p className="mt-1 max-w-xl line-clamp-2 text-xs sm:text-sm font-semibold text-[#F8F5EE]/85">
              {activeBanner.subtitle}
            </p>
          </div>

          <div className="absolute right-4 bottom-4 flex items-center gap-2">
            <button
              type="button"
              aria-label="Previous slide"
              onClick={() => setBannerIndex((prev) => (prev - 1 + banners.length) % banners.length)}
              className="rounded-full bg-[#164B3B]/80 border border-[#C9A45C]/40 p-1.5 text-[#DFC180] backdrop-blur-xs hover:bg-[#164B3B]"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-1.5">
              {banners.map((b, idx) => (
                <button
                  key={b.id}
                  type="button"
                  aria-label={`Slide ${idx + 1}`}
                  onClick={() => setBannerIndex(idx)}
                  className={`h-1.5 rounded-full transition-all ${
                    idx === bannerIndex ? 'w-6 bg-[#DFC180]' : 'w-1.5 bg-white/45'
                  }`}
                />
              ))}
            </div>
            <button
              type="button"
              aria-label="Next slide"
              onClick={() => setBannerIndex((prev) => (prev + 1) % banners.length)}
              className="rounded-full bg-[#164B3B]/80 border border-[#C9A45C]/40 p-1.5 text-[#DFC180] backdrop-blur-xs hover:bg-[#164B3B]"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>

      {/* Verified Table Status Banner */}
      {qrBannerMessage && (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border-2 border-[#C9A45C]/50 bg-white dark:bg-[#18211D] px-4 py-3 text-xs sm:text-sm shadow-xs">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-[#C9A45C] shrink-0" />
            <span className="font-bold">{qrBannerMessage}</span>
          </div>
          {tableNumber && (
            <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-[#164B3B] px-3 py-1 text-[11px] font-extrabold text-[#DFC180] shrink-0">
              <Lock className="h-3 w-3" /> Verified Table {tableNumber}
            </span>
          )}
        </div>
      )}

      {qrError && (
        <div className="mt-4 flex items-center gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs sm:text-sm text-rose-900">
          <AlertCircle className="h-5 w-5 text-rose-600 shrink-0" />
          <span className="font-bold">{qrError}</span>
        </div>
      )}

      {/* Sticky Search & Category Filter Bar */}
      <div className="sticky top-[64px] z-20 -mx-3.5 mt-4 bg-[#FAF9F5]/95 dark:bg-[#111714]/95 px-3.5 py-3 backdrop-blur-md sm:mx-0 sm:px-0">
        <div className="flex items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Khmer soups, curries, rice, noodles..."
              className="w-full rounded-2xl border-2 border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] py-2.5 pl-10 pr-9 text-sm font-bold focus:border-[#C9A45C] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-0.5 text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setPopularOnly(!popularOnly)}
            className={`shrink-0 inline-flex items-center gap-1.5 rounded-2xl border-2 px-3.5 py-2.5 text-xs font-extrabold transition ${
              popularOnly
                ? 'border-[#C9A45C] bg-[#C9A45C] text-[#164B3B] shadow-xs'
                : 'border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] hover:border-[#C9A45C]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Popular</span>
          </button>
        </div>

        {/* Horizontal Category Pills */}
        <div className="mt-3 flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          <button
            type="button"
            onClick={() => setSelectedCategory('ALL')}
            className={`shrink-0 rounded-full px-4 py-2 text-xs font-extrabold transition-all active:scale-95 ${
              selectedCategory === 'ALL'
                ? 'bg-[#164B3B] text-[#F8F5EE] shadow-sm ring-1 ring-[#C9A45C]/60'
                : 'bg-white dark:bg-[#18211D] border border-slate-200 dark:border-[#27352E] hover:border-[#C9A45C]'
            }`}
          >
            All ({menuItems.length})
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`shrink-0 rounded-full px-4 py-2 text-xs font-extrabold transition-all active:scale-95 ${
                selectedCategory === cat.id
                  ? 'bg-[#164B3B] text-[#F8F5EE] shadow-sm ring-1 ring-[#C9A45C]/60'
                  : 'bg-white dark:bg-[#18211D] border border-slate-200 dark:border-[#27352E] hover:border-[#C9A45C]'
              }`}
            >
              {cat.nameKh ? `${cat.nameKh} · ` : ''}
              {cat.name}
            </button>
          ))}
        </div>
      </div>

      {/* Product Cards Grid */}
      {filteredMenu.length === 0 ? (
        <div className="my-10 rounded-3xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] p-12 text-center shadow-2xs animate-content-fade">
          <p className="text-base font-extrabold text-[#164B3B] dark:text-[#F8F5EE]">
            No dishes found
          </p>
          <p className="mt-1 text-xs font-semibold text-slate-500">
            Try clearing your search or choosing another category.
          </p>
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 animate-content-fade">
          {filteredMenu.map((item) => {
            const inCartSimple = getSimpleCartItem(item);
            return (
              <div
                key={item.id}
                onClick={() => openFoodDetail(item)}
                className="group flex flex-row sm:flex-col cursor-pointer overflow-hidden rounded-3xl border border-slate-200/90 dark:border-[#27352E] bg-white dark:bg-[#18211D] p-3 sm:p-0 shadow-[0_3px_14px_rgba(22,75,59,0.05)] transition hover:border-[#C9A45C] hover:shadow-md active:scale-[0.99]"
              >
                <div className="relative h-28 w-28 shrink-0 overflow-hidden rounded-2xl sm:h-48 sm:w-full sm:rounded-none bg-slate-100">
                  <img
                    src={resolveImageUrl(item.imageUrl || PLACEHOLDER_ASSETS.foodFallback)}
                    alt={item.name}
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                  <div className="absolute left-2 top-2 sm:left-3 sm:top-3 flex flex-wrap gap-1.5">
                    {item.isPopular && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#C9A45C] px-2.5 py-0.5 text-[10px] font-extrabold text-[#164B3B] shadow-xs">
                        <Sparkles className="h-2.5 w-2.5" /> Popular
                      </span>
                    )}
                    <span className="hidden sm:inline-block rounded-full bg-[#164B3B]/90 px-2.5 py-0.5 text-[10px] font-bold text-[#F8F5EE] backdrop-blur-xs">
                      {item.category?.name}
                    </span>
                  </div>
                  {!item.isAvailable && (
                    <div className="absolute inset-0 flex items-center justify-center bg-[#202824]/70">
                      <span className="rounded-full bg-rose-600 px-3 py-1 text-[11px] font-extrabold text-white">
                        Sold Out
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex flex-1 flex-col justify-between pl-3.5 sm:p-5">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        {item.nameKh && (
                          <p className="font-khmer-body text-xs font-bold text-[#A6833E] dark:text-[#DFC180]">
                            {item.nameKh}
                          </p>
                        )}
                        <h3 className="text-sm sm:text-base font-extrabold text-[#202824] dark:text-[#F8F5EE] group-hover:text-[#164B3B] dark:group-hover:text-[#DFC180] leading-snug">
                          {item.name}
                        </h3>
                      </div>
                      <span
                        className={`hidden sm:inline-block shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                          item.isAvailable
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {item.isAvailable ? 'Available' : 'Sold Out'}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs font-medium leading-relaxed text-slate-600 dark:text-slate-300">
                      {item.description}
                    </p>
                  </div>

                  <div className="mt-3 flex items-center justify-between pt-2 sm:border-t sm:border-slate-100 dark:sm:border-[#27352E] sm:pt-3.5">
                    <div>
                      <span className="text-base sm:text-lg font-extrabold text-[#164B3B] dark:text-[#DFC180]">
                        {currencySymbol}
                        {Number(item.price).toFixed(2)}
                      </span>
                      <span className="ml-2 inline-flex items-center gap-0.5 text-[11px] font-bold text-slate-400">
                        <Clock className="h-3 w-3" /> {item.prepTimeMinutes}m
                      </span>
                    </div>

                    {inCartSimple ? (
                      <div
                        className="flex items-center gap-1.5 rounded-xl bg-[#164B3B] px-1.5 py-1 text-[#F8F5EE]"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => updateQuantity(inCartSimple.cartKey, -1)}
                          className="rounded-lg p-1 hover:bg-white/15"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="w-5 text-center text-xs font-extrabold">
                          {inCartSimple.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(inCartSimple.cartKey, 1)}
                          className="rounded-lg p-1 hover:bg-white/15"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={!item.isAvailable}
                        onClick={(e) => handleQuickAdd(e, item)}
                        className={`inline-flex items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
                          item.isAvailable
                            ? 'bg-[#164B3B] text-[#F8F5EE] shadow-xs hover:bg-[#C9A45C] hover:text-[#164B3B] active:scale-95'
                            : 'cursor-not-allowed bg-slate-100 text-slate-400'
                        }`}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>{item.isAvailable ? 'Add' : 'Sold Out'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Product Detail & Customization Modal */}
      {activeFood && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#202824]/65 p-0 sm:p-4 backdrop-blur-xs animate-backdrop-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveFood(null);
          }}
        >
          <div className="relative max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#18211D] shadow-2xl border-t-4 border-[#C9A45C] animate-sheet-up">
            <div className="relative h-56 w-full bg-slate-100">
              <img
                src={resolveImageUrl(activeFood.imageUrl || PLACEHOLDER_ASSETS.foodFallback)}
                alt={activeFood.name}
                className="h-full w-full object-cover"
              />
              <button
                type="button"
                onClick={() => setActiveFood(null)}
                className="absolute right-3.5 top-3.5 rounded-full bg-white/95 p-2 text-[#164B3B] shadow-md hover:bg-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-5">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#A6833E] dark:text-[#DFC180]">
                      {activeFood.category?.name}
                    </span>
                    {activeFood.nameKh && (
                      <p className="font-khmer-body text-sm font-bold text-[#164B3B] dark:text-[#DFC180]">
                        {activeFood.nameKh}
                      </p>
                    )}
                    <h2 className="mt-0.5 text-xl sm:text-2xl font-extrabold text-[#202824] dark:text-[#F8F5EE]">
                      {activeFood.name}
                    </h2>
                  </div>
                  <span className="text-xl font-extrabold text-[#164B3B] dark:text-[#DFC180] shrink-0">
                    {currencySymbol}
                    {Number(activeFood.price).toFixed(2)}
                  </span>
                </div>
                <p className="mt-2 text-xs sm:text-sm font-medium leading-relaxed text-slate-600 dark:text-slate-300">
                  {activeFood.description}
                </p>
                <div className="mt-2 flex flex-wrap gap-2 text-[11px] font-bold text-slate-500">
                  <span>Prep: ~{activeFood.prepTimeMinutes} mins</span>
                  {activeFood.calories && <span>· {activeFood.calories} kcal</span>}
                  {activeFood.allergens && <span>· Allergens: {activeFood.allergens}</span>}
                </div>
              </div>

              {activeFood.variants && activeFood.variants.length > 0 && (
                <div>
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-[#164B3B] dark:text-[#DFC180]">
                    Choose Option
                  </label>
                  <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {activeFood.variants.map((v) => {
                      const isSelected = selectedVariant?.id === v.id;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => setSelectedVariant(v)}
                          className={`flex items-center justify-between rounded-2xl border-2 p-3 text-left text-xs font-bold transition ${
                            isSelected
                              ? 'border-[#164B3B] bg-[#F8F5EE] dark:bg-[#164B3B]/30'
                              : 'border-slate-200 dark:border-[#27352E] hover:bg-slate-50 dark:hover:bg-white/5'
                          }`}
                        >
                          <span>{v.name}</span>
                          <span className="font-extrabold text-[#A6833E] dark:text-[#DFC180]">
                            {Number(v.priceAdjustment) > 0
                              ? `+${currencySymbol}${Number(v.priceAdjustment).toFixed(2)}`
                              : 'Included'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {activeFood.extras && activeFood.extras.length > 0 && (
                <div>
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-[#164B3B] dark:text-[#DFC180]">
                    Add-ons & Extras
                  </label>
                  <div className="mt-2 space-y-2">
                    {activeFood.extras.map((extra) => {
                      const checked = selectedExtras.some((e) => e.id === extra.id);
                      return (
                        <button
                          key={extra.id}
                          type="button"
                          onClick={() => toggleExtra(extra)}
                          className={`flex w-full items-center justify-between rounded-2xl border-2 p-3 text-xs font-bold transition ${
                            checked
                              ? 'border-[#164B3B] bg-[#F8F5EE] dark:bg-[#164B3B]/30'
                              : 'border-slate-200 dark:border-[#27352E] hover:bg-slate-50 dark:hover:bg-white/5'
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <div
                              className={`flex h-4 w-4 items-center justify-center rounded border ${
                                checked
                                  ? 'border-[#164B3B] bg-[#164B3B] text-[#F8F5EE]'
                                  : 'border-slate-300 bg-white'
                              }`}
                            >
                              {checked && <Check className="h-3 w-3" />}
                            </div>
                            <span>{extra.name}</span>
                          </div>
                          <span className="font-extrabold text-[#A6833E] dark:text-[#DFC180]">
                            +{currencySymbol}
                            {Number(extra.price).toFixed(2)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-extrabold uppercase tracking-wider text-[#164B3B] dark:text-[#DFC180]">
                  Special Instructions (Optional)
                </label>
                <input
                  type="text"
                  value={itemNotes}
                  onChange={(e) => setItemNotes(e.target.value)}
                  placeholder="E.g., Less spicy, no peanuts, extra lime..."
                  className="mt-1.5 w-full rounded-2xl border-2 border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-3.5 py-2.5 text-sm font-semibold focus:border-[#C9A45C] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-slate-100 dark:border-[#27352E] pt-4">
                <div className="flex items-center gap-2 rounded-2xl border-2 border-slate-200 dark:border-[#27352E] p-1">
                  <button
                    type="button"
                    onClick={() => setItemQuantity((q) => Math.max(1, q - 1))}
                    className="rounded-xl p-2.5 hover:bg-slate-100 dark:hover:bg-white/10"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="w-6 text-center text-sm font-extrabold">{itemQuantity}</span>
                  <button
                    type="button"
                    onClick={() => setItemQuantity((q) => q + 1)}
                    className="rounded-xl p-2.5 hover:bg-slate-100 dark:hover:bg-white/10"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>

                <button
                  type="button"
                  disabled={!activeFood.isAvailable}
                  onClick={handleAddFromModal}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-[#164B3B] px-5 py-3.5 text-sm font-extrabold text-[#F8F5EE] shadow-md hover:bg-[#0F352A] active:scale-[0.99] disabled:bg-slate-300"
                >
                  <ShoppingBag className="h-4 w-4 text-[#C9A45C]" />
                  <span>
                    Add · {currencySymbol}
                    {(modalUnitPrice * itemQuantity).toFixed(2)}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Shopping Cart & Order Review Popup */}
      {cartOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#202824]/65 p-0 sm:p-4 backdrop-blur-xs animate-backdrop-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCartOpen(false);
          }}
        >
          <div className="flex max-h-[85vh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#18211D] shadow-2xl border-t-4 border-[#C9A45C] animate-sheet-up">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#27352E] px-5 py-4">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-5 w-5 text-[#C9A45C]" />
                <h2 className="text-lg font-extrabold text-[#164B3B] dark:text-[#F8F5EE]">
                  Your Order Cart
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {cartItems.length === 0 ? (
                <div className="py-16 text-center">
                  <ShoppingBag className="mx-auto h-12 w-12 text-slate-300" />
                  <p className="mt-3 text-sm font-extrabold">Your cart is empty</p>
                  <p className="mt-1 text-xs font-semibold text-slate-500">
                    Tap any dish on the ស្រែខ្មែរ · SRE KHMER menu to begin.
                  </p>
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
                                Note: "{item.specialInstructions}"
                              </p>
                            )}
                          </div>
                          <span className="text-sm font-extrabold text-[#164B3B] dark:text-[#DFC180]">
                            {currencySymbol}
                            {(item.unitTotal * item.quantity).toFixed(2)}
                          </span>
                        </div>

                        <div className="flex items-center justify-between pt-1">
                          <div className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] px-1.5 py-0.5">
                            <button
                              type="button"
                              onClick={() => updateQuantity(item.cartKey, -1)}
                              className="p-1.5"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="w-5 text-center text-xs font-extrabold">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateQuantity(item.cartKey, 1)}
                              className="p-1.5"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() => removeFromCart(item.cartKey)}
                            className="inline-flex items-center gap-1 text-xs font-bold text-rose-600 hover:text-rose-700"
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
                      <div>
                        {tableToken && tableNumber ? (
                          <div className="flex items-center justify-between rounded-2xl border-2 border-[#C9A45C]/50 bg-[#F8F5EE] dark:bg-[#111714] px-3.5 py-3">
                            <div className="flex items-center gap-2.5">
                              <QrCode className="h-5 w-5 text-[#164B3B] dark:text-[#C9A45C] shrink-0" />
                              <div>
                                <p className="text-xs font-extrabold">
                                  Table {tableNumber} {tableName ? `— ${tableName}` : ''}
                                </p>
                                <p className="text-[11px] font-semibold text-[#A6833E]">
                                  Verified via table QR code
                                </p>
                              </div>
                            </div>
                            <Lock className="h-4 w-4 text-[#164B3B] dark:text-[#C9A45C] shrink-0" />
                          </div>
                        ) : (
                          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 space-y-1">
                            <p className="font-extrabold flex items-center gap-1.5">
                              <QrCode className="h-4 w-4 text-amber-700" />
                              Table QR Code Not Scanned
                            </p>
                            <p className="text-[11px] font-semibold">
                              Please scan the QR code printed on your table, or choose{' '}
                              <strong>Takeaway</strong> or <strong>Delivery</strong>.
                            </p>
                          </div>
                        )}
                      </div>
                    )}

                    {orderType === 'DELIVERY' && (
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
                      <div>
                        <label className="block text-xs font-bold">Phone</label>
                        <input
                          type="tel"
                          value={customerPhone}
                          onChange={(e) => setCustomerPhone(e.target.value)}
                          placeholder="+855 12 ..."
                          className="mt-1 w-full rounded-xl border-2 border-slate-200 dark:border-[#27352E] dark:bg-[#111714] px-3.5 py-2.5 text-sm font-semibold focus:border-[#C9A45C] focus:outline-none"
                        />
                      </div>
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
              <div className="border-t border-slate-200 dark:border-[#27352E] bg-[#F8F5EE] dark:bg-[#111714] p-5 space-y-3">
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
                    <span>Total (USD)</span>
                    <span>
                      {currencySymbol}
                      {totalAmount.toFixed(2)}
                    </span>
                  </div>
                </div>

                <button
                  type="submit"
                  form="checkout-form"
                  disabled={submittingOrder || (orderType === 'DINE_IN' && !tableToken && !qrCode)}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#164B3B] py-3.5 text-sm font-extrabold text-[#F8F5EE] shadow-md hover:bg-[#0F352A] active:scale-[0.99] disabled:bg-slate-300 disabled:text-slate-500"
                >
                  <span>{submittingOrder ? 'Sending to Kitchen...' : 'Submit Order to Kitchen'}</span>
                  <ArrowRight className="h-4 w-4 text-[#C9A45C]" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
