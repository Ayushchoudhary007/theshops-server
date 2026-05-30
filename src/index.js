// src/index.js — TheShop server v4 (PostgreSQL + Prisma)

// Load .env only in local dev — Railway injects vars directly
if (process.env.NODE_ENV !== "production") require("dotenv").config();

// ── Env check first ───────────────────────────────────────────
const { checkEnv } = require("./check-env");
checkEnv();

const express = require("express");
const cors    = require("cors");

const authRoutes       = require("./routes/auth");
const subAccountRoutes = require("./routes/subaccounts");
const shopRoutes       = require("./routes/shops");
const syncRoutes       = require("./routes/sync");
const reportsRoutes    = require("./routes/reports");
const settingsRoutes   = require("./routes/settings");

const app  = express();
const PORT = process.env.PORT ?? 4000;

// ── CORS ──────────────────────────────────────────────────────
//
// CORS_ORIGIN supports three formats:
//   *                          → allow all (dev only)
//   https://myapp.vercel.app  → exact match
//   *.vercel.app               → wildcard subdomain (covers preview deploys)
//
// Multiple values comma-separated:
//   https://myapp.vercel.app,*.vercel.app,capacitor://localhost,https://localhost
//
// Wildcard entries (starting with *.) are converted to regex patterns
// so every Vercel preview deploy URL is automatically allowed.

const rawOrigin = process.env.CORS_ORIGIN ?? "*";

function buildOriginMatcher(raw) {
  if (raw === "*") return "*";

  const entries = raw.split(",").map(s => s.trim()).filter(Boolean);

  const exact   = [];
  const regexes = [];

  for (const entry of entries) {
    if (entry.startsWith("*.")) {
      // e.g. *.vercel.app → allows foo.vercel.app, bar-hash.vercel.app, etc.
      const escaped = entry.slice(2).replace(/\./g, "\\.");
      regexes.push(new RegExp(`^https?:\\/\\/[^/]+\\.${escaped}$`));
    } else {
      exact.push(entry);
    }
  }

  if (regexes.length === 0) return exact; // simple array — cors handles it

  // Return a function — cors calls it with (origin, callback)
  return function (origin, callback) {
    // Allow requests with no origin (mobile apps, curl, server-to-server)
    if (!origin) return callback(null, true);

    // Check exact list
    if (exact.includes(origin)) return callback(null, true);

    // Check wildcard regexes
    for (const re of regexes) {
      if (re.test(origin)) return callback(null, true);
    }

    callback(new Error(`CORS: origin '${origin}' not allowed`));
  };
}

const corsOrigin = buildOriginMatcher(rawOrigin);

app.use(cors({
  origin:               corsOrigin,
  methods:              ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders:       ["Content-Type", "Authorization"],
  credentials:          false,
  preflightContinue:    false,
  optionsSuccessStatus: 204,
}));

// Explicitly handle OPTIONS preflight for all routes
app.options("*", cors({
  origin:               corsOrigin,
  methods:              ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders:       ["Content-Type", "Authorization"],
  optionsSuccessStatus: 204,
}));

app.use(express.json({ limit: "2mb" }));

// ── Request logger (dev only) ─────────────────────────────────
if (process.env.NODE_ENV !== "production") {
  app.use((req, _res, next) => {
    console.log(`${new Date().toISOString().slice(11,19)} ${req.method.padEnd(6)} ${req.path}`);
    next();
  });
}

// ── Routes ────────────────────────────────────────────────────
app.use("/api",              authRoutes);
app.use("/api/sub-accounts", subAccountRoutes);
app.use("/api/shops",        shopRoutes);
app.use("/api/sync",         syncRoutes);
app.use("/api/reports",      reportsRoutes);
app.use("/api/settings",     settingsRoutes);

// ── 404 ───────────────────────────────────────────────────────
app.use((_req, res) => res.status(404).json({ error: "Not found" }));

// ── Global error handler ──────────────────────────────────────
app.use((err, _req, res, _next) => {
  // Don't leak CORS errors — just return 403
  if (err.message?.startsWith("CORS:")) {
    return res.status(403).json({ error: err.message });
  }
  console.error("[error]", err?.message ?? err);
  res.status(500).json({ error: "Internal server error" });
});

// ── Start ─────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n🏪 TheShop server v4 · http://0.0.0.0:${PORT}`);
  console.log(`   DB    : ${process.env.DATABASE_URL?.replace(/\/\/.*@/, "//<credentials>@")}`);
  console.log(`   CORS  : ${rawOrigin}`);
  console.log(`   Env   : ${process.env.NODE_ENV ?? "development"}\n`);
});

module.exports = app;
