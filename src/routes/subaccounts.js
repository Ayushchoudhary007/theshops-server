// src/routes/subaccounts.js — Manager + Staff CRUD

const router  = require("express").Router();
const bcrypt  = require("bcryptjs");
const prisma  = require("../db");
const { authenticate, requireOwner, hasPermission } = require("../middleware");
const { managerAuthResponse, staffAuthResponse }     = require("../token");
const { validatePermissions, MANAGER_DEFAULT_PERMISSIONS, STAFF_DEFAULT_PERMISSIONS } = require("../permissions");
// Load .env only in local dev — Railway injects vars directly
if (process.env.NODE_ENV !== "production") require("dotenv").config();

const BCRYPT_ROUNDS = parseInt(process.env.BCRYPT_ROUNDS ?? "10", 10);
router.use(authenticate);

function getOwnerId(req) {
  return req.auth.role === "owner" ? req.auth.sub : req.auth.ownerId;
}
function managerHasShopAccess(req, shopId) {
  if (req.auth.role === "owner") return true;
  return (req.auth.shopIds ?? []).includes(shopId);
}

// ── Check email uniqueness across all tables ──────────────────
async function emailInUse(email) {
  const [o, m, s] = await Promise.all([
    prisma.owner.findUnique({ where: { email }, select: { id: true } }),
    prisma.manager.findUnique({ where: { email }, select: { id: true } }),
    prisma.staff.findUnique({ where: { email }, select: { id: true } }),
  ]);
  return !!(o || m || s);
}

// ════════════════════════════════════════════════════════════════
//  MANAGERS
// ════════════════════════════════════════════════════════════════

router.post("/managers", requireOwner, async (req, res) => {
  const { name, email, password, shopIds, permissions: rawPerms } = req.body ?? {};
  if (!name?.trim())  return res.status(400).json({ error: "Name is required" });
  if (!email?.trim()) return res.status(400).json({ error: "Email is required" });
  if (!password)      return res.status(400).json({ error: "Password is required" });
  if (!Array.isArray(shopIds) || !shopIds.length)
    return res.status(400).json({ error: "At least one shopId is required" });

  const permissions = rawPerms ?? [...MANAGER_DEFAULT_PERMISSIONS];
  const { valid, invalid } = validatePermissions(permissions, "owner");
  if (!valid) return res.status(400).json({ error: `Invalid permissions: ${invalid.join(", ")}` });

  if (await emailInUse(email.toLowerCase()))
    return res.status(409).json({ error: "Email already in use" });

  try {
    const hash    = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const manager = await prisma.$transaction(async (tx) => {
      const m = await tx.manager.create({
        data: { name: name.trim(), email: email.trim().toLowerCase(), password: hash, ownerId: req.auth.sub, permissions },
      });
      await tx.managerShop.createMany({
        data: shopIds.map(sid => ({ managerId: m.id, shopId: sid })),
        skipDuplicates: true,
      });
      return m;
    });
    return res.status(201).json(await managerAuthResponse(manager));
  } catch (e) {
    console.error("[create manager]", e);
    return res.status(500).json({ error: "Failed to create manager" });
  }
});

router.get("/managers", requireOwner, async (req, res) => {
  const { shopId } = req.query;
  const where = shopId
    ? { ownerId: req.auth.sub, managerShops: { some: { shopId } } }
    : { ownerId: req.auth.sub };
  const managers = await prisma.manager.findMany({ where, include: { managerShops: { select: { shopId: true } } } });
  res.json(managers.map(m => ({
    id: m.id, name: m.name, email: m.email,
    shopIds: m.managerShops.map(ms => ms.shopId),
    permissions: m.permissions, active: m.active, createdAt: m.createdAt,
  })));
});

