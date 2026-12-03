import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, Role, AccountStatus } from "@prisma/client";
import bcrypt from "bcryptjs";

const demoAccounts = [
  { email: "admin@demo.digisathi.test", name: "Demo Admin", role: Role.ADMIN },
  {
    email: "employee@demo.digisathi.test",
    name: "Demo Employee",
    role: Role.EMPLOYEE,
  },
  {
    email: "partner@demo.digisathi.test",
    name: "Demo Partner",
    role: Role.PARTNER,
  },
];

async function main() {
  const connectionString = process.env.DATABASE_URL;
  const password = process.env.DEMO_PASSWORD;
  const passwordBytes = password ? Buffer.byteLength(password, "utf8") : 0;

  if (!connectionString) {
    throw new Error("Set DATABASE_URL before creating demo accounts.");
  }

  if (
    !password ||
    password === "set-a-local-demo-password-of-12-or-more-characters" ||
    password.length < 12 ||
    passwordBytes > 72
  ) {
    throw new Error(
      "Set DEMO_PASSWORD to a local-only password of 12–72 UTF-8 bytes before seeding.",
    );
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });
  const passwordHash = await bcrypt.hash(password, 12);

  try {
    for (const account of demoAccounts) {
      await prisma.user.upsert({
        where: { email: account.email },
        update: {
          name: account.name,
          passwordHash,
          role: account.role,
          status: AccountStatus.ACTIVE,
        },
        create: {
          ...account,
          passwordHash,
          status: AccountStatus.ACTIVE,
        },
      });
    }

    console.info("Created or updated three local-only DigiSathi demo accounts.");
  } finally {
    await prisma.$disconnect();
  }
}

main()
  .catch((error) => {
    console.error("Demo account seeding failed:", error);
    process.exitCode = 1;
  })
