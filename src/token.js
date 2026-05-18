// src/token.js — JWT helpers + standard auth response shapes

const jwt    = require("jsonwebtoken");
const prisma = require("./db");
// Load .env only in local dev — Railway injects vars directly
if (process.env.NODE_ENV !== "production") require("dotenv").config();

const JWT_SECRET = process.env.JWT_SECRET ?? "dev_secret_change_me";
const JWT_EXPIRY = process.env.JWT_EXPIRY  ?? "30d";

function signToken(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRY });
}

async function ownerAuthResponse(owner) {
  const { OWNER_PERMISSIONS } = require("./permissions");
  const shops = await prisma.shop.findMany({
    where: { ownerId: owner.id },
    select: { id: true, name: true, ownerId: true, address: true, gst: true, taxRate: true },
  });
  return {
    token: signToken({ sub: owner.id, role: "owner", email: owner.email }),
    user: {
      id: owner.id, name: owner.name, email: owner.email,
      role: "owner", permissions: OWNER_PERMISSIONS, shops,
    },
  };
}

async function managerAuthResponse(manager) {
  const shopLinks = await prisma.managerShop.findMany({
    where: { managerId: manager.id },
    select: { shopId: true },
  });
  const shopIds    = shopLinks.map(l => l.shopId);
  const primaryShop = shopIds.length
    ? await prisma.shop.findUnique({ where: { id: shopIds[0] }, select: { name: true } })
    : null;

  return {
    token: signToken({
      sub: manager.id, role: "manager", email: manager.email,
      ownerId: manager.ownerId, shopIds, permissions: manager.permissions,
    }),
    user: {
      id: manager.id, name: manager.name, email: manager.email,
      role: "manager", ownerId: manager.ownerId,
      shopId: shopIds[0] ?? null, shopIds,
      shopName: primaryShop?.name ?? null,
      permissions: manager.permissions,
    },
  };
}

async function staffAuthResponse(staff) {
  const shop = await prisma.shop.findUnique({
    where: { id: staff.shopId }, select: { name: true },
  });
  return {
    token: signToken({
      sub: staff.id, role: "staff", email: staff.email,
      ownerId: staff.ownerId, shopId: staff.shopId, permissions: staff.permissions,
    }),
    user: {
      id: staff.id, name: staff.name, email: staff.email,
      role: "staff", ownerId: staff.ownerId, shopId: staff.shopId,
      shopName: shop?.name ?? null, permissions: staff.permissions,
    },
  };
}

module.exports = { signToken, ownerAuthResponse, managerAuthResponse, staffAuthResponse };
