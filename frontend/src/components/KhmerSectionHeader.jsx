import React from 'react';

export default function KhmerSectionHeader({
  khmerLabel,
  title,
  subtitle,
  rightSlot,
  align = 'left',
}) {
  return (
    <div
      className={`flex flex-col gap-3 ${
        align === 'center'
          ? 'items-center text-center'
          : 'sm:flex-row sm:items-end sm:justify-between'
      }`}
    >
      <div className={align === 'center' ? 'max-w-2xl' : ''}>
        <div
          className={`inline-flex items-center gap-2 ${
            align === 'center' ? 'justify-center' : ''
          }`}
        >
          <span className="inline-block h-2 w-2 rotate-45 bg-[#C9A45C]" />
          {khmerLabel && (
            <span className="font-khmer-body text-xs font-bold tracking-wide text-[#A6833E] dark:text-[#DFC180]">
              {khmerLabel}
            </span>
          )}
          <span className="inline-block h-2 w-2 rotate-45 bg-[#C9A45C]" />
        </div>
        <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#164B3B] dark:text-[#F8F5EE]">
          {title}
        </h2>
        {subtitle && (
          <p className="mt-1 text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300">
            {subtitle}
          </p>
        )}
      </div>
      {rightSlot && <div className="shrink-0">{rightSlot}</div>}
    </div>
  );
}
