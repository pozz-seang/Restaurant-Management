import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Search,
  Sparkles,
  Clock,
  Plus,
  Minus,
  ShoppingBag,
  X,
  Check,
  QrCode,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
} from 'lucide-react';
import api, { resolveImageUrl } from '../../services/api';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import { PLACEHOLDER_ASSETS, RESTAURANT_BRAND } from '../../config/assets';
import {
  RESTAURANT_CONFIG,
  normalizeKhmerDigits,
  formatUsdKhr,
} from '../../config/restaurantConfig';
import ConfirmDialog from '../../components/ConfirmDialog';

export default function DigitalMenuPage() {
  const [searchParams] = useSearchParams();
  const toast = useToast();

  const {
    cartItems,
    tableNumber,
    setVerifiedTable,
    setQrCode,
    addToCart,
    updateQuantity,
    removeFromCart,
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
  const [qtyInput, setQtyInput] = useState('1');
  const [qtyCapHint, setQtyCapHint] = useState(false);
  const [itemNotes, setItemNotes] = useState('');

  // [UI-12] Inline menu card remove confirmation state
  const [removeTarget, setRemoveTarget] = useState(null);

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
    setQtyInput('1');
    setQtyCapHint(false);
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

  const commitModalQty = (rawVal = qtyInput) => {
    const cleaned = normalizeKhmerDigits(rawVal).replace(/\D/g, '');
    if (!cleaned) {
      setItemQuantity(1);
      setQtyInput('1');
      setQtyCapHint(false);
      return 1;
    }
    const parsedNum = Number(cleaned);
    if (!Number.isFinite(parsedNum) || parsedNum < 1) {
      setItemQuantity(1);
      setQtyInput('1');
      setQtyCapHint(false);
      return 1;
    }
    if (parsedNum > RESTAURANT_CONFIG.MAX_QTY_PER_ITEM) {
      const capped = RESTAURANT_CONFIG.MAX_QTY_PER_ITEM;
      setItemQuantity(capped);
      setQtyInput(String(capped));
      setQtyCapHint(true);
      return capped;
    }
    setItemQuantity(parsedNum);
    setQtyInput(String(parsedNum));
    setQtyCapHint(false);
    return parsedNum;
  };

  const handleQtyInputChange = (rawVal) => {
    const cleaned = normalizeKhmerDigits(rawVal).replace(/\D/g, '');
    setQtyInput(cleaned);
    if (cleaned === '') {
      setQtyCapHint(false);
      return;
    }
    const parsedNum = Number(cleaned);
    if (parsedNum > RESTAURANT_CONFIG.MAX_QTY_PER_ITEM) {
      setItemQuantity(RESTAURANT_CONFIG.MAX_QTY_PER_ITEM);
      setQtyCapHint(true);
    } else if (parsedNum >= 1) {
      setItemQuantity(parsedNum);
      setQtyCapHint(false);
    }
  };

  const handleAddFromModal = () => {
    if (!activeFood || !activeFood.isAvailable) return;
    const finalQty = commitModalQty(qtyInput);
    addToCart(activeFood, {
      variant: selectedVariant,
      extras: selectedExtras,
      quantity: finalQty,
      specialInstructions: itemNotes,
    });
    toast.success(`Added ${finalQty}x ${activeFood.name} to cart`);
    setActiveFood(null);
  };

  const currencySymbol = restaurant?.settings?.currencySymbol || '$';
  const khrPerUsd = restaurant?.settings?.khrPerUsd || RESTAURANT_CONFIG.KHR_PER_USD;

  const modalUnitPrice = useMemo(() => {
    if (!activeFood) return 0;
    const base = Number(activeFood.price);
    const vAdj = selectedVariant ? Number(selectedVariant.priceAdjustment) : 0;
    const extSum = selectedExtras.reduce((s, e) => s + Number(e.price), 0);
    return Number((base + vAdj + extSum).toFixed(2));
  }, [activeFood, selectedVariant, selectedExtras]);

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

  return (
    <div className="mx-auto max-w-6xl px-3.5 sm:px-6 pt-4 pb-8">
      {/* Modern Khmer Cultural Hero Banner Slider */}
      <section className="relative overflow-hidden rounded-3xl bg-[#164B3B] shadow-lg border-2 border-[#C9A45C]/45">
        <div className="relative h-56 sm:h-64 w-full">
          <img
            src={activeBanner.imageUrl}
            alt={activeBanner.title}
            onError={(e) => {
              e.currentTarget.onerror = null;
              e.currentTarget.src = PLACEHOLDER_ASSETS.foodFallback;
            }}
            className="h-full w-full object-cover opacity-40 transition-all duration-500"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0F352A]/95 via-[#164B3B]/75 to-transparent" />

          <div className="absolute inset-0 flex flex-col justify-end p-5 pb-14 sm:p-8 text-[#F8F5EE]">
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
              <ShieldCheck className="h-3 w-3" /> Verified Table {tableNumber}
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

        {/* [UI-4] Horizontal Category Pills (+2px text, wraps cleanly on desktop) */}
        <div className="mt-3 flex items-center gap-2 overflow-x-auto lg:flex-wrap pb-1.5 px-0.5 no-scrollbar">
          <button
            type="button"
            onClick={() => setSelectedCategory('ALL')}
            className={`shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-sm font-extrabold transition-all active:scale-95 ${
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
              className={`shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-sm font-extrabold transition-all active:scale-95 ${
                selectedCategory === cat.id
                  ? 'bg-[#164B3B] text-[#F8F5EE] shadow-sm ring-1 ring-[#C9A45C]/60'
                  : 'bg-white dark:bg-[#18211D] border border-slate-200 dark:border-[#27352E] hover:border-[#C9A45C]'
              }`}
            >
              {cat.nameKh ? (
                <>
                  <span lang="km">{cat.nameKh}</span> · {cat.name}
                </>
              ) : (
                cat.name
              )}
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
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = PLACEHOLDER_ASSETS.foodFallback;
                    }}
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
                      <div className="min-w-0 flex-1">
                        {/* [UI-5] Enlarged single-line Khmer card title */}
                        {item.nameKh && (
                          <p
                            lang="km"
                            className="font-khmer-body truncate text-sm font-bold text-[#A6833E] dark:text-[#DFC180]"
                          >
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
                        {formatUsdKhr(item.price, khrPerUsd)}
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
                          aria-label={`Decrease ${item.name} quantity`}
                          onClick={() => {
                            if (inCartSimple.quantity <= 1) {
                              setRemoveTarget({
                                cartKey: inCartSimple.cartKey,
                                name: item.name,
                                nameKh: item.nameKh,
                              });
                            } else {
                              updateQuantity(inCartSimple.cartKey, -1);
                            }
                          }}
                          className="rounded-lg p-1 hover:bg-white/15"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="w-5 text-center text-xs font-extrabold">
                          {inCartSimple.quantity}
                        </span>
                        <button
                          type="button"
                          disabled={inCartSimple.quantity >= RESTAURANT_CONFIG.MAX_QTY_PER_ITEM}
                          onClick={() => updateQuantity(inCartSimple.cartKey, 1)}
                          className="rounded-lg p-1 hover:bg-white/15 disabled:opacity-40 disabled:cursor-not-allowed"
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
          <div className="relative flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#18211D] shadow-2xl border-t-4 border-[#C9A45C] animate-sheet-up">
            <div className="flex-1 overflow-y-auto no-scrollbar">
              <div className="relative h-56 w-full bg-slate-100">
                <img
                  src={resolveImageUrl(activeFood.imageUrl || PLACEHOLDER_ASSETS.foodFallback)}
                  alt={activeFood.name}
                  className="h-full w-full object-cover"
                />
                <button
                  type="button"
                  aria-label="Close dish details"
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
                    {/* [UI-6] Clearly larger Khmer dish title between category and English title */}
                    {activeFood.nameKh && (
                      <p
                        lang="km"
                        className="font-khmer-body mt-0.5 text-lg sm:text-xl font-bold text-[#164B3B] dark:text-[#DFC180]"
                      >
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
            </div>
            </div>

            <div className="shrink-0 space-y-2 border-t border-slate-100 dark:border-[#27352E] bg-white dark:bg-[#18211D] px-5 py-4 sm:px-6">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-1 rounded-2xl border-2 border-slate-200 dark:border-[#27352E] p-1">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    disabled={itemQuantity <= 1}
                    onClick={() => {
                      const next = Math.max(1, itemQuantity - 1);
                      setItemQuantity(next);
                      setQtyInput(String(next));
                      setQtyCapHint(false);
                    }}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl p-2 hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <input
                    type="text"
                    inputMode="numeric"
                    aria-label="Quantity"
                    value={qtyInput}
                    onChange={(e) => handleQtyInputChange(e.target.value)}
                    onBlur={() => commitModalQty(qtyInput)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        commitModalQty(qtyInput);
                      }
                    }}
                    className="w-14 rounded-lg bg-transparent py-1 text-center text-sm font-extrabold text-[#202824] dark:text-[#F8F5EE] focus:bg-[#F8F5EE] dark:focus:bg-[#111714] focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    disabled={itemQuantity >= RESTAURANT_CONFIG.MAX_QTY_PER_ITEM}
                    onClick={() => {
                      const next = Math.min(RESTAURANT_CONFIG.MAX_QTY_PER_ITEM, itemQuantity + 1);
                      setItemQuantity(next);
                      setQtyInput(String(next));
                      setQtyCapHint(next >= RESTAURANT_CONFIG.MAX_QTY_PER_ITEM);
                    }}
                    className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl p-2 hover:bg-slate-100 dark:hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>

                <button
                  type="button"
                  disabled={!activeFood.isAvailable}
                  onClick={handleAddFromModal}
                  className="flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 rounded-2xl bg-[#164B3B] px-5 py-3.5 text-sm font-extrabold text-[#F8F5EE] shadow-md hover:bg-[#0F352A] active:scale-[0.99] disabled:bg-slate-300"
                >
                  <ShoppingBag className="h-4 w-4 text-[#C9A45C]" />
                  <span>
                    Add · {formatUsdKhr(modalUnitPrice * (qtyInput === '' ? 1 : itemQuantity), currencySymbol, khrPerUsd)}
                  </span>
                </button>
              </div>

              {qtyCapHint && (
                <p className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
                  Max {RESTAURANT_CONFIG.MAX_QTY_PER_ITEM} per item; call us for larger orders ·{' '}
                  <span lang="km">
                    អតិបរមា {RESTAURANT_CONFIG.MAX_QTY_PER_ITEM} ក្នុងមួយមុខ; សូមទូរស័ព្ទមកហាងសម្រាប់ការកុម្ម៉ង់ច្រើន
                  </span>
                </p>
              )}
            </div>
          </div>
        </div>
      )}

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
    </div>
  );
}
