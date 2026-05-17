// src/routes/shops.js (owner only)

const router = require("express").Router();
const prisma = require("../db");
const { authenticate, requireOwner } = require("../middleware");

router.use(authenticate, requireOwner);

const sel = { id: true, name: true, ownerId: true, address: true, gst: true, taxRate: true, createdAt: true };

router.get("/", async (req, res) => {
  const shops = await prisma.shop.findMany({ where: { ownerId: req.auth.sub }, select: sel, orderBy: { createdAt: "asc" } });
  res.json(shops);
});

router.post("/", async (req, res) => {
  const { name, address, gst, taxRate } = req.body ?? {};
  if (!name?.trim()) return res.status(400).json({ error: "Shop name is required" });
  const shop = await prisma.shop.create({
    data: { name: name.trim(), ownerId: req.auth.sub, address: address?.trim() ?? "", gst: gst?.trim() ?? "", taxRate: taxRate ?? 18 },
    select: sel,
  });
  res.status(201).json(shop);
});

router.patch("/:id", async (req, res) => {
  const shop = await prisma.shop.findFirst({ where: { id: req.params.id, ownerId: req.auth.sub } });
  if (!shop) return res.status(404).json({ error: "Shop not found" });
  const { name, address, gst, taxRate } = req.body ?? {};
  const updated = await prisma.shop.update({
    where: { id: shop.id },
    data: {
      ...(name    !== undefined && { name:    name.trim()    }),
      ...(address !== undefined && { address: address.trim() }),
      ...(gst     !== undefined && { gst:     gst.trim()     }),
      ...(taxRate !== undefined && { taxRate: Number(taxRate) }),
    },
    select: sel,
  });
  res.json(updated);
});

router.delete("/:id", async (req, res) => {
  const shop = await prisma.shop.findFirst({ where: { id: req.params.id, ownerId: req.auth.sub } });
  if (!shop) return res.status(404).json({ error: "Shop not found" });
  await prisma.shop.delete({ where: { id: shop.id } });
  res.json({ ok: true });
});

router.post("/:id/assign-manager", async (req, res) => {
  const [shop, manager] = await Promise.all([
    prisma.shop.findFirst({ where: { id: req.params.id, ownerId: req.auth.sub } }),
    prisma.manager.findFirst({ where: { id: req.body?.managerId, ownerId: req.auth.sub } }),
  ]);
  if (!shop)    return res.status(404).json({ error: "Shop not found" });
  if (!manager) return res.status(404).json({ error: "Manager not found" });
  await prisma.managerShop.upsert({
    where: { managerId_shopId: { managerId: manager.id, shopId: shop.id } },
    create: { managerId: manager.id, shopId: shop.id },
    update: {},
  });
  res.json({ ok: true });
});

router.post("/:id/remove-manager", async (req, res) => {
  const { managerId } = req.body ?? {};
  await prisma.managerShop.deleteMany({ where: { managerId, shopId: req.params.id } });
  res.json({ ok: true });
});

module.exports = router;