router.get("/managers/:id", requireOwner, async (req, res) => {
  const m = await prisma.manager.findFirst({
    where: { id: req.params.id, ownerId: req.auth.sub },
    include: { managerShops: { select: { shopId: true } } },
  });
  if (!m) return res.status(404).json({ error: "Manager not found" });
  res.json({ id: m.id, name: m.name, email: m.email, shopIds: m.managerShops.map(ms => ms.shopId), permissions: m.permissions, active: m.active, createdAt: m.createdAt });
});

router.patch("/managers/:id", requireOwner, async (req, res) => {
  const m = await prisma.manager.findFirst({ where: { id: req.params.id, ownerId: req.auth.sub } });
  if (!m) return res.status(404).json({ error: "Manager not found" });
  const { name, shopIds } = req.body ?? {};
  await prisma.$transaction(async (tx) => {
    if (name?.trim()) await tx.manager.update({ where: { id: m.id }, data: { name: name.trim() } });
    if (Array.isArray(shopIds)) {
      await tx.managerShop.deleteMany({ where: { managerId: m.id } });
      await tx.managerShop.createMany({ data: shopIds.map(sid => ({ managerId: m.id, shopId: sid })), skipDuplicates: true });
    }
  });
  const updated = await prisma.manager.findUnique({ where: { id: m.id }, include: { managerShops: { select: { shopId: true } } } });
  res.json({ id: updated.id, name: updated.name, email: updated.email, shopIds: updated.managerShops.map(ms => ms.shopId), permissions: updated.permissions, active: updated.active });
});

router.post("/managers/:id/deactivate", requireOwner, async (req, res) => {
  const r = await prisma.manager.updateMany({ where: { id: req.params.id, ownerId: req.auth.sub }, data: { active: false } });
  if (!r.count) return res.status(404).json({ error: "Manager not found" });
  res.json({ ok: true });
});

router.post("/managers/:id/reactivate", requireOwner, async (req, res) => {
  const r = await prisma.manager.updateMany({ where: { id: req.params.id, ownerId: req.auth.sub }, data: { active: true } });
  if (!r.count) return res.status(404).json({ error: "Manager not found" });
  res.json({ ok: true });
});

router.put("/managers/:id/permissions", requireOwner, async (req, res) => {
  const { permissions } = req.body ?? {};
  const { valid, invalid } = validatePermissions(permissions, "owner");
  if (!valid) return res.status(400).json({ error: `Invalid permissions: ${invalid.join(", ")}` });
  const r = await prisma.manager.updateMany({ where: { id: req.params.id, ownerId: req.auth.sub }, data: { permissions } });
  if (!r.count) return res.status(404).json({ error: "Manager not found" });
  res.json({ ok: true });
});

router.post("/managers/:id/permissions/grant", requireOwner, async (req, res) => {
  const m = await prisma.manager.findFirst({ where: { id: req.params.id, ownerId: req.auth.sub } });
  if (!m) return res.status(404).json({ error: "Manager not found" });
  const toGrant = req.body?.permissions ?? [];
  const { valid, invalid } = validatePermissions(toGrant, "owner");
  if (!valid) return res.status(400).json({ error: `Invalid: ${invalid.join(", ")}` });
  const merged = [...new Set([...m.permissions, ...toGrant])];
  await prisma.manager.update({ where: { id: m.id }, data: { permissions: merged } });
  res.json({ ok: true, permissions: merged });
});

router.post("/managers/:id/permissions/revoke", requireOwner, async (req, res) => {
  const m = await prisma.manager.findFirst({ where: { id: req.params.id, ownerId: req.auth.sub } });
  if (!m) return res.status(404).json({ error: "Manager not found" });
  const toRevoke = new Set(req.body?.permissions ?? []);
  const updated  = m.permissions.filter(p => !toRevoke.has(p));
  await prisma.manager.update({ where: { id: m.id }, data: { permissions: updated } });
  res.json({ ok: true, permissions: updated });
});

