import React from 'react';
import { Printer, X, CheckCircle2 } from 'lucide-react';
import { PLACEHOLDER_ASSETS, RESTAURANT_BRAND } from '../config/assets';
import { formatPhnomPenhDateTime } from '../utils/datetime';
import { RESTAURANT_CONFIG, formatUsdKhr, formatExchangeRateNote } from '../config/restaurantConfig';

export default function ReceiptModal({ order, restaurant, onClose }) {
  if (!order) return null;

  const symbol = restaurant?.settings?.currencySymbol || '$';
  const khrPerUsd =
    order.exchangeRateKhr || restaurant?.settings?.khrPerUsd || RESTAURANT_CONFIG.KHR_PER_USD;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div
      className="fixed inset-0 z-50 !mt-0 flex items-center justify-center bg-[#0d1630]/70 p-4 backdrop-blur-sm animate-backdrop-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="relative w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-[#C9A45C]/45 animate-modal-in">
        <div className="no-print mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2 text-sm font-bold text-[#164B3B]">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            Official Order Receipt
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#164B3B] px-3 py-1.5 text-xs font-bold text-[#F8F5EE] hover:bg-[#0F352A]"
            >
              <Printer className="h-3.5 w-3.5 text-[#C9A45C]" />
              Print Receipt
            </button>
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable Thermal Receipt Content */}
        <div className="font-mono text-xs text-slate-800">
          <div className="text-center">
            <img
              src={PLACEHOLDER_ASSETS.logo}
              alt={RESTAURANT_BRAND.name}
              className="mx-auto mb-2 h-14 w-14 rounded-full border-2 border-[#C9A45C] object-cover"
            />
            <p className="font-khmer-moul text-sm text-[#164B3B]">{RESTAURANT_BRAND.khmerName}</p>
            <h2 className="font-brand-serif text-base font-bold uppercase tracking-wider text-[#164B3B]">
              {restaurant?.name || RESTAURANT_BRAND.name}
            </h2>
            {restaurant?.address && <p className="mt-0.5 text-[11px] text-slate-500">{restaurant.address}</p>}
            {restaurant?.phone && <p className="text-[11px] text-slate-500">Tel: {restaurant.phone}</p>}
          </div>

          <div className="my-3 border-y border-dashed border-slate-300 py-2 space-y-1">
            <div className="flex justify-between">
              <span>Order No:</span>
              <span className="font-bold">{order.orderNumber}</span>
            </div>
            <div className="flex justify-between">
              <span>Tracking Ref:</span>
              <span className="font-semibold">{order.trackingToken}</span>
            </div>
            <div className="flex justify-between">
              <span>Date (UTC+7):</span>
              <span>{formatPhnomPenhDateTime(order.createdAt)}</span>
            </div>
            <div className="flex justify-between">
              <span>Service Type:</span>
              <span className="font-bold">
                {order.orderType === 'DINE_IN'
                  ? `Dine-In (${order.table?.tableNumber || 'Table'})`
                  : order.orderType === 'DELIVERY'
                  ? 'Delivery'
                  : 'Takeaway'}
              </span>
            </div>
            {order.orderType === 'DELIVERY' && order.deliveryAddress && (
              <div className="flex justify-between gap-2 text-[11px]">
                <span>Address:</span>
                <span className="text-right font-semibold">{order.deliveryAddress}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span>Customer:</span>
              <span>{order.customerName || 'Guest'}</span>
            </div>
          </div>

          <div className="space-y-2 border-b border-dashed border-slate-300 pb-3">
            <div className="flex justify-between font-bold text-[#152246]">
              <span>ITEM</span>
              <span>TOTAL</span>
            </div>
            {(order.items || []).map((item) => (
              <div key={item.id} className="space-y-0.5">
                <div className="flex justify-between">
                  <span className="font-semibold">
                    {item.quantity}x {item.itemName}
                  </span>
                  <span className="font-bold">
                    {symbol}
                    {Number(item.totalPrice).toFixed(2)}
                  </span>
                </div>
                {item.variantName && (
                  <div className="pl-3 text-[11px] text-slate-500">Option: {item.variantName}</div>
                )}
                {item.extras && item.extras.length > 0 && (
                  <div className="pl-3 text-[11px] text-slate-500">
                    Extras: {item.extras.map((e) => e.extraName).join(', ')}
                  </div>
                )}
                {item.specialInstructions && (
                  <div className="pl-3 text-[11px] italic text-slate-500">
                    Note: {item.specialInstructions}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="my-3 space-y-1">
            <div className="flex justify-between">
              <span>Subtotal:</span>
              <span>
                {symbol}
                {Number(order.subtotal).toFixed(2)}
              </span>
            </div>
            {Number(order.discountAmount || 0) > 0 && (
              <div className="flex justify-between text-emerald-700 font-semibold">
                <span>Discount{order.discountReason ? ` (${order.discountReason})` : ''}:</span>
                <span>
                  -{symbol}
                  {Number(order.discountAmount).toFixed(2)}
                </span>
              </div>
            )}
            {Number(order.taxAmount) > 0 && (
              <div className="flex justify-between">
                <span>Tax:</span>
                <span>
                  {symbol}
                  {Number(order.taxAmount).toFixed(2)}
                </span>
              </div>
            )}
            {Number(order.serviceChargeAmount) > 0 && (
              <div className="flex justify-between">
                <span>Service Charge:</span>
                <span>
                  {symbol}
                  {Number(order.serviceChargeAmount).toFixed(2)}
                </span>
              </div>
            )}
            <div className="flex justify-between border-t border-slate-300 pt-1.5 text-sm font-extrabold text-[#164B3B]">
              <span>TOTAL:</span>
              <span className="text-right">{formatUsdKhr(order.totalAmount, symbol, khrPerUsd)}</span>
            </div>
            <div className="text-right text-[10px] text-slate-500">
              {formatExchangeRateNote(khrPerUsd)}
            </div>
            <div className="flex justify-between pt-1">
              <span>Payment Status:</span>
              <span className="font-bold">{order.paymentStatus}</span>
            </div>
          </div>

          <div className="mt-4 border-t border-dashed border-slate-300 pt-3 text-center text-[11px] font-semibold text-slate-600">
            {restaurant?.settings?.receiptFooter || 'សូមអរគុណ! Thank you for dining at SRE KHMER!'}
          </div>
        </div>
      </div>
    </div>
  );
}
