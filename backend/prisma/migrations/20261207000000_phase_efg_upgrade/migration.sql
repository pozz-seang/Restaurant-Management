-- Phase E / F / G Non-Destructive Upgrade Migration
-- Adds guest token & demo isolation, delivery coordinates/notes, KHR snapshot, and IngredientStock.

-- 1. Orders: guest token, isDemo flag, delivery lat/lng/note, KHR exchange snapshot
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "guest_token" TEXT;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "is_demo" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_lat" DECIMAL(10,7);
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_lng" DECIMAL(10,7);
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_note" TEXT;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "exchange_rate_khr" INTEGER NOT NULL DEFAULT 4100;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "total_amount_khr" INTEGER;

CREATE INDEX IF NOT EXISTS "orders_guest_token_idx" ON "orders"("guest_token");
CREATE INDEX IF NOT EXISTS "orders_is_demo_idx" ON "orders"("is_demo");

-- Non-destructive demo flagging for seeded SK-DEMO-* rows
UPDATE "orders" SET "is_demo" = true WHERE "tracking_token" LIKE 'SK-DEMO-%';

-- 2. IngredientStock table for Head Chef / Admin inventory tracking
CREATE TABLE IF NOT EXISTS "ingredient_stocks" (
    "id" TEXT NOT NULL,
    "restaurant_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "name_kh" TEXT,
    "category" TEXT NOT NULL DEFAULT 'Pantry',
    "unit" TEXT NOT NULL DEFAULT 'kg',
    "quantity" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "low_stock_threshold" DECIMAL(10,2) NOT NULL DEFAULT 5,
    "last_updated" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ingredient_stocks_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ingredient_stocks_restaurant_id_idx" ON "ingredient_stocks"("restaurant_id");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ingredient_stocks_restaurant_id_fkey') THEN
        ALTER TABLE "ingredient_stocks"
            ADD CONSTRAINT "ingredient_stocks_restaurant_id_fkey"
            FOREIGN KEY ("restaurant_id") REFERENCES "restaurants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
