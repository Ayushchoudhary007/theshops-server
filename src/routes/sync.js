// src/routes/sync.js — bidirectional sync (PostgreSQL + Prisma)
//
//  POST /api/sync/bills
//  GET  /api/sync/bills
//  POST /api/sync/inventory
//  GET  /api/sync/inventory
//  POST /api/sync/customers
//  GET  /api/sync/customers
//  POST /api/sync/notifications
//  GET  /api/sync/notifications
//  PATCH /api/sync/notifications/:id/read
//  GET  /api/sync/status

const router = require("express").Router();
const prisma  = require("../db");
const { authenticate } = require("../middleware");

router.use(authenticate);

// ── Shop access resolver ──────────────────────────────────────

async function resolveShopId(req) {
  const { role, sub, shopId: tokenShopId, shopIds } = req.auth;
  let requested = req.query.shopId ?? req.body?.shopId;

  // Auto-resolve shopId when not provided
  if (!requested) {
    if (role === "owner") {
      const first = await prisma.shop.findFirst({
        where: { ownerId: sub }, orderBy: { createdAt: "asc" }, select: { id: true },
      });
      if (first) requested = first.id;
    } else if (role === "manager") {
      const link = await prisma.managerShop.findFirst({
        where: { managerId: sub }, select: { shopId: true },
      });
      if (link) requested = link.shopId;
    }
  }

  if (role === "owner") {
    if (!requested) return { error: "No shop found for this account" };
    const shop = await prisma.shop.findFirst({ where: { id: requested, ownerId: sub }, select: { id: true } });
    if (!shop) return { error: "Shop not found or access denied" };
    return { shopId: requested };
  }
  if (role === "manager") {
    const target = requested ?? tokenShopId;
    if (!target) return { error: "shopId is required" };
    if (!(shopIds ?? []).includes(target)) return { error: "Access denied to that shop" };
    return { shopId: target };
  }
  return { shopId: tokenShopId };
}

// ═══════════════════════════════════════════════════════════════
//  BILLS
// ═══════════════════════════════════════════════════════════════

// POST /api/sync/bills
// Body: { shopId, bills: Bill[], deviceId? }
router.post("/bills", async (req, res) => {
  const { shopId, error } = await resolveShopId(req);
  if (error) return res.status(400).json({ error });

  const { bills = [], deviceId } = req.body;
  if (!Array.isArray(bills)) return res.status(400).json({ error: "bills must be an array" });

  let synced = 0, skipped = 0;
  const ts = new Date();

  for (const bill of bills) {
    try {
      // Upsert bill by (shopId, billNumber) — idempotent
      const upserted = await prisma.bill.upsert({
        where: { unique_shop_bill: { shopId, billNumber: bill.bill_number } },
        create: {
          shopId,
          billNumber:    bill.bill_number,
          customerId:    bill.customer_id    ?? null,
          customerName:  bill.customer_name  ?? "",
          customerPhone: bill.customer_phone ?? "",
          subtotal:      bill.subtotal       ?? 0,
          discount:      bill.discount       ?? 0,
          taxRate:       bill.tax_rate       ?? 18,
          taxAmount:     bill.tax_amount     ?? 0,
          total:         bill.total          ?? 0,
          paymentMode:   bill.payment_mode   ?? "cash",
          status:        bill.status         ?? "paid",
          notes:         bill.notes          ?? "",
          createdAt:     bill.createdAt ? new Date(bill.createdAt) : ts,
          syncedAt:      ts,
        },
        update: {
          customerName:  bill.customer_name  ?? "",
          customerPhone: bill.customer_phone ?? "",
          subtotal:      bill.subtotal       ?? 0,
          discount:      bill.discount       ?? 0,
          taxRate:       bill.tax_rate       ?? 18,
          taxAmount:     bill.tax_amount     ?? 0,
          total:         bill.total          ?? 0,
          paymentMode:   bill.payment_mode   ?? "cash",
          status:        bill.status         ?? "paid",
          notes:         bill.notes          ?? "",
          syncedAt:      ts,
        },
      });

      // Replace bill items wholesale
      if (Array.isArray(bill.items)) {
        await prisma.billItem.deleteMany({ where: { billId: upserted.id } });
        if (bill.items.length) {
          await prisma.billItem.createMany({
            data: bill.items.map(item => ({
              billId:      upserted.id,
              inventoryId: item.inventory_id ?? null,
              name:        item.name         ?? "",
              sku:         item.sku          ?? "",
              quantity:    item.quantity     ?? 1,
              unitPrice:   item.unit_price   ?? 0,
              totalPrice:  item.total_price  ?? 0,
            })),
          });
        }
      }

      // Audit log
      await prisma.syncLog.create({
        data: {
          shopId, deviceId: deviceId ?? null,
          tableName: "bills", recordId: bill.bill_number,
          operation: "upsert", payload: bill,
        },
      });

      synced++;
    } catch (e) {
      console.error("[sync/bills] skipped:", bill.bill_number, e.message);
      skipped++;
    }
  }

  return res.json({ ok: true, synced, skipped });
});

