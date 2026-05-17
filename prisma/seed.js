// prisma/seed.js — optional dev seed
// Run: npm run db:seed

const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcryptjs");
const prisma = new PrismaClient();

async function main() {
  const hash = await bcrypt.hash("password123", 10);

  const owner = await prisma.owner.upsert({
    where:  { email: "owner@theshop.dev" },
    update: {},
    create: { name: "Demo Owner", email: "owner@theshop.dev", password: hash },
  });

  const shop = await prisma.shop.upsert({
    where:  { id: "seed-shop-001" },
    update: {},
    create: {
      id: "seed-shop-001", name: "Demo Shop", ownerId: owner.id,
      address: "123 Main Street", gst: "22AAAAA0000A1Z5", taxRate: 18,
    },
  });

  console.log("✓ Seed complete");
  console.log("  Owner  :", owner.email, "/ password123");
  console.log("  Shop   :", shop.name, "(id:", shop.id + ")");
}

main()
  .catch(e => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