router.post("/managers/:id/reset-password", requireOwner, async (req, res) => {
  const { newPassword } = req.body ?? {};
  if (!newPassword || newPassword.length < 6)
    return res.status(400).json({ error: "Password must be at least 6 characters" });
  const hash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  const r = await prisma.manager.updateMany({ where: { id: req.params.id, ownerId: req.auth.sub }, data: { password: hash } });
  if (!r.count) return res.status(404).json({ error: "Manager not found" });
  res.json({ ok: true });
});

// ════════════════════════════════════════════════════════════════
//  STAFF
// ════════════════════════════════════════════════════════════════

router.post("/staff", async (req, res) => {
  if (req.auth.role !== "owner" && !hasPermission(req, "staff:create"))
    return res.status(403).json({ error: "Permission denied: staff:create required" });
  const { name, email, password, shopId, permissions: rawPerms } = req.body ?? {};
  if (!name?.trim())  return res.status(400).json({ error: "Name is required" });
  if (!email?.trim()) return res.status(400).json({ error: "Email is required" });
  if (!password)      return res.status(400).json({ error: "Password is required" });
  if (!shopId)        return res.status(400).json({ error: "shopId is required" });
  if (!managerHasShopAccess(req, shopId))
    return res.status(403).json({ error: "You don't have access to that shop" });

  const permissions = rawPerms ?? [...STAFF_DEFAULT_PERMISSIONS];
  const { valid, invalid } = validatePermissions(permissions, req.auth.role);
  if (!valid) return res.status(400).json({ error: `Invalid permissions: ${invalid.join(", ")}` });
  if (await emailInUse(email.toLowerCase()))
    return res.status(409).json({ error: "Email already in use" });

  try {
    const hash  = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const staff = await prisma.staff.create({
      data: {
        name: name.trim(), email: email.trim().toLowerCase(), password: hash,
        ownerId: getOwnerId(req), shopId, createdBy: req.auth.sub, permissions,
      },
    });
    return res.status(201).json(await staffAuthResponse(staff));
  } catch (e) {
    console.error("[create staff]", e);
    return res.status(500).json({ error: "Failed to create staff" });
  }
});

router.get("/staff", async (req, res) => {
  const { shopId } = req.query;
  if (!shopId) return res.status(400).json({ error: "shopId query param is required" });
  if (!managerHasShopAccess(req, shopId)) return res.status(403).json({ error: "No access to that shop" });
  const list = await prisma.staff.findMany({ where: { ownerId: getOwnerId(req), shopId } });
  res.json(list.map(s => ({ id: s.id, name: s.name, email: s.email, shopId: s.shopId, permissions: s.permissions, active: s.active, createdAt: s.createdAt })));
});

router.get("/staff/:id", async (req, res) => {
  const s = await prisma.staff.findFirst({ where: { id: req.params.id, ownerId: getOwnerId(req) } });
  if (!s) return res.status(404).json({ error: "Staff not found" });
  if (!managerHasShopAccess(req, s.shopId)) return res.status(403).json({ error: "No access" });
  res.json({ id: s.id, name: s.name, email: s.email, shopId: s.shopId, permissions: s.permissions, active: s.active, createdAt: s.createdAt });
});

router.patch("/staff/:id", async (req, res) => {
  if (req.auth.role !== "owner" && !hasPermission(req, "staff:edit"))
    return res.status(403).json({ error: "Permission denied: staff:edit required" });
  const s = await prisma.staff.findFirst({ where: { id: req.params.id, ownerId: getOwnerId(req) } });
  if (!s) return res.status(404).json({ error: "Staff not found" });
  if (!managerHasShopAccess(req, s.shopId)) return res.status(403).json({ error: "No access" });
  const { name } = req.body ?? {};
  const updated = await prisma.staff.update({ where: { id: s.id }, data: { ...(name?.trim() && { name: name.trim() }) } });
  res.json({ id: updated.id, name: updated.name, email: updated.email, shopId: updated.shopId, permissions: updated.permissions, active: updated.active });
});