// GET /api/sync/bills?shopId=&since=ISO&limit=200
router.get("/bills", async (req, res) => {
  const { shopId, error } = await resolveShopId(req);
  if (error) return res.status(400).json({ error });

  const { since, limit = "200" } = req.query;
  const cap = Math.min(parseInt(limit, 10) || 200, 1000);

  const bills = await prisma.bill.findMany({
    where: {
      shopId,
      ...(since && { createdAt: { gte: new Date(since) } }),
    },
    include: { items: true },
    orderBy: { createdAt: since ? "asc" : "desc" },
    take: cap,
  });

  // Shape to match client field names
  return res.json(bills.map(b => ({
    ...b,
    bill_number:    b.billNumber,
    customer_id:    b.customerId,
    customer_name:  b.customerName,
    customer_phone: b.customerPhone,
    tax_rate:       b.taxRate,
    tax_amount:     b.taxAmount,
    payment_mode:   b.paymentMode,
    synced_at:      b.syncedAt,
    created_at:     b.createdAt,
    items: b.items.map(i => ({
      ...i,
      bill_id:      i.billId,
      inventory_id: i.inventoryId,
      unit_price:   i.unitPrice,
      total_price:  i.totalPrice,
    })),
  })));
});

// ═══════════════════════════════════════════════════════════════
//  INVENTORY
// ═══════════════════════════════════════════════════════════════

// POST /api/sync/inventory
// Body: { shopId, items: InventoryItem[], deviceId? }
router.post("/inventory", async (req, res) => {
  const { shopId, error } = await resolveShopId(req);
  if (error) return res.status(400).json({ error });

  const { items = [], deviceId } = req.body;
  if (!Array.isArray(items)) return res.status(400).json({ error: "items must be an array" });

  let synced = 0, skipped = 0;
  const ts = new Date();

  for (const item of items) {
    try {
      const lastUpdated = item.lastUpdated ? new Date(item.lastUpdated) : ts;

      if (item.sku) {
        // Upsert by (shopId, sku) — only update if client's version is newer
        await prisma.$executeRaw`
          INSERT INTO inventory
            (shop_id, name, category, brand, price, stock, image, sku, barcode, status, last_updated, synced_at)
          VALUES
            (${shopId}, ${item.name ?? ""}, ${item.category ?? ""},
             ${item.brand ?? ""}, ${item.price ?? 0}, ${item.stock ?? 0},
             ${item.image ?? ""}, ${item.sku}, ${item.barcode ?? null},
             ${item.status ?? "in-stock"}, ${lastUpdated}, ${ts})
          ON CONFLICT (shop_id, sku) DO UPDATE SET
            name         = EXCLUDED.name,
            category     = EXCLUDED.category,
            brand        = EXCLUDED.brand,
            price        = EXCLUDED.price,
            stock        = EXCLUDED.stock,
            image        = EXCLUDED.image,
            barcode      = EXCLUDED.barcode,
            status       = EXCLUDED.status,
            last_updated = EXCLUDED.last_updated,
            synced_at    = EXCLUDED.synced_at
          WHERE EXCLUDED.last_updated > inventory.last_updated
        `;
      } else {
        // No SKU — upsert by (shopId, name) so re-sync doesn't duplicate
        await prisma.$executeRaw`
          INSERT INTO inventory
            (shop_id, name, category, brand, price, stock, image, sku, barcode, status, last_updated, synced_at)
          VALUES
            (${shopId}, ${item.name ?? ""}, ${item.category ?? ""},
             ${item.brand ?? ""}, ${item.price ?? 0}, ${item.stock ?? 0},
             ${item.image ?? ""}, ${""},  ${item.barcode ?? null},
             ${item.status ?? "in-stock"}, ${lastUpdated}, ${ts})
          ON CONFLICT (shop_id, sku)
          DO UPDATE SET
            category     = EXCLUDED.category,
            brand        = EXCLUDED.brand,
            price        = EXCLUDED.price,
            stock        = EXCLUDED.stock,
            image        = EXCLUDED.image,
            barcode      = EXCLUDED.barcode,
            status       = EXCLUDED.status,
            last_updated = EXCLUDED.last_updated,
            synced_at    = EXCLUDED.synced_at
          WHERE EXCLUDED.last_updated > inventory.last_updated
        `;
      }
      synced++;
    } catch (e) {
      console.error("[sync/inventory] skipped:", item.name, e.message);
      skipped++;
    }
  }

  return res.json({ ok: true, synced, skipped });
});

