// src/index.js — TheShop server v4 (PostgreSQL + Prisma)

require("dotenv").config();
const express = require("express");
const cors    = require("cors");

const authRoutes        = require("./routes/auth");
const subAccountRoutes  = require("./routes/subaccounts");
const shopRoutes        = require("./routes/shops");
const syncRoutes        = require("./routes/sync");
const reportsRoutes     = require("./routes/reports");
const settingsRoutes    = require("./routes/settings");

const app  = express();
const PORT = process.env.PORT ?? 4000;

// ── CORS ──────────────────────────────────────────────────────
const rawOrigin  = process.env.CORS_ORIGIN ?? "*";
const corsOrigin = rawOrigin === "*" ? "*" : rawOrigin.split(",").map(s => s.trim());

app.use(cors({
  origin: corsOrigin,
  methods: ["GET","POST","PUT","PATCH","DELETE","OPTIONS"],
  allowedHeaders: ["Content-Type","Authorization"],
}));

app.use(express.json({ limit: "2mb" }));

// ── Request logger (dev) ──────────────────────────────────────
if (process.env.NODE_ENV !== "production") {
  app.use((req, _res, next) => {
    console.log(`${new Date().toISOString().slice(11,19)} ${req.method.padEnd(6)} ${req.path}`);
    next();
  });
}

// ── Routes ────────────────────────────────────────────────────
app.use("/api",               authRoutes);
app.use("/api/sub-accounts",  subAccountRoutes);
app.use("/api/shops",         shopRoutes);
app.use("/api/sync",          syncRoutes);
app.use("/api/reports",       reportsRoutes);
app.use("/api/settings",      settingsRoutes);

// ── 404 ───────────────────────────────────────────────────────
app.use((_req, res) => res.status(404).json({ error: "Not found" }));

// ── Global error handler ──────────────────────────────────────
app.use((err, _req, res, _next) => {
  console.error("[error]", err?.message ?? err);
  res.status(500).json({ error: "Internal server error" });
});

// ── Start ─────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n🏪 TheShop server v4 · http://localhost:${PORT}`);
  console.log(`   DB    : PostgreSQL via Prisma`);
  console.log(`   CORS  : ${rawOrigin}`);
  console.log(`   Env   : ${process.env.NODE_ENV ?? "development"}\n`);
});

module.exports = app;
