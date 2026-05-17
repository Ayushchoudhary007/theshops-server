// src/permissions.js — mirrors auth.permissions.ts on the client

const ALL_PERMISSIONS = [
  "pos:use","pos:discount","pos:refund","pos:void",
  "inventory:view","inventory:create","inventory:edit","inventory:delete",
  "orders:view","orders:create","orders:edit","orders:cancel",
  "customers:view","customers:create","customers:edit","customers:delete",
  "reports:view","reports:export","reports:financial",
  "staff:view","staff:create","staff:edit","staff:deactivate","staff:permissions",
  "managers:view","managers:create","managers:edit","managers:deactivate","managers:permissions",
  "settings:view","settings:edit","settings:integrations",
  "finance:view","finance:edit","finance:payroll",
  "shop:create","shop:edit","shop:delete","shop:assign_manager",
];

const OWNER_PERMISSIONS = [...ALL_PERMISSIONS];

const MANAGER_DEFAULT_PERMISSIONS = [
  "pos:use","pos:discount","pos:refund",
  "inventory:view","inventory:create","inventory:edit",
  "orders:view","orders:create","orders:edit","orders:cancel",
  "customers:view","customers:create","customers:edit",
  "reports:view","reports:export",
  "staff:view","staff:create","staff:edit","staff:deactivate",
  "settings:view",
  "finance:view",
];

const STAFF_DEFAULT_PERMISSIONS = [
  "pos:use",
  "inventory:view",
  "orders:view","orders:create",
  "customers:view","customers:create",
];

const OWNER_ONLY_PERMISSIONS = [
  "managers:view","managers:create","managers:edit","managers:deactivate","managers:permissions",
  "shop:create","shop:edit","shop:delete","shop:assign_manager",
  "finance:payroll",
];

function validatePermissions(proposed, granterRole) {
  if (!Array.isArray(proposed)) return { valid: false, invalid: ["(not an array)"] };
  const unknown = proposed.filter(p => !ALL_PERMISSIONS.includes(p));
  if (unknown.length) return { valid: false, invalid: unknown };
  if (granterRole !== "owner") {
    const overreach = proposed.filter(p => OWNER_ONLY_PERMISSIONS.includes(p));
    if (overreach.length) return { valid: false, invalid: overreach };
  }
  return { valid: true, invalid: [] };
}

function defaultPermissionsFor(role) {
  if (role === "owner")   return [...OWNER_PERMISSIONS];
  if (role === "manager") return [...MANAGER_DEFAULT_PERMISSIONS];
  return [...STAFF_DEFAULT_PERMISSIONS];
}

module.exports = {
  ALL_PERMISSIONS, OWNER_PERMISSIONS,
  MANAGER_DEFAULT_PERMISSIONS, STAFF_DEFAULT_PERMISSIONS,
  OWNER_ONLY_PERMISSIONS, validatePermissions, defaultPermissionsFor,
};