// GET /api/sync/inventory?shopId=&since=ISO
router.get("/inventory", async (req, res) => {
  const { shopId, error } = await resolveShopId(req);
  if (error) return res.status(400).json({ error });

  const { since } = req.query;
  const items = await prisma.inventory.findMany({
    where: {
      shopId,
      ...(since && { lastUpdated: { gte: new Date(since) } }),
    },
    orderBy: since ? { lastUpdated: "asc" } : { name: "asc" },
  });

  return res.json(items.map(i => ({
    ...i,
    shop_id:      i.shopId,
    last_updated: i.lastUpdated,
    synced_at:    i.syncedAt,
  })));
});

// ═══════════════════════════════════════════════════════════════
//  CUSTOMERS
// ═══════════════════════════════════════════════════════════════

// POST /api/sync/customers
// Body: { shopId, customers: Customer[], deviceId? }
router.post("/customers", async (req, res) => {
  const { shopId, error } = await resolveShopId(req);
  if (error) return res.status(400).json({ error });

  const { customers = [] } = req.body;
  if (!Array.isArray(customers)) return res.status(400).json({ error: "customers must be an array" });

  let synced = 0, skipped = 0;
  const ts = new Date();

  for (const c of customers) {
    try {
      const updatedAt = c.updatedAt ? new Date(c.updatedAt) : ts;
      const createdAt = c.createdAt ? new Date(c.createdAt) : ts;

      // Upsert by (shopId, phone); take higher loyaltyPts, only update if newer
      await prisma.$executeRaw`
        INSERT INTO customers
          (shop_id, name, phone, email, address, gst_number, qr_token,
           loyalty_pts, created_at, updated_at, synced_at)
        VALUES
          (${shopId}, ${c.name ?? ""}, ${c.phone ?? ""}, ${c.email ?? ""},
           ${c.address ?? ""}, ${c.gst_number ?? ""}, ${c.qr_token ?? null},
           ${c.loyalty_pts ?? 0}, ${createdAt}, ${updatedAt}, ${ts})
        ON CONFLICT (shop_id, phone) DO UPDATE SET
          name        = EXCLUDED.name,
          email       = EXCLUDED.email,
          address     = EXCLUDED.address,
          gst_number  = EXCLUDED.gst_number,
          qr_token    = EXCLUDED.qr_token,
          loyalty_pts = GREATEST(customers.loyalty_pts, EXCLUDED.loyalty_pts),
          updated_at  = EXCLUDED.updated_at,
          synced_at   = EXCLUDED.synced_at
        WHERE EXCLUDED.updated_at > customers.updated_at
      `;
      synced++;
    } catch (e) {
      console.error("[sync/customers] skipped:", c.phone, e.message);
      skipped++;
    }
  }

  return res.json({ ok: true, synced, skipped });
});

