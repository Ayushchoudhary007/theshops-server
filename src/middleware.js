// src/middleware.js

const jwt    = require("jsonwebtoken");
const prisma = require("./db");
// Load .env only in local dev — Railway injects vars directly
if (process.env.NODE_ENV !== "production") require("dotenv").config();

const JWT_SECRET = process.env.JWT_SECRET ?? "dev_secret_change_me";

function authenticate(req, res, next) {
  const header = req.headers.authorization ?? "";
  if (!header.startsWith("Bearer "))
    return res.status(401).json({ error: "Missing or malformed Authorization header" });
  try {
    req.auth = jwt.verify(header.slice(7), JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}

function requireOwner(req, res, next) {
  if (req.auth?.role !== "owner")
    return res.status(403).json({ error: "Owner access required" });
  next();
}

function requireManagerOrOwner(req, res, next) {
  const role = req.auth?.role;
  if (role !== "owner" && role !== "manager")
    return res.status(403).json({ error: "Manager or owner access required" });
  next();
}

function hasPermission(req, permission) {
  if (req.auth?.role === "owner") return true;
  return (req.auth?.permissions ?? []).includes(permission);
}

async function loadUser(req, res, next) {
  const { sub, role } = req.auth ?? {};
  if (!sub || !role) return res.status(401).json({ error: "Invalid token payload" });

  let row;
  if (role === "owner")   row = await prisma.owner.findUnique({ where: { id: sub } });
  else if (role === "manager") row = await prisma.manager.findUnique({ where: { id: sub } });
  else                    row = await prisma.staff.findUnique({ where: { id: sub } });

  if (!row) return res.status(401).json({ error: "User not found" });
  if (role !== "owner" && !row.active)
    return res.status(403).json({ error: "Account deactivated" });

  req.dbUser = row;
  next();
}

module.exports = { authenticate, requireOwner, requireManagerOrOwner, hasPermission, loadUser };
