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

    const [employee, partner] = await Promise.all([
      prisma.user.findUniqueOrThrow({
        where: { email: "employee@demo.digisathi.test" },
      }),
      prisma.user.findUniqueOrThrow({
        where: { email: "partner@demo.digisathi.test" },
      }),
    ]);

    await prisma.employeeProfile.upsert({
      where: { userId: employee.id },
      update: { department: "Partner Success" },
      create: { userId: employee.id, department: "Partner Success" },
    });
    await prisma.partnerProfile.upsert({
      where: { userId: partner.id },
      update: { businessName: "DigiSathi Demo Partner" },
      create: { userId: partner.id, businessName: "DigiSathi Demo Partner" },
    });
    await prisma.employeePartner.upsert({
      where: {
        employeeUserId_partnerUserId: {
          employeeUserId: employee.id,
          partnerUserId: partner.id,
        },
      },
      update: {},
      create: { employeeUserId: employee.id, partnerUserId: partner.id },
    });
    for (const setting of [
      { key: "demo_mode", value: "true" },
      { key: "commission_currency", value: "INR" },
      { key: "support_email", value: "support@demo.digisathi.test" },
    ]) {
      await prisma.platformSetting.upsert({
        where: { key: setting.key },
        update: { value: setting.value },
        create: setting,
      });
    }

    const card = await prisma.product.upsert({
      where: { id: "demo-product-card" },
      update: {
        name: "Demo Credit Card",
        category: "Credit cards",
        description: "Fictional product for local workflow testing.",
        commissionAmount: "500.00",
        active: true,
      },
      create: {
        id: "demo-product-card",
        name: "Demo Credit Card",
        category: "Credit cards",
        description: "Fictional product for local workflow testing.",
        commissionAmount: "500.00",
      },
    });
    const loan = await prisma.product.upsert({
      where: { id: "demo-product-loan" },
      update: {
        name: "Demo Personal Loan",
        category: "Personal loans",
        description: "Fictional product for local workflow testing.",
        commissionAmount: "750.00",
        active: true,
      },
      create: {
        id: "demo-product-loan",
        name: "Demo Personal Loan",
        category: "Personal loans",
        description: "Fictional product for local workflow testing.",
        commissionAmount: "750.00",
      },
    });
    await prisma.campaign.upsert({
      where: { id: "demo-campaign-referrals" },
      update: {
        name: "Demo Referral Drive",
        description: "Fictional campaign for local workflow testing.",
        status: "ACTIVE",
      },
      create: {
        id: "demo-campaign-referrals",
        name: "Demo Referral Drive",
        description: "Fictional campaign for local workflow testing.",
        status: "ACTIVE",
        products: {
          create: [
            { product: { connect: { id: card.id } } },
            { product: { connect: { id: loan.id } } },
          ],
        },
      },
    });

    const lead = await prisma.lead.upsert({
      where: { id: "demo-lead-001" },
      update: {
        partnerUserId: partner.id,
        assignedEmployeeId: employee.id,
        productId: card.id,
        customerLabel: "Demo referral 001",
        note: "Fictional referral; no customer contact or identity data.",
        status: "ASSIGNED",
      },
      create: {
        id: "demo-lead-001",
        partnerUserId: partner.id,
        assignedEmployeeId: employee.id,
        productId: card.id,
        customerLabel: "Demo referral 001",
        note: "Fictional referral; no customer contact or identity data.",
        status: "ASSIGNED",
      },
    });
    await prisma.referral.upsert({
      where: { leadId: lead.id },
      update: { partner: { connect: { id: partner.id } } },
      create: {
        lead: { connect: { id: lead.id } },
        partner: { connect: { id: partner.id } },
      },
    });
    const completedLead = await prisma.lead.upsert({
      where: { id: "demo-lead-002" },
      update: {
        partnerUserId: partner.id,
        assignedEmployeeId: employee.id,
        productId: loan.id,
        customerLabel: "Demo referral 002",
        note: "Fictional referral; no customer contact or identity data.",
        status: "COMPLETED",
      },
      create: {
        id: "demo-lead-002",
        partnerUserId: partner.id,
        assignedEmployeeId: employee.id,
        productId: loan.id,
        customerLabel: "Demo referral 002",
        note: "Fictional referral; no customer contact or identity data.",
        status: "COMPLETED",
      },
    });
    await prisma.referral.upsert({
      where: { leadId: completedLead.id },
      update: { partner: { connect: { id: partner.id } } },
      create: {
        lead: { connect: { id: completedLead.id } },
        partner: { connect: { id: partner.id } },
      },
    });
    await prisma.commission.upsert({
      where: { leadId: completedLead.id },
      update: {
        partnerUserId: partner.id,
        productId: loan.id,
        amount: loan.commissionAmount,
        status: "APPROVED",
      },
      create: {
        leadId: completedLead.id,
        partnerUserId: partner.id,
        productId: loan.id,
        amount: loan.commissionAmount,
        status: "APPROVED",
      },
    });
    const pendingCommissionLead = await prisma.lead.upsert({
      where: { id: "demo-lead-003" },
      update: {
        partnerUserId: partner.id,
        assignedEmployeeId: employee.id,
        productId: card.id,
        customerLabel: "Demo referral 003",
        note: "Fictional referral; no customer contact or identity data.",
        status: "COMPLETED",
      },
      create: {
        id: "demo-lead-003",
        partnerUserId: partner.id,
        assignedEmployeeId: employee.id,
        productId: card.id,
        customerLabel: "Demo referral 003",
        note: "Fictional referral; no customer contact or identity data.",
        status: "COMPLETED",
      },
    });
    await prisma.referral.upsert({
      where: { leadId: pendingCommissionLead.id },
      update: { partner: { connect: { id: partner.id } } },
      create: {
        lead: { connect: { id: pendingCommissionLead.id } },
        partner: { connect: { id: partner.id } },
      },
    });
    await prisma.commission.upsert({
      where: { leadId: pendingCommissionLead.id },
      update: {
        partnerUserId: partner.id,
        productId: card.id,
        amount: card.commissionAmount,
        status: "PENDING",
      },
      create: {
        leadId: pendingCommissionLead.id,
        partnerUserId: partner.id,
        productId: card.id,
        amount: card.commissionAmount,
        status: "PENDING",
      },
    });
    await prisma.followUp.upsert({
      where: { id: "demo-followup-001" },
      update: {
        leadId: lead.id,
        employeeId: employee.id,
        note: "Information shared",
      },
      create: {
        id: "demo-followup-001",
        leadId: lead.id,
        employeeId: employee.id,
        note: "Information shared",
      },
    });
    await prisma.payoutRequest.upsert({
      where: { id: "demo-payout-001" },
      update: {
        partnerUserId: partner.id,
        amount: "100.00",
        status: "PENDING",
        demoNotice: "DEMO ONLY — no money is transferred.",
      },
      create: {
        id: "demo-payout-001",
        partnerUserId: partner.id,
        amount: "100.00",
        status: "PENDING",
        demoNotice: "DEMO ONLY — no money is transferred.",
      },
    });

    console.info(
      "Created or updated local DigiSathi demo accounts and fictional workflow records.",
    );
  } finally {
    await prisma.$disconnect();
  }
}

main()
  .catch((error) => {
    console.error("Demo account seeding failed:", error);
    process.exitCode = 1;
  })
