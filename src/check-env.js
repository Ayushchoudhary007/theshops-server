// src/check-env.js — runs before server starts, exits with clear message on misconfiguration

function checkEnv() {
  const errors = [];

  if (!process.env.DATABASE_URL) {
    errors.push(
      "DATABASE_URL is not set.\n" +
      "  Railway should auto-inject this from the PostgreSQL plugin.\n" +
      "  → Check: Railway project canvas → click your server service\n" +
      "    → Variables tab → look for DATABASE_URL in the list.\n" +
      "  → If missing: click the Postgres tile → Connect tab → copy\n" +
      "    the connection string → paste it as DATABASE_URL in your\n" +
      "    server service Variables tab manually."
    );
  } else if (
    process.env.DATABASE_URL.includes("localhost") ||
    process.env.DATABASE_URL.includes("127.0.0.1")
  ) {
    errors.push(
      "DATABASE_URL is pointing to localhost — this is your local .env value,\n" +
      "  NOT the Railway database. dotenv is overriding Railway's injected variable.\n\n" +
      "  IMMEDIATE FIX (no code change needed):\n" +
      "  1. Go to Railway → your server service tile → Variables tab\n" +
      "  2. Check if DATABASE_URL appears there as a shared variable\n" +
      "     from the Postgres plugin (it should show a lock icon)\n" +
      "  3. If it does appear there, this build is stale — click\n" +
      "     Deployments → Redeploy (this new build has the fix)\n" +
      "  4. If DATABASE_URL does NOT appear in Variables, go to the\n" +
      "     Postgres tile → Connect tab → copy the Internal URL\n" +
      "     and add it manually as DATABASE_URL in the server Variables."
    );
  }

  if (!process.env.JWT_SECRET) {
    errors.push(
      "JWT_SECRET is not set.\n" +
      "  → Railway: server service → Variables tab → add JWT_SECRET\n" +
      "  → Generate: node -e \"console.log(require('crypto').randomBytes(48).toString('hex'))\""
    );
  } else if (
    process.env.JWT_SECRET.length < 32 ||
    process.env.JWT_SECRET === "change_this_to_a_long_random_string_minimum_32_chars"
  ) {
    errors.push(
      "JWT_SECRET is too short or is the placeholder from .env.example.\n" +
      "  → Replace it with a real random secret (min 32 chars, ideally 96)."
    );
  }

  if (errors.length > 0) {
    console.error("\n╔══════════════════════════════════════════════════════╗");
    console.error("║     TheShop — Environment Configuration Error        ║");
    console.error("╚══════════════════════════════════════════════════════╝\n");
    errors.forEach((e, i) => console.error(`[${i + 1}] ${e}\n`));
    process.exit(1);
  }

  // Mask credentials in log output
  const maskedUrl = process.env.DATABASE_URL.replace(/:\/\/[^@]+@/, "://<credentials>@");
  console.log("[env] ✓ DATABASE_URL →", maskedUrl);
  console.log("[env] ✓ JWT_SECRET  →", "*".repeat(Math.min(process.env.JWT_SECRET.length, 16)) + "...");
  console.log("[env] ✓ NODE_ENV    →", process.env.NODE_ENV ?? "development");
}

module.exports = { checkEnv };