router.post("/staff/:id/deactivate", async (req, res) => {
  if (req.auth.role !== "owner" && !hasPermission(req, "staff:deactivate"))
    return res.status(403).json({ error: "Permission denied: staff:deactivate required" });
  const r = await prisma.staff.updateMany({ where: { id: req.params.id, ownerId: getOwnerId(req) }, data: { active: false } });
  if (!r.count) return res.status(404).json({ error: "Staff not found" });
  res.json({ ok: true });
});

router.post("/staff/:id/reactivate", async (req, res) => {
  if (req.auth.role !== "owner" && !hasPermission(req, "staff:deactivate"))
    return res.status(403).json({ error: "Permission denied" });
  const r = await prisma.staff.updateMany({ where: { id: req.params.id, ownerId: getOwnerId(req) }, data: { active: true } });
  if (!r.count) return res.status(404).json({ error: "Staff not found" });
  res.json({ ok: true });
});

router.put("/staff/:id/permissions", async (req, res) => {
  if (req.auth.role !== "owner" && !hasPermission(req, "staff:permissions"))
    return res.status(403).json({ error: "Permission denied: staff:permissions required" });
  const s = await prisma.staff.findFirst({ where: { id: req.params.id, ownerId: getOwnerId(req) } });
  if (!s) return res.status(404).json({ error: "Staff not found" });
  const { permissions } = req.body ?? {};
  const { valid, invalid } = validatePermissions(permissions, req.auth.role);
  if (!valid) return res.status(400).json({ error: `Invalid: ${invalid.join(", ")}` });
  await prisma.staff.update({ where: { id: s.id }, data: { permissions } });
  res.json({ ok: true });
});

router.post("/staff/:id/permissions/grant", async (req, res) => {
  if (req.auth.role !== "owner" && !hasPermission(req, "staff:permissions"))
    return res.status(403).json({ error: "Permission denied" });
  const s = await prisma.staff.findFirst({ where: { id: req.params.id, ownerId: getOwnerId(req) } });
  if (!s) return res.status(404).json({ error: "Staff not found" });
  const toGrant = req.body?.permissions ?? [];
  const { valid, invalid } = validatePermissions(toGrant, req.auth.role);
  if (!valid) return res.status(400).json({ error: `Invalid: ${invalid.join(", ")}` });
  const merged = [...new Set([...s.permissions, ...toGrant])];
  await prisma.staff.update({ where: { id: s.id }, data: { permissions: merged } });
  res.json({ ok: true, permissions: merged });
});

router.post("/staff/:id/permissions/revoke", async (req, res) => {
  if (req.auth.role !== "owner" && !hasPermission(req, "staff:permissions"))
    return res.status(403).json({ error: "Permission denied" });
  const s = await prisma.staff.findFirst({ where: { id: req.params.id, ownerId: getOwnerId(req) } });
  if (!s) return res.status(404).json({ error: "Staff not found" });
  const toRevoke = new Set(req.body?.permissions ?? []);
  const updated  = s.permissions.filter(p => !toRevoke.has(p));
  await prisma.staff.update({ where: { id: s.id }, data: { permissions: updated } });
  res.json({ ok: true, permissions: updated });
});

router.post("/staff/:id/reset-password", async (req, res) => {
  if (req.auth.role !== "owner" && !hasPermission(req, "staff:edit"))
    return res.status(403).json({ error: "Permission denied" });
  const { newPassword } = req.body ?? {};
  if (!newPassword || newPassword.length < 6)
    return res.status(400).json({ error: "Password must be at least 6 characters" });
  const hash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  const r = await prisma.staff.updateMany({ where: { id: req.params.id, ownerId: getOwnerId(req) }, data: { password: hash } });
  if (!r.count) return res.status(404).json({ error: "Staff not found" });
  res.json({ ok: true });
});

module.exports = router;
