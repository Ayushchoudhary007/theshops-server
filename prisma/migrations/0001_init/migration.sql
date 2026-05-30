-- CreateTable: owners
CREATE TABLE "owners" (
    "id"         TEXT NOT NULL,
    "name"       TEXT NOT NULL,
    "email"      TEXT NOT NULL,
    "password"   TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "owners_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "owners_email_key" ON "owners"("email");

-- CreateTable: shops
CREATE TABLE "shops" (
    "id"         TEXT NOT NULL,
    "name"       TEXT NOT NULL,
    "address"    TEXT NOT NULL DEFAULT '',
    "gst"        TEXT NOT NULL DEFAULT '',
    "tax_rate"   DOUBLE PRECISION NOT NULL DEFAULT 18,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "owner_id"   TEXT NOT NULL,
    CONSTRAINT "shops_pkey" PRIMARY KEY ("id")
);

-- CreateTable: managers
CREATE TABLE "managers" (
    "id"          TEXT NOT NULL,
    "name"        TEXT NOT NULL,
    "email"       TEXT NOT NULL,
    "password"    TEXT NOT NULL,
    "permissions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "active"      BOOLEAN NOT NULL DEFAULT true,
    "created_at"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"  TIMESTAMP(3) NOT NULL,
    "owner_id"    TEXT NOT NULL,
    CONSTRAINT "managers_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "managers_email_key" ON "managers"("email");

-- CreateTable: manager_shops
CREATE TABLE "manager_shops" (
    "manager_id" TEXT NOT NULL,
    "shop_id"    TEXT NOT NULL,
    CONSTRAINT "manager_shops_pkey" PRIMARY KEY ("manager_id","shop_id")
);

-- CreateTable: staff
CREATE TABLE "staff" (
    "id"          TEXT NOT NULL,
    "name"        TEXT NOT NULL,
    "email"       TEXT NOT NULL,
    "password"    TEXT NOT NULL,
    "permissions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "active"      BOOLEAN NOT NULL DEFAULT true,
    "created_by"  TEXT NOT NULL,
    "created_at"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"  TIMESTAMP(3) NOT NULL,
    "owner_id"    TEXT NOT NULL,
    "shop_id"     TEXT NOT NULL,
    CONSTRAINT "staff_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "staff_email_key" ON "staff"("email");

-- CreateTable: refresh_tokens
CREATE TABLE "refresh_tokens" (
    "id"         TEXT NOT NULL,
    "user_id"    TEXT NOT NULL,
    "user_role"  TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "refresh_tokens_user_id_idx" ON "refresh_tokens"("user_id");

-- CreateTable: inventory
CREATE TABLE "inventory" (
    "id"           SERIAL NOT NULL,
    "name"         TEXT NOT NULL,
    "category"     TEXT NOT NULL DEFAULT '',
    "brand"        TEXT NOT NULL DEFAULT '',
    "price"        DOUBLE PRECISION NOT NULL DEFAULT 0,
    "stock"        INTEGER NOT NULL DEFAULT 0,
    "image"        TEXT NOT NULL DEFAULT '',
    "sku"          TEXT NOT NULL DEFAULT '',
    "barcode"      TEXT,
    "status"       TEXT NOT NULL DEFAULT 'in-stock',
    "last_updated" TIMESTAMP(3) NOT NULL,
    "synced_at"    TIMESTAMP(3),
    "shop_id"      TEXT NOT NULL,
    CONSTRAINT "inventory_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "inventory_shop_id_sku_key" ON "inventory"("shop_id","sku");
CREATE INDEX "inventory_shop_id_idx" ON "inventory"("shop_id");
CREATE INDEX "inventory_shop_id_last_updated_idx" ON "inventory"("shop_id","last_updated");

-- CreateTable: customers
CREATE TABLE "customers" (
    "id"          SERIAL NOT NULL,
    "name"        TEXT NOT NULL,
    "phone"       TEXT NOT NULL DEFAULT '',
    "email"       TEXT NOT NULL DEFAULT '',
    "address"     TEXT NOT NULL DEFAULT '',
    "gst_number"  TEXT NOT NULL DEFAULT '',
    "qr_token"    TEXT,
    "loyalty_pts" INTEGER NOT NULL DEFAULT 0,
    "created_at"  TIMESTAMP(3) NOT NULL,
    "updated_at"  TIMESTAMP(3) NOT NULL,
    "synced_at"   TIMESTAMP(3),
    "shop_id"     TEXT NOT NULL,
    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "customers_shop_id_phone_key" ON "customers"("shop_id","phone");
CREATE INDEX "customers_shop_id_idx" ON "customers"("shop_id");

-- CreateTable: bills
CREATE TABLE "bills" (
    "id"             SERIAL NOT NULL,
    "bill_number"    TEXT NOT NULL,
    "customer_name"  TEXT NOT NULL DEFAULT '',
    "customer_phone" TEXT NOT NULL DEFAULT '',
    "subtotal"       DOUBLE PRECISION NOT NULL DEFAULT 0,
    "discount"       DOUBLE PRECISION NOT NULL DEFAULT 0,
    "tax_rate"       DOUBLE PRECISION NOT NULL DEFAULT 18,
    "tax_amount"     DOUBLE PRECISION NOT NULL DEFAULT 0,
    "total"          DOUBLE PRECISION NOT NULL DEFAULT 0,
    "payment_mode"   TEXT NOT NULL DEFAULT 'cash',
    "status"         TEXT NOT NULL DEFAULT 'paid',
    "notes"          TEXT NOT NULL DEFAULT '',
    "created_at"     TIMESTAMP(3) NOT NULL,
    "synced_at"      TIMESTAMP(3),
    "shop_id"        TEXT NOT NULL,
    "customer_id"    INTEGER,
    CONSTRAINT "bills_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "bills_shop_id_bill_number_key" ON "bills"("shop_id","bill_number");
CREATE INDEX "bills_shop_id_idx" ON "bills"("shop_id");
CREATE INDEX "bills_shop_id_created_at_idx" ON "bills"("shop_id","created_at");

-- CreateTable: bill_items
CREATE TABLE "bill_items" (
    "id"           SERIAL NOT NULL,
    "name"         TEXT NOT NULL,
    "sku"          TEXT NOT NULL DEFAULT '',
    "quantity"     INTEGER NOT NULL DEFAULT 1,
    "unit_price"   DOUBLE PRECISION NOT NULL DEFAULT 0,
    "total_price"  DOUBLE PRECISION NOT NULL DEFAULT 0,
    "bill_id"      INTEGER NOT NULL,
    "inventory_id" INTEGER,
    CONSTRAINT "bill_items_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "bill_items_bill_id_idx" ON "bill_items"("bill_id");

-- CreateTable: notifications
CREATE TABLE "notifications" (
    "id"         SERIAL NOT NULL,
    "type"       TEXT NOT NULL DEFAULT 'client',
    "title"      TEXT NOT NULL,
    "body"       TEXT NOT NULL,
    "is_read"    BOOLEAN NOT NULL DEFAULT false,
    "priority"   TEXT NOT NULL DEFAULT 'normal',
    "created_at" TIMESTAMP(3) NOT NULL,
    "shop_id"    TEXT NOT NULL,
    "bill_id"    INTEGER,
    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "notifications_shop_id_is_read_idx" ON "notifications"("shop_id","is_read");

-- CreateTable: barcode_cache
CREATE TABLE "barcode_cache" (
    "barcode"   TEXT NOT NULL,
    "name"      TEXT NOT NULL DEFAULT '',
    "brand"     TEXT NOT NULL DEFAULT '',
    "category"  TEXT NOT NULL DEFAULT '',
    "image"     TEXT NOT NULL DEFAULT '',
    "cached_at" TIMESTAMP(3) NOT NULL,
    "shop_id"   TEXT NOT NULL,
    CONSTRAINT "barcode_cache_pkey" PRIMARY KEY ("shop_id","barcode")
);

-- CreateTable: sync_log
CREATE TABLE "sync_log" (
    "id"         SERIAL NOT NULL,
    "device_id"  TEXT,
    "table_name" TEXT NOT NULL,
    "record_id"  TEXT NOT NULL,
    "operation"  TEXT NOT NULL,
    "payload"    JSONB NOT NULL,
    "synced_at"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "shop_id"    TEXT NOT NULL,
    CONSTRAINT "sync_log_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "sync_log_shop_id_synced_at_idx" ON "sync_log"("shop_id","synced_at");

-- AddForeignKeys
ALTER TABLE "shops"         ADD CONSTRAINT "shops_owner_id_fkey"          FOREIGN KEY ("owner_id")   REFERENCES "owners"("id")    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "managers"      ADD CONSTRAINT "managers_owner_id_fkey"       FOREIGN KEY ("owner_id")   REFERENCES "owners"("id")    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "manager_shops" ADD CONSTRAINT "manager_shops_manager_id_fkey" FOREIGN KEY ("manager_id") REFERENCES "managers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "manager_shops" ADD CONSTRAINT "manager_shops_shop_id_fkey"   FOREIGN KEY ("shop_id")    REFERENCES "shops"("id")    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "staff"         ADD CONSTRAINT "staff_owner_id_fkey"          FOREIGN KEY ("owner_id")   REFERENCES "owners"("id")    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "staff"         ADD CONSTRAINT "staff_shop_id_fkey"           FOREIGN KEY ("shop_id")    REFERENCES "shops"("id")     ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "inventory"     ADD CONSTRAINT "inventory_shop_id_fkey"       FOREIGN KEY ("shop_id")    REFERENCES "shops"("id")     ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "customers"     ADD CONSTRAINT "customers_shop_id_fkey"       FOREIGN KEY ("shop_id")    REFERENCES "shops"("id")     ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "bills"         ADD CONSTRAINT "bills_shop_id_fkey"           FOREIGN KEY ("shop_id")    REFERENCES "shops"("id")     ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "bills"         ADD CONSTRAINT "bills_customer_id_fkey"       FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "bill_items"    ADD CONSTRAINT "bill_items_bill_id_fkey"      FOREIGN KEY ("bill_id")    REFERENCES "bills"("id")     ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "bill_items"    ADD CONSTRAINT "bill_items_inventory_id_fkey" FOREIGN KEY ("inventory_id") REFERENCES "inventory"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_shop_id_fkey"   FOREIGN KEY ("shop_id")    REFERENCES "shops"("id")     ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_bill_id_fkey"   FOREIGN KEY ("bill_id")    REFERENCES "bills"("id")     ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "barcode_cache" ADD CONSTRAINT "barcode_cache_shop_id_fkey"   FOREIGN KEY ("shop_id")    REFERENCES "shops"("id")     ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "sync_log"      ADD CONSTRAINT "sync_log_shop_id_fkey"        FOREIGN KEY ("shop_id")    REFERENCES "shops"("id")     ON DELETE CASCADE ON UPDATE CASCADE;
