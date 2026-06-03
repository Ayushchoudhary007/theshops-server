// src/routes/reports.js — server-side analytics (Prisma + raw SQL)
//
//  GET /api/reports/today?shopId=
//  GET /api/reports/daily-revenue?shopId=&days=30
//  GET /api/reports/top-products?shopId=&days=30&limit=8
//  GET /api/reports/payment-modes?shopId=
//  GET /api/reports/summary?shopId=&days=30

const router = require("express").Router();
const prisma  = require("../db");
const { Prisma } = require("@prisma/client");
const { authenticate } = require("../middleware");

router.use(authenticate);

// ── Shop resolver ─────────────────────────────────────────────
async function resolveShopId(req) {
  const { role, sub, shopId: tokenShopId, shopIds } = req.auth;
  let requested = req.query.shopId;

  // Auto-resolve shopId for any role when not provided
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

function startOfDayN(daysAgo) {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(0, 0, 0, 0);
  return d;
}

// ── GET /api/reports/today ────────────────────────────────────
router.get("/today", async (req, res) => {
  const { shopId, error } = await resolveShopId(req);
  if (error) return res.status(400).json({ error });

  const todayStart = startOfDayN(0);
  const agg = await prisma.bill.aggregate({
    where: { shopId, status: { not: "cancelled" }, createdAt: { gte: todayStart } },
    _count: true,
    _sum:   { total: true },
  });
  const count   = agg._count ?? 0;
  const revenue = Number(agg._sum.total ?? 0);
  return res.json({ count, revenue, avgBill: count ? revenue / count : 0, date: todayStart.toISOString().slice(0, 10) });
});

// ── GET /api/reports/daily-revenue?days=30 ───────────────────
router.get("/daily-revenue", async (req, res) => {
  const { shopId, error } = await resolveShopId(req);
  if (error) return res.status(400).json({ error });

  const days  = Math.min(parseInt(req.query.days ?? "30", 10), 365);
  const since = startOfDayN(days - 1);

  const rows = await prisma.$queryRaw`
    SELECT
      TO_CHAR(DATE_TRUNC('day', created_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS date,
      COALESCE(SUM(total), 0)::float                                           AS revenue,
      COUNT(*)::int                                                            AS count
    FROM bills
    WHERE shop_id  = ${shopId}
      AND status   != 'cancelled'
      AND created_at >= ${since}
    GROUP BY DATE_TRUNC('day', created_at AT TIME ZONE 'UTC')
    ORDER BY DATE_TRUNC('day', created_at AT TIME ZONE 'UTC') ASC
  `;

  // Fill date gaps with zeros
  const map = new Map(rows.map(r => [r.date, { date: r.date, revenue: Number(r.revenue), count: Number(r.count) }]));
  const filled = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    filled.push(map.get(key) ?? { date: key, revenue: 0, count: 0 });
  }
  return res.json(filled);
});

// ── GET /api/reports/top-products?days=30&limit=8 ────────────
router.get("/top-products", async (req, res) => {
  const { shopId, error } = await resolveShopId(req);
  if (error) return res.status(400).json({ error });

  const days      = parseInt(req.query.days  ?? "30", 10);
  const limit     = Math.min(parseInt(req.query.limit ?? "8",  10), 50);
  const since     = days > 0 ? startOfDayN(days - 1) : null;
  const limitBig  = new Prisma.Decimal(limit); // typed param for LIMIT

  let rows;
  if (since) {
    rows = await prisma.$queryRaw`
      SELECT
        bi.name,
        SUM(bi.quantity)::int      AS quantity,
        SUM(bi.total_price)::float AS revenue
      FROM bill_items bi
      JOIN bills b ON b.id = bi.bill_id
      WHERE b.shop_id    = ${shopId}
        AND b.status     != 'cancelled'
        AND b.created_at >= ${since}
      GROUP BY bi.name
      ORDER BY revenue DESC
      LIMIT ${limit}
    `;
  } else {
    rows = await prisma.$queryRaw`
      SELECT
        bi.name,
        SUM(bi.quantity)::int      AS quantity,
        SUM(bi.total_price)::float AS revenue
      FROM bill_items bi
      JOIN bills b ON b.id = bi.bill_id
      WHERE b.shop_id = ${shopId}
        AND b.status  != 'cancelled'
      GROUP BY bi.name
      ORDER BY revenue DESC
      LIMIT ${limit}
    `;
  }

  return res.json(rows.map(r => ({ name: r.name, quantity: Number(r.quantity), revenue: Number(r.revenue) })));
});

// ── GET /api/reports/payment-modes ───────────────────────────
router.get("/payment-modes", async (req, res) => {
  const { shopId, error } = await resolveShopId(req);
  if (error) return res.status(400).json({ error });

  const rows = await prisma.$queryRaw`
    SELECT
      payment_mode,
      COUNT(*)::int     AS count,
      SUM(total)::float AS total
    FROM bills
    WHERE shop_id = ${shopId}
      AND status  != 'cancelled'
    GROUP BY payment_mode
    ORDER BY total DESC
  `;
  return res.json(rows.map(r => ({ payment_mode: r.payment_mode, count: Number(r.count), total: Number(r.total) })));
});

// ── GET /api/reports/summary?days=30 ─────────────────────────
router.get("/summary", async (req, res) => {
  const { shopId, error } = await resolveShopId(req);
  if (error) return res.status(400).json({ error });

  const days  = Math.min(parseInt(req.query.days ?? "30", 10), 365);
  const since = startOfDayN(days - 1);

  const [period, bestDayRows, invCount, custCount] = await Promise.all([
    prisma.bill.aggregate({
      where: { shopId, status: { not: "cancelled" }, createdAt: { gte: since } },
      _count: true,
      _sum:   { total: true },
      _avg:   { total: true },
      _max:   { total: true },
      _min:   { total: true },
    }),
    prisma.$queryRaw`
      SELECT
        TO_CHAR(DATE_TRUNC('day', created_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS date,
        SUM(total)::float AS revenue
      FROM bills
      WHERE shop_id    = ${shopId}
        AND status     != 'cancelled'
        AND created_at >= ${since}
      GROUP BY DATE_TRUNC('day', created_at AT TIME ZONE 'UTC')
      ORDER BY revenue DESC
      LIMIT 1
    `,
    prisma.inventory.count({ where: { shopId } }),
    prisma.customer.count({ where: { shopId } }),
  ]);

  const totalBills   = period._count        ?? 0;
  const totalRevenue = Number(period._sum.total ?? 0);

  return res.json({
    days,
    period: {
      totalBills,
      totalRevenue,
      avgBill:         Number(period._avg.total ?? 0),
      maxBill:         Number(period._max.total ?? 0),
      minBill:         Number(period._min.total ?? 0),
      avgDailyRevenue: totalBills ? totalRevenue / days : 0,
    },
    bestDay: bestDayRows[0]
      ? { date: bestDayRows[0].date, revenue: Number(bestDayRows[0].revenue) }
      : null,
    inventory: { total: invCount },
    customers: { total: custCount },
  });
});

module.exports = router;
