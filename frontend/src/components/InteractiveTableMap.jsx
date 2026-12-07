import React, { useState } from 'react';
import { Users, Check, MapPin, Lock, Sparkles } from 'lucide-react';

const STATUS_CONFIG = {
  AVAILABLE: {
    label: 'Available',
    dot: 'bg-emerald-500',
    card: 'border-emerald-500/70 bg-emerald-50/75 text-emerald-950 hover:border-[#164B3B] hover:shadow-md dark:bg-emerald-950/35 dark:text-emerald-100 dark:border-emerald-600/60',
    chair: 'bg-emerald-500/80',
    badge: 'bg-emerald-600 text-white',
  },
  OCCUPIED: {
    label: 'Occupied',
    dot: 'bg-rose-500',
    card: 'border-rose-300 bg-rose-50/75 text-rose-900 opacity-80 cursor-not-allowed dark:bg-rose-950/30 dark:text-rose-200 dark:border-rose-800/60',
    chair: 'bg-rose-400',
    badge: 'bg-rose-600 text-white',
  },
  RESERVED: {
    label: 'Reserved',
    dot: 'bg-amber-500',
    card: 'border-amber-300 bg-amber-50/80 text-amber-950 opacity-85 cursor-not-allowed dark:bg-amber-950/30 dark:text-amber-200 dark:border-amber-700/60',
    chair: 'bg-amber-400',
    badge: 'bg-amber-500 text-white',
  },
  UNAVAILABLE: {
    label: 'Unavailable',
    dot: 'bg-slate-400',
    card: 'border-slate-300 bg-slate-100/90 text-slate-500 opacity-65 cursor-not-allowed dark:bg-slate-800/50 dark:text-slate-400 dark:border-slate-700',
    chair: 'bg-slate-400',
    badge: 'bg-slate-500 text-white',
  },
};

function SeatDots({ capacity, shape, chairClass, isSelected }) {
  const count = Math.min(Number(capacity) || 4, 8);
  const topCount = Math.ceil(count / 2);
  const bottomCount = count - topCount;
  const activeChair = isSelected ? 'bg-[#C9A45C]' : chairClass;

  if (shape === 'ROUND') {
    return (
      <div className="relative mx-auto my-2 flex h-20 w-20 items-center justify-center">
        <div
          className={`flex h-14 w-14 flex-col items-center justify-center rounded-full border-2 transition ${
            isSelected
              ? 'border-[#C9A45C] bg-[#164B3B] text-[#F8F5EE]'
              : 'border-current/25 bg-white/90 dark:bg-[#111714]/80'
          }`}
        >
          <span className="text-[10px] font-extrabold uppercase tracking-wider">Round</span>
        </div>
        {Array.from({ length: count }).map((_, i) => {
          const angle = (i / count) * 2 * Math.PI - Math.PI / 2;
          const x = Math.cos(angle) * 35;
          const y = Math.sin(angle) * 35;
          return (
            <span
              key={i}
              style={{ transform: `translate(${x}px, ${y}px)` }}
              className={`absolute h-2.5 w-2.5 rounded-full shadow-2xs ${activeChair}`}
            />
          );
        })}
      </div>
    );
  }

  const widthClass = shape === 'RECTANGLE' || shape === 'VIP_BOOTH' ? 'w-28' : 'w-16';

  return (
    <div className="mx-auto my-2 flex flex-col items-center gap-1.5">
      <div className="flex items-center justify-center gap-2">
        {Array.from({ length: topCount }).map((_, i) => (
          <span key={`t-${i}`} className={`h-2 w-4 rounded-t-full ${activeChair}`} />
        ))}
      </div>
      <div
        className={`flex h-11 ${widthClass} items-center justify-center rounded-xl border-2 transition ${
          isSelected
            ? 'border-[#C9A45C] bg-[#164B3B] text-[#F8F5EE]'
            : 'border-current/25 bg-white/90 dark:bg-[#111714]/80'
        }`}
      >
        <span className="text-[10px] font-extrabold uppercase tracking-wider">
          {shape === 'VIP_BOOTH' ? 'VIP Booth' : shape === 'SQUARE' ? 'Square' : 'Table'}
        </span>
      </div>
      <div className="flex items-center justify-center gap-2">
        {Array.from({ length: bottomCount }).map((_, i) => (
          <span key={`b-${i}`} className={`h-2 w-4 rounded-b-full ${activeChair}`} />
        ))}
      </div>
    </div>
  );
}

