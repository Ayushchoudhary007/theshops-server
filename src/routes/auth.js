// src/routes/auth.js
//   GET  /api/ping
//   POST /api/auth/register/owner
//   POST /api/auth/login
//   GET  /api/auth/session

const router = require("express").Router();
const bcrypt = require("bcryptjs");
const prisma = require("../db");
const { authenticate, loadUser } = require("../middleware");
const { ownerAuthResponse, managerAuthResponse, staffAuthResponse } = require("../token");
// Load .env only in local dev — Railway injects vars directly
if (process.env.NODE_ENV !== "production") require("dotenv").config();

const BCRYPT_ROUNDS = parseInt(process.env.BCRYPT_ROUNDS ?? "10", 10);
const VERSION = "4.0.0";

router.get("/ping", (_req, res) => res.json({ ok: true, version: VERSION }));

// ── POST /api/auth/register/owner ─────────────────────────────
router.post("/auth/register/owner", async (req, res) => {
  const { name, email, password, shopName } = req.body ?? {};
  if (!name?.trim())     return res.status(400).json({ error: "Name is required" });
  if (!email?.trim())    return res.status(400).json({ error: "Email is required" });
  if (!password)         return res.status(400).json({ error: "Password is required" });
  if (!shopName?.trim()) return res.status(400).json({ error: "Shop name is required" });
  if (password.length < 8) return res.status(400).json({ error: "Password must be at least 8 characters" });

  try {
    const hash  = await bcrypt.hash(password, BCRYPT_ROUNDS);
    // Use a transaction to create owner + first shop atomically
    const owner = await prisma.$transaction(async (tx) => {
      const o = await tx.owner.create({
        data: { name: name.trim(), email: email.trim().toLowerCase(), password: hash },
      });
      await tx.shop.create({
        data: { name: shopName.trim(), ownerId: o.id },
      });
      return o;
    });
    return res.status(201).json(await ownerAuthResponse(owner));
  } catch (e) {
    if (e.code === "P2002") return res.status(409).json({ error: "An account with this email already exists" });
    console.error("[register/owner]", e);
    return res.status(500).json({ error: "Registration failed" });
  }
});

// ── POST /api/auth/login ──────────────────────────────────────
router.post("/auth/login", async (req, res) => {
  const { email, password } = req.body ?? {};
  if (!email?.trim()) return res.status(400).json({ error: "Email is required" });
  if (!password)      return res.status(400).json({ error: "Password is required" });

  const e = email.trim().toLowerCase();
  try {
    const owner = await prisma.owner.findUnique({ where: { email: e } });
    if (owner) {
      if (!await bcrypt.compare(password, owner.password))
        return res.status(401).json({ error: "Incorrect password" });
      return res.json(await ownerAuthResponse(owner));
    }

    const manager = await prisma.manager.findUnique({ where: { email: e } });
    if (manager) {
      if (!manager.active) return res.status(403).json({ error: "Account deactivated. Contact your owner." });
      if (!await bcrypt.compare(password, manager.password))
        return res.status(401).json({ error: "Incorrect password" });
      return res.json(await managerAuthResponse(manager));
    }

    const staff = await prisma.staff.findUnique({ where: { email: e } });
    if (staff) {
      if (!staff.active) return res.status(403).json({ error: "Account deactivated. Contact your manager." });
      if (!await bcrypt.compare(password, staff.password))
        return res.status(401).json({ error: "Incorrect password" });
      return res.json(await staffAuthResponse(staff));
    }

    return res.status(401).json({ error: "No account found with this email address" });
  } catch (e) {
    console.error("[login]", e);
    return res.status(500).json({ error: "Login failed" });
  }
});

// ── GET /api/auth/session ─────────────────────────────────────
router.get("/auth/session", authenticate, loadUser, async (req, res) => {
  try {
    const { role } = req.auth;
    if (role === "owner")   return res.json(await ownerAuthResponse(req.dbUser));
    if (role === "manager") return res.json(await managerAuthResponse(req.dbUser));
    return res.json(await staffAuthResponse(req.dbUser));
  } catch (e) {
    console.error("[session]", e);
    return res.status(500).json({ error: "Session refresh failed" });
  }
});

module.exports = router;
