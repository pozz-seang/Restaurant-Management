import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  UtensilsCrossed,
  Calendar,
  Clock,
  MapPin,
  Phone,
  Mail,
  Sparkles,
  ArrowRight,
  Plus,
  Users,
  ShieldCheck,
  Gift,
} from 'lucide-react';
import api, { resolveImageUrl } from '../../services/api';
import { useCart } from '../../context/CartContext';
import { useToast } from '../../context/ToastContext';
import KhmerSectionHeader from '../../components/KhmerSectionHeader';
import { PLACEHOLDER_ASSETS, RESTAURANT_BRAND } from '../../config/assets';
import { OPENING_HOURS_EN, OPENING_HOURS_KM } from '../../config/restaurantConfig';
import { generateBookingSlots } from '../../utils/validation';
import { getPhnomPenhTodayDateStr } from '../../utils/datetime';

export default function HomePage() {
  const navigate = useNavigate();
  const { addToCart, bookingSelection, updateBookingSelection } = useCart();
  const toast = useToast();

  const [restaurant, setRestaurant] = useState(null);
  const [categories, setCategories] = useState([]);
  const [featuredItems, setFeaturedItems] = useState([]);
  const [tablesSummary, setTablesSummary] = useState({ total: 0, available: 0 });
  const [loading, setLoading] = useState(true);

  const quickBook = {
    date: bookingSelection.date,
    time: bookingSelection.time,
    guests: bookingSelection.guestCount,
  };
  const quickSlots = generateBookingSlots({
    date: quickBook.date,
    durationMinutes: bookingSelection.durationMinutes,
  });

  useEffect(() => {
    async function loadHomepage() {
      setLoading(true);
      try {
        const [setRes, catRes, menuRes, tblRes] = await Promise.all([
          api.get('/settings'),
          api.get('/categories'),
          api.get('/menu?popular=true&availableOnly=true'),
          api.get('/tables?includeInactive=false'),
        ]);
        setRestaurant(setRes.data.data);
        setCategories(catRes.data.data || []);
        setFeaturedItems((menuRes.data.data || []).slice(0, 6));
        const tbls = tblRes.data.data || [];
        setTablesSummary({
          total: tbls.length,
          available: tbls.filter((t) => t.status === 'AVAILABLE').length,
        });
      } catch {
        // ignore network issues gracefully
      } finally {
        setLoading(false);
      }
    }
    loadHomepage();
  }, []);

  const handleQuickAdd = (item) => {
    addToCart(item, {
      variant: item.variants?.[0] || null,
      extras: [],
      quantity: 1,
      specialInstructions: '',
    });
    toast.success(`Added ${item.name} to cart`);
  };

  const handleStartReservation = (e) => {
    e.preventDefault();
    navigate(
      `/reserve?date=${encodeURIComponent(quickBook.date)}&time=${encodeURIComponent(
        quickBook.time
      )}&guests=${quickBook.guests}`
    );
  };

  const currencySymbol = restaurant?.settings?.currencySymbol || '$';

  return (
    <div className="space-y-14 pb-12">
      {/* Hero Section */}
      <section className="khmer-lattice-bg relative overflow-hidden border-b-4 border-[#C9A45C]">
        <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-6 sm:gap-8 px-4 py-8 sm:px-6 sm:py-12 lg:grid-cols-12 lg:py-16">
          <div className="lg:col-span-7 space-y-4 sm:space-y-5 text-[#F8F5EE]">
            {/* [UI-1] Enlarged bilingual hero tagline badge */}
            <div className="inline-flex max-w-full flex-wrap items-center gap-2 rounded-full border border-[#C9A45C]/55 bg-[#0F352A]/85 px-4 py-1.5 text-sm sm:text-[15px] font-bold text-[#DFC180] shadow-xs">
              <Sparkles className="h-4 w-4 shrink-0 text-[#C9A45C]" />
              <span>
                <span lang="km">សូមស្វាគមន៍មកកាន់ {RESTAURANT_BRAND.khmerName}</span> · Modern Khmer Hospitality
              </span>
            </div>

            {/* [UI-3] Bilingual Hero Headline & Sub-copy (TODO: Native Khmer speaker review) */}
            <div className="space-y-1.5">
              <h1 className="text-3xl sm:text-5xl font-extrabold leading-tight tracking-tight">
                Authentic Cambodian Cuisine,{' '}
                <span className="text-[#C9A45C]">Crafted with Heritage</span>
              </h1>
              <p lang="km" className="text-base sm:text-lg font-bold text-[#DFC180]/95">
                ម្ហូបខ្មែរពិតៗ ចម្អិនដោយមរតកវប្បធម៌ និងរសជាតិដើម
              </p>
            </div>

            <div className="space-y-1">
              <p className="max-w-xl text-sm sm:text-base font-medium leading-relaxed text-[#F8F5EE]/90">
                {restaurant?.description ||
                  'Savor traditional Samlor Machu, aromatic Fish Amok, and wok-seared Lok Lak prepared with fresh farm herbs and Kampot spices.'}
              </p>
              <p lang="km" className="max-w-xl text-xs sm:text-sm font-medium text-[#DFC180]/85">
                រីករាយជាមួយសម្លម្ជូរគ្រឿង អាម៉ុកត្រី និងឡុកឡាក់សាច់គោ ជាមួយបន្លែស្រស់ៗ និងម្រេចកំពត។
              </p>
            </div>

            {/* [UI-3] Bilingual Hero CTAs */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to="/menu"
                className="inline-flex min-h-[48px] items-center gap-2 rounded-2xl bg-[#C9A45C] px-5 py-2.5 text-sm font-extrabold text-[#164B3B] shadow-lg transition hover:bg-[#DFC180] active:scale-[0.98]"
              >
                <UtensilsCrossed className="h-4 w-4 shrink-0" />
                <span className="flex flex-col items-start leading-tight">
                  <span>Explore Menu</span>
                  <span lang="km" className="text-[11px] font-bold text-[#164B3B]/90">
                    ស្វែងរកមុខម្ហូប
                  </span>
                </span>
                <ArrowRight className="h-4 w-4 shrink-0" />
              </Link>
              <Link
                to="/reserve"
                className="inline-flex min-h-[48px] items-center gap-2 rounded-2xl border-2 border-[#C9A45C]/70 bg-[#0F352A]/75 px-5 py-2.5 text-sm font-extrabold text-[#F8F5EE] transition hover:bg-[#0F352A] active:scale-[0.98]"
              >
                <Calendar className="h-4 w-4 shrink-0 text-[#C9A45C]" />
                <span className="flex flex-col items-start leading-tight">
                  <span>Book Live Table</span>
                  <span lang="km" className="text-[11px] font-bold text-[#DFC180]">
                    កក់តុផ្ទាល់
                  </span>
                </span>
              </Link>
            </div>

            {/* [UI-3] Bilingual Hours & Address from Central Config */}
            <div className="flex flex-col gap-1.5 pt-1 text-xs font-semibold text-[#F8F5EE]/85 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
              <span className="inline-flex items-start gap-1.5">
                <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#C9A45C]" />
                <span>
                  {OPENING_HOURS_EN} ·{' '}
                  <span lang="km" className="text-[#DFC180]">
                    {OPENING_HOURS_KM}
                  </span>
                </span>
              </span>
              <span className="inline-flex items-start gap-1.5">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#C9A45C]" />
                <span>
                  {restaurant?.address || 'Phnom Penh, Cambodia'} ·{' '}
                  <span lang="km" className="text-[#DFC180]">
                    រាជធានីភ្នំពេញ
                  </span>
                </span>
              </span>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="relative overflow-hidden rounded-3xl border-2 border-[#C9A45C]/50 bg-[#0F352A] shadow-2xl">
              <img
                src={resolveImageUrl(
                  restaurant?.coverImageUrl || PLACEHOLDER_ASSETS.banners[0].imageUrl
                )}
                alt={restaurant?.name || RESTAURANT_BRAND.name}
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = PLACEHOLDER_ASSETS.foodFallback;
                }}
                className="h-64 sm:h-80 w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#0F352A] via-transparent to-transparent" />
              <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between rounded-2xl border border-[#C9A45C]/40 bg-[#164B3B]/90 px-4 py-3 text-xs text-[#F8F5EE] backdrop-blur-md">
                <div>
                  <p className="font-bold text-[#DFC180]">Live Dining Floor</p>
                  <p className="font-semibold">
                    {tablesSummary.available} of {tablesSummary.total} tables ready right now
                  </p>
                </div>
                <Link
                  to="/reserve"
                  className="rounded-xl bg-[#C9A45C] px-3 py-1.5 font-extrabold text-[#164B3B] hover:bg-[#DFC180]"
                >
                  Select Seat
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Special Offers Banner */}
      {restaurant?.settings?.specialOfferTitle && (
        <section className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex flex-col gap-4 rounded-3xl border-2 border-[#C9A45C]/45 bg-[#F8F5EE] dark:bg-[#18211D] p-6 sm:flex-row sm:items-center sm:justify-between shadow-xs">
            <div className="flex items-start gap-4">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#164B3B] text-[#C9A45C] shadow-sm">
                <Gift className="h-6 w-6" />
              </div>
              <div>
                <span className="inline-block rounded-full bg-[#C9A45C]/20 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#A6833E] dark:text-[#DFC180]">
                  Seasonal Khmer Offer
                </span>
                <h2 className="mt-1 text-lg sm:text-xl font-extrabold text-[#164B3B] dark:text-[#F8F5EE]">
                  {restaurant.settings.specialOfferTitle}
                </h2>
                <p className="mt-0.5 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                  {restaurant.settings.specialOfferDescription}
                </p>
              </div>
            </div>
            <Link
              to="/reserve"
              className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#164B3B] px-5 py-3 text-xs font-extrabold text-[#F8F5EE] hover:bg-[#0F352A]"
            >
              <span>Claim with Reservation</span>
              <ArrowRight className="h-3.5 w-3.5 text-[#C9A45C]" />
            </Link>
          </div>
        </section>
      )}

      {/* Popular Menu Categories */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 space-y-6">
        <KhmerSectionHeader
          khmerLabel="ប្រភេទម្ហូបប្រចាំហាង"
          title="Popular Menu Categories"
          subtitle="Explore our traditional soups, curries, grilled dishes, and tropical drinks."
          rightSlot={
            <Link
              to="/menu"
              className="inline-flex items-center gap-1 text-xs font-extrabold text-[#164B3B] dark:text-[#DFC180] hover:underline"
            >
              <span>Full Menu</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          }
        />

        {loading ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <div
                key={i}
                className="h-36 animate-pulse rounded-2xl bg-[#F8F5EE] dark:bg-[#18211D]"
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {categories.map((cat) => (
              <Link
                key={cat.id}
                to={`/menu?category=${cat.id}`}
                className="group overflow-hidden rounded-2xl border border-[#C9A45C]/25 bg-white dark:bg-[#18211D] shadow-2xs transition hover:border-[#C9A45C] hover:shadow-md"
              >
                <div className="relative h-24 w-full overflow-hidden bg-slate-100">
                  <img
                    src={resolveImageUrl(cat.imageUrl || PLACEHOLDER_ASSETS.foodFallback)}
                    alt={cat.name}
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = PLACEHOLDER_ASSETS.foodFallback;
                    }}
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                </div>
                <div className="p-3 text-center">
                  {cat.nameKh && (
                    <p className="font-khmer-body text-xs font-bold text-[#A6833E] dark:text-[#DFC180] truncate">
                      {cat.nameKh}
                    </p>
                  )}
                  <p className="text-xs font-extrabold text-[#164B3B] dark:text-[#F8F5EE] truncate">
                    {cat.name}
                  </p>
                  <p className="mt-0.5 text-[10px] font-semibold text-slate-400">
                    {cat.itemCount || 0} dishes
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Featured Food & Drinks */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6 space-y-6">
        <KhmerSectionHeader
          khmerLabel="ម្ហូបពិសេសប្រចាំថ្ងៃ"
          title="Featured Dishes & Drinks"
          subtitle="Guest favorites cooked fresh to order with organic Cambodian ingredients."
          rightSlot={
            <Link
              to="/menu"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#164B3B] px-4 py-2 text-xs font-extrabold text-[#F8F5EE] hover:bg-[#0F352A]"
            >
              <span>Order Online</span>
              <ArrowRight className="h-3.5 w-3.5 text-[#C9A45C]" />
            </Link>
          }
        />

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {featuredItems.map((item) => (
            <div
              key={item.id}
              className="group flex flex-col justify-between overflow-hidden rounded-3xl border border-slate-200 dark:border-[#27352E] bg-white dark:bg-[#18211D] shadow-2xs transition hover:border-[#C9A45C] hover:shadow-md"
            >
              <div>
                <div className="relative h-48 w-full overflow-hidden bg-slate-100">
                  <img
                    src={resolveImageUrl(item.imageUrl || PLACEHOLDER_ASSETS.foodFallback)}
                    alt={item.name}
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = PLACEHOLDER_ASSETS.foodFallback;
                    }}
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                  <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-[#C9A45C] px-2.5 py-0.5 text-[10px] font-extrabold text-[#164B3B] shadow-xs">
                    <Sparkles className="h-2.5 w-2.5" /> Signature
                  </span>
                </div>
                <div className="p-5">
                  {item.nameKh && (
                    <p className="font-khmer-body text-xs font-bold text-[#A6833E] dark:text-[#DFC180]">
                      {item.nameKh}
                    </p>
                  )}
                  <h3 className="text-base font-extrabold text-[#202824] dark:text-[#F8F5EE]">
                    {item.name}
                  </h3>
                  <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    {item.description}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-slate-100 dark:border-[#27352E] px-5 py-3.5">
                <span className="text-lg font-extrabold text-[#164B3B] dark:text-[#DFC180]">
                  {currencySymbol}
                  {Number(item.price).toFixed(2)}
                </span>
                <button
                  type="button"
                  onClick={() => handleQuickAdd(item)}
                  className="inline-flex items-center gap-1 rounded-xl bg-[#164B3B] px-3.5 py-2 text-xs font-extrabold text-[#F8F5EE] hover:bg-[#C9A45C] hover:text-[#164B3B] transition active:scale-95"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add to Cart</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Interactive Table Reservation CTA Section */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="overflow-hidden rounded-3xl border-2 border-[#C9A45C]/45 bg-[#164B3B] text-[#F8F5EE] shadow-xl">
          <div className="grid grid-cols-1 lg:grid-cols-12">
            <div className="p-6 sm:p-10 lg:col-span-6 space-y-4">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-[#C9A45C]/20 px-3 py-1 text-[11px] font-extrabold text-[#DFC180]">
                <ShieldCheck className="h-3.5 w-3.5 text-[#C9A45C]" />
                <span>Instant Approval · Cinema-Style Floor Map</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold">
                Choose Your Exact Table in Real Time
              </h2>
              <p className="text-xs sm:text-sm leading-relaxed text-[#F8F5EE]/80">
                Select your arrival date, time, and party size to view live table availability across
                our Main Hall, Garden Patio, and Private VIP Room. Confirmations are issued
                instantly with no waiting.
              </p>
            </div>

            <form
              onSubmit={handleStartReservation}
              className="bg-[#0F352A]/80 p-6 sm:p-10 lg:col-span-6 flex flex-col justify-center space-y-4"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-[#DFC180]">
                    Date
                  </label>
                  <input
                    type="date"
                    required
                    min={getPhnomPenhTodayDateStr()}
                    value={quickBook.date}
                    onChange={(e) => updateBookingSelection({ date: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-[#C9A45C]/40 bg-[#164B3B] px-3 py-2.5 text-xs font-bold text-white focus:border-[#C9A45C] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-[#DFC180]">
                    Arrival Time
                  </label>
                  <select
                    required
                    value={quickBook.time}
                    onChange={(e) => updateBookingSelection({ time: e.target.value })}
                    className="mt-1 w-full rounded-xl border border-[#C9A45C]/40 bg-[#164B3B] px-3 py-2.5 text-xs font-bold text-white focus:border-[#C9A45C] focus:outline-none"
                  >
                    {quickSlots.map((slot) => (
                      <option key={slot.value} value={slot.value} disabled={slot.disabled}>
                        {slot.label}
                        {slot.disabled ? ' (Past)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-[#DFC180]">
                    Guests
                  </label>
                  <div className="relative mt-1">
                    <Users className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#C9A45C]" />
                    <input
                      type="number"
                      min={1}
                      max={20}
                      required
                      value={quickBook.guests}
                      onChange={(e) =>
                        updateBookingSelection({ guestCount: Number(e.target.value) || 2 })
                      }
                      className="w-full rounded-xl border border-[#C9A45C]/40 bg-[#164B3B] py-2.5 pl-8 pr-3 text-xs font-bold text-white focus:border-[#C9A45C] focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#C9A45C] py-3.5 text-sm font-extrabold text-[#164B3B] shadow-md transition hover:bg-[#DFC180]"
              >
                <Calendar className="h-4 w-4" />
                <span>View Available Tables & Reserve</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* Restaurant Info & Opening Hours Footer */}
      <footer className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid grid-cols-1 gap-6 rounded-3xl border border-[#C9A45C]/30 bg-white dark:bg-[#18211D] p-6 sm:grid-cols-3 shadow-2xs">
          <div className="space-y-1.5">
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#A6833E] dark:text-[#DFC180]">
              Location
            </p>
            <p className="flex items-start gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
              <MapPin className="h-4 w-4 shrink-0 text-[#164B3B] dark:text-[#C9A45C]" />
              <span>
                {restaurant?.address ||
                  'Street 240, Sangkat Chaktomuk, Daun Penh, Phnom Penh, Cambodia'}
              </span>
            </p>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#A6833E] dark:text-[#DFC180]">
              Opening Hours
            </p>
            <p className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
              <Clock className="h-4 w-4 shrink-0 text-[#164B3B] dark:text-[#C9A45C]" />
              <span>{restaurant?.settings?.openingHours || 'Daily: 07:00 AM - 10:00 PM'}</span>
            </p>
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#A6833E] dark:text-[#DFC180]">
              Contact Us
            </p>
            <div className="space-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
              <p className="flex items-center gap-2">
                <Phone className="h-3.5 w-3.5 text-[#164B3B] dark:text-[#C9A45C]" />
                <span>{restaurant?.phone || '+855 23 888 999'}</span>
              </p>
              <p className="flex items-center gap-2">
                <Mail className="h-3.5 w-3.5 text-[#164B3B] dark:text-[#C9A45C]" />
                <span>{restaurant?.email || 'hello@srekhmer.com'}</span>
              </p>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
