-- SRE KHMER Upgrade Migration (Non-Destructive)
-- Adds secure table tokens, order idempotency keys, accepted_at timestamp, and order_status_history table.

ALTER TABLE "restaurant_tables" ADD COLUMN IF NOT EXISTS "table_token" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "restaurant_tables_table_token_key" ON "restaurant_tables"("table_token");

ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "idempotency_key" TEXT;
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "accepted_at" TIMESTAMP(3);
CREATE UNIQUE INDEX IF NOT EXISTS "orders_idempotency_key_key" ON "orders"("idempotency_key");

CREATE TABLE IF NOT EXISTS "order_status_history" (
    "id" TEXT NOT NULL,
    "order_id" TEXT NOT NULL,
    "from_status" TEXT,
    "to_status" TEXT NOT NULL,
    "changed_by_id" TEXT,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_status_history_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "order_status_history_order_id_created_at_idx" ON "order_status_history"("order_id", "created_at");

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'order_status_history_order_id_fkey') THEN
        ALTER TABLE "order_status_history"
            ADD CONSTRAINT "order_status_history_order_id_fkey"
            FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'order_status_history_changed_by_id_fkey') THEN
        ALTER TABLE "order_status_history"
            ADD CONSTRAINT "order_status_history_changed_by_id_fkey"
            FOREIGN KEY ("changed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;
