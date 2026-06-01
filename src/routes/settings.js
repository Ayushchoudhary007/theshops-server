// src/routes/settings.js
//   GET   /api/settings?shopId=
//   PATCH /api/settings       { shopId, shopName?, shopAddress?, shopGst?, taxRate? }

const router = require("express").Router();
const prisma  = require("../db");
const { authenticate, hasPermission } = require("../middleware");

router.use(authenticate);

async function resolveShopId(req) {
  const { role, sub, shopId: tokenShopId, shopIds } = req.auth;
  const requested = req.query.shopId ?? req.body?.shopId;
  if (role === "owner") {
    if (!requested) return { error: "shopId is required" };
    const shop = await prisma.shop.findFirst({ where: { id: requested, ownerId: sub }, select: { id: true } });
    if (!shop) return { error: "Shop not found or access denied" };
    return { shopId: requested };
  }
  if (role === "manager") {
    const target = requested ?? tokenShopId;
    if (!target) return { error: "shopId is required" };
    if (!(shopIds ?? []).includes(target)) return { error: "Access denied" };
    return { shopId: target };
  }
  return { shopId: tokenShopId };
}

function formatShop(shop, billCounter) {
  return {
    shopId:      shop.id,
    shopName:    shop.name,
    shopAddress: shop.address ?? "",
    shopGst:     shop.gst     ?? "",
    taxRate:     shop.taxRate  ?? 18,
    billCounter,
    updatedAt:   shop.updatedAt,
  };
}

router.get("/", async (req, res) => {
  // Auto-resolve shopId if not provided
  if (!req.query.shopId) {
    if (req.auth?.role === "owner") {
      const first = await prisma.shop.findFirst({
        where: { ownerId: req.auth.sub },
        orderBy: { createdAt: "asc" },
        select: { id: true },
      });
      if (first) req.query.shopId = first.id;
    } else if (req.auth?.role === "manager") {
      const link = await prisma.managerShop.findFirst({
        where: { managerId: req.auth.sub },
        select: { shopId: true },
      });
      if (link) req.query.shopId = link.shopId;
    } else if (req.auth?.role === "staff") {
      const staff = await prisma.staff.findUnique({
        where: { id: req.auth.sub },
        select: { shopId: true },
      });
      if (staff) req.query.shopId = staff.shopId;
    }
  }

  const { shopId, error } = await resolveShopId(req);
  if (error) return res.status(400).json({ error });

  const [shop, lastBill] = await Promise.all([
    prisma.shop.findUnique({ where: { id: shopId } }),
    prisma.bill.findFirst({ where: { shopId }, orderBy: { createdAt: "desc" }, select: { billNumber: true } }),
  ]);
  if (!shop) return res.status(404).json({ error: "Shop not found" });

  const billCounter = lastBill
    ? parseInt(lastBill.billNumber.replace(/\D/g, ""), 10) || 1000
    : 1000;

  return res.json(formatShop(shop, billCounter));
});

router.patch("/", async (req, res) => {
  const { shopId, error } = await resolveShopId(req);
  if (error) return res.status(400).json({ error });

  if (req.auth.role !== "owner" && !hasPermission(req, "settings:edit"))
    return res.status(403).json({ error: "Permission denied: settings:edit required" });

  const { shopName, shopAddress, shopGst, taxRate } = req.body ?? {};
  const updated = await prisma.shop.update({
    where: { id: shopId },
    data: {
      ...(shopName    !== undefined && { name:    shopName.trim()    }),
      ...(shopAddress !== undefined && { address: shopAddress.trim() }),
      ...(shopGst     !== undefined && { gst:     shopGst.trim()     }),
      ...(taxRate     !== undefined && { taxRate: Number(taxRate)    }),
    },
  });

  return res.json(formatShop(updated, undefined));
});

module.exports = router;