export default function InteractiveTableMap({
  tables = [],
  selectedTableId = '',
  onSelectTable,
  guestCount = 2,
  loading = false,
  allowSelectOccupied = false,
}) {
  const [zoneFilter, setZoneFilter] = useState('ALL');
  const zones = ['ALL', ...Array.from(new Set(tables.map((t) => t.floorZone || 'Main Hall')))];

  const groupedByZone = tables
    .filter((t) => zoneFilter === 'ALL' || t.floorZone === zoneFilter)
    .reduce((acc, t) => {
      const z = t.floorZone || 'Main Hall';
      if (!acc[z]) acc[z] = [];
      acc[z].push(t);
      return acc;
    }, {});

  const counts = tables.reduce(
    (acc, t) => {
      const st = t.bookingStatus || t.status || 'AVAILABLE';
      acc[st] = (acc[st] || 0) + 1;
      return acc;
    },
    { AVAILABLE: 0, OCCUPIED: 0, RESERVED: 0, UNAVAILABLE: 0 }
  );

  return (
    <div className="space-y-5">
      {/* Status Color Legend & Zone Tabs */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#C9A45C]/30 bg-[#F8F5EE] dark:bg-[#18211D] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
          <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
            <span className="h-3 w-3 rounded-full bg-emerald-500" />
            Available ({counts.AVAILABLE})
          </span>
          <span className="inline-flex items-center gap-1.5 text-rose-700 dark:text-rose-400">
            <span className="h-3 w-3 rounded-full bg-rose-500" />
            Occupied ({counts.OCCUPIED})
          </span>
          <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
            <span className="h-3 w-3 rounded-full bg-amber-500" />
            Reserved ({counts.RESERVED})
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
            <span className="h-3 w-3 rounded-full bg-slate-400" />
            Unavailable ({counts.UNAVAILABLE})
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {zones.map((z) => (
            <button
              key={z}
              type="button"
              onClick={() => setZoneFilter(z)}
              className={`whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                zoneFilter === z
                  ? 'bg-[#164B3B] text-[#F8F5EE] shadow-xs'
                  : 'bg-white dark:bg-[#111714] text-[#202824] dark:text-slate-200 border border-slate-200 dark:border-[#27352E]'
              }`}
            >
              {z === 'ALL' ? 'All Zones' : z}
            </button>
          ))}
        </div>
      </div>

      {/* Floor Plan */}
      {loading ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {[1, 2, 3, 4].map((n) => (
            <div
              key={n}
              className="h-44 animate-pulse rounded-2xl border border-[#C9A45C]/20 bg-[#F8F5EE] dark:bg-[#18211D]"
            />
          ))}
        </div>
      ) : tables.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#C9A45C]/40 bg-white dark:bg-[#18211D] p-10 text-center text-xs text-slate-500">
          No tables configured in this restaurant yet.
        </div>
      ) : (
        <div className="space-y-6">
          {Object.entries(groupedByZone).map(([zoneName, zoneTables]) => (
            <div
              key={zoneName}
              className="rounded-3xl border border-[#C9A45C]/25 bg-white dark:bg-[#18211D] p-4 sm:p-5 shadow-2xs"
            >
              <div className="mb-4 flex items-center justify-between border-b border-slate-100 dark:border-[#27352E] pb-2.5">
                <div className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-[#C9A45C]" />
                  <h3 className="text-sm font-extrabold uppercase tracking-wider text-[#164B3B] dark:text-[#F8F5EE]">
                    {zoneName}
                  </h3>
                </div>
                <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  {zoneTables.filter((t) => t.isBookable).length} of {zoneTables.length} available
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
                {zoneTables.map((table) => {
                  const status = table.bookingStatus || table.status || 'AVAILABLE';
                  const cfg = STATUS_CONFIG[status] || STATUS_CONFIG.UNAVAILABLE;
                  const isBookable =
                    allowSelectOccupied ? table.isActive !== false : Boolean(table.isBookable);
                  const isSelected = selectedTableId === table.id;

                  return (
                    <button
                      key={table.id}
                      type="button"
                      disabled={!isBookable}
                      onClick={() => isBookable && onSelectTable?.(table)}
                      className={`group relative flex flex-col justify-between rounded-2xl border-2 p-4 text-left transition-all ${
                        isSelected
                          ? 'border-[#C9A45C] bg-[#164B3B]/5 ring-2 ring-[#C9A45C] shadow-md scale-[1.01] dark:bg-[#164B3B]/30'
                          : cfg.card
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-base font-extrabold text-[#202824] dark:text-[#F8F5EE]">
                              {table.tableNumber}
                            </span>
                            {table.tableShape === 'VIP_BOOTH' && (
                              <Sparkles className="h-3.5 w-3.5 text-[#C9A45C]" />
                            )}
                          </div>
                          <p className="text-[11px] font-semibold opacity-80 line-clamp-2 leading-snug">
                            {table.name}
                          </p>
                        </div>

                        {isSelected ? (
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#C9A45C] text-[#164B3B] shadow-xs">
                            <Check className="h-3.5 w-3.5 stroke-[3]" />
                          </span>
                        ) : (
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${cfg.badge}`}
                          >
                            {cfg.label}
                          </span>
                        )}
                      </div>

                      {/* Cinema-Seat Table Representation */}
                      <SeatDots
                        capacity={table.capacity}
                        shape={table.tableShape || 'RECTANGLE'}
                        chairClass={cfg.chair}
                        isSelected={isSelected}
                      />

                      <div className="mt-1 flex items-start justify-between gap-2 border-t border-black/5 dark:border-white/10 pt-2 text-[11px]">
                        <span className="inline-flex shrink-0 items-center gap-1 font-bold">
                          <Users className="h-3.5 w-3.5" />
                          {table.capacity} Seats
                        </span>

                        {!isBookable ? (
                          <span className="inline-flex items-start gap-1 text-right font-semibold opacity-90 line-clamp-2 leading-tight">
                            <Lock className="mt-0.5 h-3 w-3 shrink-0" />
                            <span>
                              {table.unavailableReason ||
                                (table.capacity < guestCount
                                  ? `Max ${table.capacity}`
                                  : cfg.label)}
                            </span>
                          </span>
                        ) : (
                          <span className="font-extrabold text-[#164B3B] dark:text-[#DFC180]">
                            {isSelected ? 'Selected' : 'Tap to Select'}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