// GET /api/sync/customers?shopId=&since=ISO
router.get("/customers", async (req, res) => {
  const { shopId, error } = await resolveShopId(req);
  if (error) return res.status(400).json({ error });

  const { since } = req.query;
  const rows = await prisma.customer.findMany({
    where: {
      shopId,
      ...(since && { updatedAt: { gte: new Date(since) } }),
    },
    orderBy: since ? { updatedAt: "asc" } : { name: "asc" },
  });

  return res.json(rows.map(r => ({
    ...r,
    shop_id:    r.shopId,
    gst_number: r.gstNumber,
    qr_token:   r.qrToken,
    loyalty_pts: r.loyaltyPts,
    created_at: r.createdAt,
    updated_at: r.updatedAt,
    synced_at:  r.syncedAt,
  })));
});

// ═══════════════════════════════════════════════════════════════
//  NOTIFICATIONS
// ═══════════════════════════════════════════════════════════════

// POST /api/sync/notifications
router.post("/notifications", async (req, res) => {
  const { shopId, error } = await resolveShopId(req);
  if (error) return res.status(400).json({ error });

  const { notifications = [] } = req.body;
  if (!Array.isArray(notifications)) return res.status(400).json({ error: "notifications must be an array" });

  const ts = new Date();
  const data = notifications.map(n => ({
    shopId,
    type:      n.type     ?? "client",
    title:     n.title    ?? "",
    body:      n.body     ?? "",
    billId:    n.bill_id  ?? null,
    isRead:    !!n.is_read,
    priority:  n.priority ?? "normal",
    createdAt: n.createdAt ? new Date(n.createdAt) : ts,
  }));

  const { count } = await prisma.notification.createMany({ data, skipDuplicates: false });
  return res.json({ ok: true, saved: count });
});

// GET /api/sync/notifications?shopId=&unreadOnly=true
router.get("/notifications", async (req, res) => {
  const { shopId, error } = await resolveShopId(req);
  if (error) return res.status(400).json({ error });

  const { unreadOnly } = req.query;
  const rows = await prisma.notification.findMany({
    where: { shopId, ...(unreadOnly === "true" && { isRead: false }) },
    orderBy: { createdAt: "desc" },
    take: unreadOnly === "true" ? 100 : 200,
  });

  return res.json(rows.map(n => ({
    ...n,
    shop_id:    n.shopId,
    bill_id:    n.billId,
    is_read:    n.isRead,
    created_at: n.createdAt,
  })));
});

// PATCH /api/sync/notifications/:id/read
router.patch("/notifications/:id/read", async (req, res) => {
  const { shopId, error } = await resolveShopId(req);
  if (error) return res.status(400).json({ error });

  await prisma.notification.updateMany({
    where: { id: parseInt(req.params.id, 10), shopId },
    data:  { isRead: true },
  });
  return res.json({ ok: true });
});

// ═══════════════════════════════════════════════════════════════
//  SYNC STATUS
// ═══════════════════════════════════════════════════════════════

// GET /api/sync/status?shopId=
router.get("/status", async (req, res) => {
  const { shopId, error } = await resolveShopId(req);
  if (error) return res.status(400).json({ error });

  const [lastBill, lastInv, lastCust, billCount, unreadCount] = await Promise.all([
    prisma.bill.aggregate({ where: { shopId }, _max: { syncedAt: true } }),
    prisma.inventory.aggregate({ where: { shopId }, _max: { syncedAt: true } }),
    prisma.customer.aggregate({ where: { shopId }, _max: { syncedAt: true } }),
    prisma.bill.count({ where: { shopId } }),
    prisma.notification.count({ where: { shopId, isRead: false } }),
  ]);

  return res.json({
    shopId,
    lastSync: {
      bills:     lastBill._max.syncedAt,
      inventory: lastInv._max.syncedAt,
      customers: lastCust._max.syncedAt,
    },
    counts: { bills: billCount, unreadNotifications: unreadCount },
    serverTime: new Date().toISOString(),
  });
});

module.exports = router;
