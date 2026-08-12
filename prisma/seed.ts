import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

/**
 * Non-interactive alternative to the /setup screen, for provisioning a
 * deployment from CI. Most customers should use /setup instead — it needs no
 * terminal and no credentials in environment variables.
 */
const adapter = new PrismaPg(process.env.DATABASE_URL ?? "");
const prisma = new PrismaClient({ adapter });

const MIN_PASSWORD_LENGTH = 12;

async function main() {
  const name = process.env.SEED_ADMIN_NAME ?? "Admin";
  const email = (process.env.SEED_ADMIN_EMAIL ?? "").trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD ?? "";
  const companyName = process.env.SEED_COMPANY_NAME ?? "";

  if (!email || !password) {
    throw new Error(
      "Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD before seeding. " +
        "There is deliberately no default password."
    );
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`SEED_ADMIN_PASSWORD must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  }

  if (await prisma.user.findUnique({ where: { email } })) {
    console.log(`Admin user already exists: ${email}`);
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const admin = await prisma.user.create({
    data: { name, email, passwordHash, role: "ADMIN" },
  });
  console.log(`Seeded admin user: ${admin.email}`);

  if (companyName && (await prisma.company.count()) === 0) {
    const company = await prisma.company.create({ data: { name: companyName } });
    await prisma.companyMember.create({
      data: { userId: admin.id, companyId: company.id },
    });
    console.log(`Seeded company: ${company.name}`);
  }
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
