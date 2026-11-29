-- SRE KHMER Live Booking, Khmer Bilingual & Cashier Upgrade Migration (Non-Destructive)

-- 1. Restaurant Settings: delivery toggle, reservation duration/buffer, special offers
ALTER TABLE "restaurant_settings" ADD COLUMN IF NOT EXISTS "allow_delivery" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "restaurant_settings" ADD COLUMN IF NOT EXISTS "default_reservation_duration" INTEGER NOT NULL DEFAULT 90;
ALTER TABLE "restaurant_settings" ADD COLUMN IF NOT EXISTS "reservation_buffer_minutes" INTEGER NOT NULL DEFAULT 15;
ALTER TABLE "restaurant_settings" ADD COLUMN IF NOT EXISTS "special_offer_title" TEXT;
ALTER TABLE "restaurant_settings" ADD COLUMN IF NOT EXISTS "special_offer_description" TEXT;

-- 2. Categories & Menu Items: Khmer names & stock tracking
ALTER TABLE "categories" ADD COLUMN IF NOT EXISTS "name_kh" TEXT;
ALTER TABLE "menu_items" ADD COLUMN IF NOT EXISTS "name_kh" TEXT;
ALTER TABLE "menu_items" ADD COLUMN IF NOT EXISTS "stock_count" INTEGER;

-- 3. Restaurant Tables: floor map shape & coordinates
ALTER TABLE "restaurant_tables" ADD COLUMN IF NOT EXISTS "table_shape" TEXT NOT NULL DEFAULT 'RECTANGLE';
ALTER TABLE "restaurant_tables" ADD COLUMN IF NOT EXISTS "pos_x" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "restaurant_tables" ADD COLUMN IF NOT EXISTS "pos_y" INTEGER NOT NULL DEFAULT 0;

-- 4. Orders: customer link, delivery address, cashier discounts
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "user_id" TEXT;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "delivery_address" TEXT;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "discount_amount" DECIMAL(10,2) NOT NULL DEFAULT 0.00;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "discount_reason" TEXT;
CREATE INDEX IF NOT EXISTS "orders_user_id_idx" ON "orders"("user_id");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orders_user_id_fkey') THEN
        ALTER TABLE "orders"
            ADD CONSTRAINT "orders_user_id_fkey"
            FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

-- 5. Reservations: unique reservation number, user link, duration/buffer/endTime, status timestamps & indexes
ALTER TABLE "reservations" ADD COLUMN IF NOT EXISTS "user_id" TEXT;
ALTER TABLE "reservations" ADD COLUMN IF NOT EXISTS "reservation_number" TEXT;
ALTER TABLE "reservations" ADD COLUMN IF NOT EXISTS "duration_minutes" INTEGER NOT NULL DEFAULT 90;
ALTER TABLE "reservations" ADD COLUMN IF NOT EXISTS "buffer_minutes" INTEGER NOT NULL DEFAULT 15;
ALTER TABLE "reservations" ADD COLUMN IF NOT EXISTS "end_time" TIMESTAMP(3);
ALTER TABLE "reservations" ADD COLUMN IF NOT EXISTS "arrived_at" TIMESTAMP(3);
ALTER TABLE "reservations" ADD COLUMN IF NOT EXISTS "completed_at" TIMESTAMP(3);
ALTER TABLE "reservations" ADD COLUMN IF NOT EXISTS "cancelled_at" TIMESTAMP(3);
ALTER TABLE "reservations" ADD COLUMN IF NOT EXISTS "cancel_reason" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "reservations_reservation_number_key" ON "reservations"("reservation_number");
CREATE INDEX IF NOT EXISTS "reservations_restaurant_id_status_reservation_time_idx" ON "reservations"("restaurant_id", "status", "reservation_time");
CREATE INDEX IF NOT EXISTS "reservations_table_id_reservation_time_end_time_idx" ON "reservations"("table_id", "reservation_time", "end_time");
CREATE INDEX IF NOT EXISTS "reservations_customer_phone_idx" ON "reservations"("customer_phone");
CREATE INDEX IF NOT EXISTS "reservations_user_id_idx" ON "reservations"("user_id");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'reservations_user_id_fkey') THEN
        ALTER TABLE "reservations"
            ADD CONSTRAINT "reservations_user_id_fkey"
            FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

-- 6. Notifications: reservation link & structured metadata
ALTER TABLE "notifications" ADD COLUMN IF NOT EXISTS "reservation_id" TEXT;
ALTER TABLE "notifications" ADD COLUMN IF NOT EXISTS "metadata" TEXT;
CREATE INDEX IF NOT EXISTS "notifications_target_role_is_read_created_at_idx" ON "notifications"("target_role", "is_read", "created_at");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notifications_reservation_id_fkey') THEN
        ALTER TABLE "notifications"
            ADD CONSTRAINT "notifications_reservation_id_fkey"
            FOREIGN KEY ("reservation_id") REFERENCES "reservations"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;
