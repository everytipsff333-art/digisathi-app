"use server";

import { randomBytes } from "node:crypto";
import { hash } from "bcryptjs";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/permissions";
import { calculateDemoCommission, shouldCreateDemoCommission } from "@/lib/commission";
import { canEmployeeUpdateLeadStatus, canMovePayoutStatus } from "@/lib/workflows";

const employeePath = "/employee";
const partnerPath = "/partner";
const adminPath = "/admin";

function formString(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

function formRawString(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function finish(path: string, notice: string) {
  revalidatePath(path);
  redirect(`${path}?notice=${encodeURIComponent(notice)}`);
}

function fail(path: string, message: string): never {
  redirect(`${path}?error=${encodeURIComponent(message)}`);
}

async function writeAudit(
  tx: Prisma.TransactionClient,
  actorId: string,
  action: string,
  entity: string,
  entityId: string,
  metadata?: Prisma.InputJsonValue,
) {
  await tx.auditLog.create({
    data: { actorId, action, entity, entityId, metadata },
  });
}

const accountSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  password: z
    .string()
    .min(12)
    .refine((value) => Buffer.byteLength(value, "utf8") <= 72),
});

async function createManagedUser(formData: FormData, role: "EMPLOYEE" | "PARTNER") {
  const actor = await requireRole(["ADMIN"]);
  const parsed = accountSchema.safeParse({
    name: formString(formData, "name"),
    email: formString(formData, "email"),
    password: formRawString(formData, "password"),
  });

  if (!parsed.success) {
    fail(`${adminPath}/${role === "EMPLOYEE" ? "employees" : "partners"}`, "Check the name, email and temporary password (12–72 bytes).");
  }

  const path = `${adminPath}/${role === "EMPLOYEE" ? "employees" : "partners"}`;
  const existing = await prisma.user.findUnique({
    where: { email: parsed.data.email },
    select: { id: true },
  });
  if (existing) fail(path, "An account with that email already exists.");

  const passwordHash = await hash(parsed.data.password, 12);
  const id = randomBytes(16).toString("hex");
  try {
    await prisma.$transaction(async (tx) => {
      await tx.user.create({
        data: {
          id,
          name: parsed.data.name,
          email: parsed.data.email,
          passwordHash,
          role,
          ...(role === "EMPLOYEE"
            ? { employeeProfile: { create: {} } }
            : { partnerProfile: { create: {} } }),
        },
      });
      await writeAudit(tx, actor.id, "CREATE", "User", id, { role });
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      fail(path, "An account with that email already exists.");
    }
    throw error;
  }
  finish(path, `${role === "EMPLOYEE" ? "Employee" : "Partner"} account created.`);
}

export async function createEmployee(formData: FormData) {
  return createManagedUser(formData, "EMPLOYEE");
}

export async function createPartner(formData: FormData) {
  return createManagedUser(formData, "PARTNER");
}

export async function updateManagedUser(formData: FormData) {
  const actor = await requireRole(["ADMIN"]);
  const userId = formString(formData, "userId");
  const role = formString(formData, "role");
  const name = formString(formData, "name");
  const email = formString(formData, "email").toLowerCase();
  const businessName = formString(formData, "businessName");
  const department = formString(formData, "department");
  const path = role === "PARTNER" ? `${adminPath}/partners` : `${adminPath}/employees`;
  if (
    (role !== "PARTNER" && role !== "EMPLOYEE") ||
    name.length < 2 ||
    name.length > 100 ||
    !z.string().email().max(254).safeParse(email).success ||
    businessName.length > 120 ||
    department.length > 120
  ) {
    fail(path, "Enter a valid name, email and profile detail.");
  }
  const existing = await prisma.user.findFirst({
    where: { id: userId, role },
    select: { id: true },
  });
  if (!existing) fail(path, "Account not found.");
  try {
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: existing.id },
        data: { name, email },
      });
      if (role === "EMPLOYEE") {
        await tx.employeeProfile.upsert({
          where: { userId: existing.id },
          update: { department: department || null },
          create: { userId: existing.id, department: department || null },
        });
      } else {
        await tx.partnerProfile.upsert({
          where: { userId: existing.id },
          update: { businessName: businessName || null },
          create: { userId: existing.id, businessName: businessName || null },
        });
      }
      await writeAudit(tx, actor.id, "UPDATE", "User", existing.id, { role });
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      fail(path, "That email address is already in use.");
    }
    throw error;
  }
  finish(path, "Account details updated.");
}

export async function toggleUserStatus(formData: FormData) {
  const actor = await requireRole(["ADMIN"]);
  const userId = formString(formData, "userId");
  if (!userId) fail(`${adminPath}/employees`, "Choose a valid account.");
  const user = await prisma.user.findFirst({
    where: { id: userId, role: { in: ["EMPLOYEE", "PARTNER"] } },
    select: { id: true, status: true, role: true },
  });
  if (!user) fail(`${adminPath}/employees`, "Account not found.");
  const status = user.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { status } });
    await writeAudit(tx, actor.id, "UPDATE_STATUS", "User", user.id, { status });
  });
  revalidatePath(`${adminPath}/${user.role === "EMPLOYEE" ? "employees" : "partners"}`);
  redirect(`${adminPath}/${user.role === "EMPLOYEE" ? "employees" : "partners"}?notice=Account%20status%20updated.`);
}

export async function unassignPartner(formData: FormData) {
  const actor = await requireRole(["ADMIN"]);
  const employeeUserId = formString(formData, "employeeUserId");
  const partnerUserId = formString(formData, "partnerUserId");
  await prisma.$transaction(async (tx) => {
    const result = await tx.employeePartner.deleteMany({
      where: { employeeUserId, partnerUserId },
    });
    if (!result.count) fail(`${adminPath}/partners`, "Partner assignment not found.");
    await writeAudit(tx, actor.id, "UNASSIGN", "EmployeePartner", `${employeeUserId}:${partnerUserId}`);
  });
  finish(`${adminPath}/partners`, "Partner assignment removed.");
}

const productSchema = z.object({
  name: z.string().trim().min(2).max(100),
  category: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500),
  commissionAmount: z
    .string()
    .regex(/^\d{1,7}(\.\d{1,2})?$/)
    .transform(Number)
    .refine((value) => Number.isFinite(value) && value <= 1000000),
});

export async function createProduct(formData: FormData) {
  const actor = await requireRole(["ADMIN"]);
  const parsed = productSchema.safeParse({
    name: formString(formData, "name"),
    category: formString(formData, "category"),
    description: formString(formData, "description"),
    commissionAmount: formString(formData, "commissionAmount"),
  });
  if (!parsed.success) fail(`${adminPath}/products`, "Enter valid product details and a non-negative commission amount.");
  await prisma.$transaction(async (tx) => {
    const product = await tx.product.create({
      data: { ...parsed.data, commissionAmount: calculateDemoCommission(parsed.data.commissionAmount) },
    });
    await writeAudit(tx, actor.id, "CREATE", "Product", product.id);
  });
  finish(`${adminPath}/products`, "Product created.");
}

export async function toggleProduct(formData: FormData) {
  const actor = await requireRole(["ADMIN"]);
  const productId = formString(formData, "productId");
  if (!productId) fail(`${adminPath}/products`, "Choose a valid product.");
  const product = await prisma.product.findUnique({ where: { id: productId } });
  if (!product) fail(`${adminPath}/products`, "Product not found.");
  const active = !product.active;
  await prisma.$transaction(async (tx) => {
    await tx.product.update({ where: { id: product.id }, data: { active } });
    await writeAudit(tx, actor.id, "UPDATE_STATUS", "Product", product.id, { active });
  });
  finish(`${adminPath}/products`, active ? "Product activated." : "Product deactivated.");
}

export async function updateProduct(formData: FormData) {
  const actor = await requireRole(["ADMIN"]);
  const productId = formString(formData, "productId");
  const name = formString(formData, "name");
  const category = formString(formData, "category");
  const description = formString(formData, "description");
  const amount = productSchema.shape.commissionAmount.safeParse(formString(formData, "commissionAmount"));
  if (name.length < 2 || name.length > 100 || category.length < 2 || category.length > 80 || description.length > 500 || !amount.success) {
    fail(`${adminPath}/products`, "Enter valid product details and a non-negative commission amount.");
  }
  const product = await prisma.product.findUnique({ where: { id: productId }, select: { id: true } });
  if (!product) fail(`${adminPath}/products`, "Product not found.");
  await prisma.$transaction(async (tx) => {
    await tx.product.update({
      where: { id: product.id },
      data: { name, category, description, commissionAmount: calculateDemoCommission(amount.data) },
    });
    await writeAudit(tx, actor.id, "UPDATE", "Product", product.id);
  });
  finish(`${adminPath}/products`, "Product updated.");
}

export async function createCampaign(formData: FormData) {
  const actor = await requireRole(["ADMIN"]);
  const name = formString(formData, "name");
  const description = formString(formData, "description");
  const startsAtValue = formString(formData, "startsAt");
  const endsAtValue = formString(formData, "endsAt");
  const productIds = [...new Set(formData.getAll("productIds").filter((value): value is string => typeof value === "string"))];
  if (name.length < 2 || name.length > 100 || description.length > 500) {
    fail(`${adminPath}/campaigns`, "Enter a campaign name and description within the limits.");
  }
  const startsAt = startsAtValue ? new Date(`${startsAtValue}T00:00:00.000Z`) : null;
  const endsAt = endsAtValue ? new Date(`${endsAtValue}T23:59:59.999Z`) : null;
  if (
    (startsAt && Number.isNaN(startsAt.getTime())) ||
    (endsAt && Number.isNaN(endsAt.getTime())) ||
    (startsAt && endsAt && endsAt < startsAt)
  ) {
    fail(`${adminPath}/campaigns`, "Campaign end date must be on or after its start date.");
  }
  if (productIds.length > 20) fail(`${adminPath}/campaigns`, "Choose no more than 20 products.");
  if (productIds.length) {
    const activeProducts = await prisma.product.count({
      where: { id: { in: productIds }, active: true },
    });
    if (activeProducts !== productIds.length) {
      fail(`${adminPath}/campaigns`, "Choose only available products.");
    }
  }
  await prisma.$transaction(async (tx) => {
    const campaign = await tx.campaign.create({
      data: {
        name,
        description,
        status: "DRAFT",
        startsAt,
        endsAt,
        products: {
          create: productIds.map((productId) => ({
            product: { connect: { id: productId } },
          })),
        },
      },
    });
    await writeAudit(tx, actor.id, "CREATE", "Campaign", campaign.id);
  });
  finish(`${adminPath}/campaigns`, "Campaign created as a draft.");
}

export async function setCampaignStatus(formData: FormData) {
  const actor = await requireRole(["ADMIN"]);
  const campaignId = formString(formData, "campaignId");
  const status = formString(formData, "status");
  if (!["DRAFT", "ACTIVE", "PAUSED", "COMPLETED"].includes(status)) {
    fail(`${adminPath}/campaigns`, "Choose a valid campaign status.");
  }
  const campaign = await prisma.campaign.findUnique({ where: { id: campaignId } });
  if (!campaign) fail(`${adminPath}/campaigns`, "Campaign not found.");
  await prisma.$transaction(async (tx) => {
    await tx.campaign.update({
      where: { id: campaign.id },
      data: { status: status as "DRAFT" | "ACTIVE" | "PAUSED" | "COMPLETED" },
    });
    await writeAudit(tx, actor.id, "UPDATE_STATUS", "Campaign", campaign.id, { status });
  });
  finish(`${adminPath}/campaigns`, "Campaign status updated.");
}

export async function updateCampaign(formData: FormData) {
  const actor = await requireRole(["ADMIN"]);
  const campaignId = formString(formData, "campaignId");
  const name = formString(formData, "name");
  const description = formString(formData, "description");
  if (name.length < 2 || name.length > 100 || description.length > 500) {
    fail(`${adminPath}/campaigns`, "Enter a valid campaign name and description.");
  }
  const campaign = await prisma.campaign.findUnique({ where: { id: campaignId }, select: { id: true } });
  if (!campaign) fail(`${adminPath}/campaigns`, "Campaign not found.");
  await prisma.$transaction(async (tx) => {
    await tx.campaign.update({ where: { id: campaign.id }, data: { name, description } });
    await writeAudit(tx, actor.id, "UPDATE", "Campaign", campaign.id);
  });
  finish(`${adminPath}/campaigns`, "Campaign details updated.");
}

export async function assignPartner(formData: FormData) {
  const actor = await requireRole(["ADMIN"]);
  const employeeUserId = formString(formData, "employeeUserId");
  const partnerUserId = formString(formData, "partnerUserId");
  const [employee, partner] = await Promise.all([
    prisma.user.findFirst({ where: { id: employeeUserId, role: "EMPLOYEE", status: "ACTIVE" }, select: { id: true } }),
    prisma.user.findFirst({ where: { id: partnerUserId, role: "PARTNER", status: "ACTIVE" }, select: { id: true } }),
  ]);
  if (!employee || !partner) fail(`${adminPath}/partners`, "Choose an active employee and partner.");
  await prisma.$transaction(async (tx) => {
    await tx.employeePartner.upsert({
      where: { employeeUserId_partnerUserId: { employeeUserId, partnerUserId } },
      update: {},
      create: { employeeUserId, partnerUserId },
    });
    const assignedLeads = await tx.lead.updateMany({
      where: {
        partnerUserId,
        assignedEmployeeId: null,
        status: "NEW",
      },
      data: { assignedEmployeeId: employeeUserId, status: "ASSIGNED" },
    });
    if (assignedLeads.count) {
      await tx.notification.create({
        data: {
          userId: employeeUserId,
          title: "Partner leads assigned",
          message: `${assignedLeads.count} existing lead(s) from an assigned partner are ready for review.`,
        },
      });
    }
    await writeAudit(tx, actor.id, "ASSIGN", "EmployeePartner", `${employeeUserId}:${partnerUserId}`);
  });
  revalidatePath(`${employeePath}/partners`);
  revalidatePath(`${employeePath}/leads`);
  finish(`${adminPath}/partners`, "Partner assigned to employee.");
}

const referralSchema = z.object({ productId: z.string().min(1) });

export async function submitReferral(formData: FormData) {
  const partner = await requireRole(["PARTNER"]);
  const parsed = referralSchema.safeParse({ productId: formString(formData, "productId") });
  if (!parsed.success) fail(`${partnerPath}/referrals`, "Select an available product.");
  const product = await prisma.product.findFirst({
    where: { id: parsed.data.productId, active: true },
    select: { id: true },
  });
  if (!product) fail(`${partnerPath}/referrals`, "That product is not currently available.");
  const assignment = await prisma.employeePartner.findFirst({
    where: { partnerUserId: partner.id, employee: { status: "ACTIVE" } },
    orderBy: { assignedAt: "asc" },
    select: { employeeUserId: true },
  });
  const leadId = randomBytes(16).toString("hex");
  await prisma.$transaction(async (tx) => {
    await tx.lead.create({
      data: {
        id: leadId,
        partnerUserId: partner.id,
        assignedEmployeeId: assignment?.employeeUserId,
        productId: product.id,
        customerLabel: "Partner referral",
        status: assignment ? "ASSIGNED" : "NEW",
      },
    });
    await tx.referral.create({
      data: { leadId, partnerUserId: partner.id },
    });
    if (assignment) {
      await tx.notification.create({
        data: {
          userId: assignment.employeeUserId,
          title: "New referral assigned",
          message: "A new partner referral is ready for review.",
        },
      });
    }
  });
  revalidatePath(`${partnerPath}/referrals`);
  revalidatePath(`${partnerPath}/leads`);
  revalidatePath(`${employeePath}/leads`);
  redirect(`${partnerPath}/referrals?notice=Referral%20submitted.`);
}

const leadStatuses = ["NEW", "ASSIGNED", "CONTACTED", "IN_PROGRESS", "APPROVED", "REJECTED", "COMPLETED"] as const;

export async function setLeadStatus(formData: FormData) {
  const actor = await requireRole(["ADMIN", "EMPLOYEE"]);
  const leadId = formString(formData, "leadId");
  const status = formString(formData, "status");
  if (!leadStatuses.includes(status as (typeof leadStatuses)[number])) {
    fail(actor.role === "ADMIN" ? `${adminPath}/leads` : `${employeePath}/leads`, "Choose a valid lead status.");
  }
  const isAdmin = actor.role === "ADMIN";
  const lead = await prisma.lead.findFirst({
    where: {
      id: leadId,
      ...(isAdmin ? {} : { assignedEmployeeId: actor.id }),
    },
    include: { product: true },
  });
  if (!lead) fail(isAdmin ? `${adminPath}/leads` : `${employeePath}/leads`, "Lead not found or not assigned to you.");
  if (!isAdmin && !canEmployeeUpdateLeadStatus(lead.status, status)) {
    fail(`${employeePath}/leads`, "Employees can move assigned leads only to Contacted or In Progress.");
  }

  await prisma.$transaction(async (tx) => {
    const updated = await tx.lead.updateMany({
      where: {
        id: lead.id,
        status: lead.status,
        ...(isAdmin ? {} : { assignedEmployeeId: actor.id }),
      },
      data: { status: status as (typeof leadStatuses)[number] },
    });
    if (!updated.count) fail(isAdmin ? `${adminPath}/leads` : `${employeePath}/leads`, "The lead changed while you were updating it. Refresh and retry.");
    if (isAdmin && shouldCreateDemoCommission(status, lead.product.commissionAmount)) {
      await tx.commission.upsert({
        where: { leadId: lead.id },
        update: {},
        create: {
          leadId: lead.id,
          partnerUserId: lead.partnerUserId,
          productId: lead.productId,
          amount: lead.product.commissionAmount,
        },
      });
    }
    if (isAdmin) {
      await writeAudit(tx, actor.id, "UPDATE_STATUS", "Lead", lead.id, { status });
    }
  });
  revalidatePath(`${adminPath}/leads`);
  revalidatePath(`${employeePath}/leads`);
  revalidatePath(`${partnerPath}/leads`);
  redirect(`${isAdmin ? `${adminPath}/leads` : `${employeePath}/leads`}?notice=Lead%20status%20updated.`);
}

export async function assignLead(formData: FormData) {
  const actor = await requireRole(["ADMIN"]);
  const leadId = formString(formData, "leadId");
  const employeeUserId = formString(formData, "employeeUserId");
  const employee = await prisma.user.findFirst({
    where: { id: employeeUserId, role: "EMPLOYEE", status: "ACTIVE" },
    select: { id: true },
  });
  if (!employee) fail(`${adminPath}/leads`, "Choose an active employee.");
  const lead = await prisma.lead.findUnique({
    where: { id: leadId },
    select: { id: true, partnerUserId: true },
  });
  if (!lead) fail(`${adminPath}/leads`, "Lead not found.");
  await prisma.$transaction(async (tx) => {
    await tx.employeePartner.upsert({
      where: {
        employeeUserId_partnerUserId: {
          employeeUserId,
          partnerUserId: lead.partnerUserId,
        },
      },
      update: {},
      create: { employeeUserId, partnerUserId: lead.partnerUserId },
    });
    const result = await tx.lead.updateMany({
      where: { id: leadId },
      data: { assignedEmployeeId: employee.id, status: "ASSIGNED" },
    });
    if (!result.count) fail(`${adminPath}/leads`, "Lead not found.");
    await tx.notification.create({
      data: { userId: employee.id, title: "Lead assigned", message: "A lead has been assigned to your queue." },
    });
    await writeAudit(tx, actor.id, "ASSIGN", "Lead", leadId, { employeeUserId });
  });
  revalidatePath(`${adminPath}/leads`);
  revalidatePath(`${employeePath}/leads`);
  redirect(`${adminPath}/leads?notice=Lead%20assigned.`);
}

const followUpOutcomes = ["No answer", "Callback requested", "Information shared", "Needs review"] as const;

export async function recordFollowUp(formData: FormData) {
  const employee = await requireRole(["EMPLOYEE"]);
  const leadId = formString(formData, "leadId");
  const outcome = formString(formData, "outcome");
  if (!followUpOutcomes.includes(outcome as (typeof followUpOutcomes)[number])) {
    fail(`${employeePath}/followups`, "Choose a valid follow-up outcome.");
  }
  const lead = await prisma.lead.findFirst({
    where: { id: leadId, assignedEmployeeId: employee.id },
    select: { id: true, status: true },
  });
  if (!lead) fail(`${employeePath}/followups`, "Lead not found or not assigned to you.");
  await prisma.$transaction(async (tx) => {
    await tx.followUp.create({
      data: { leadId: lead.id, employeeId: employee.id, note: outcome },
    });
    if (lead.status === "NEW" || lead.status === "ASSIGNED") {
      await tx.lead.update({ where: { id: lead.id }, data: { status: "CONTACTED" } });
    }
  });
  revalidatePath(`${employeePath}/followups`);
  revalidatePath(`${employeePath}/leads`);
  redirect(`${employeePath}/followups?notice=Follow-up%20recorded.`);
}

export async function reviewCommission(formData: FormData) {
  const actor = await requireRole(["ADMIN"]);
  const commissionId = formString(formData, "commissionId");
  const status = formString(formData, "status");
  if (status !== "APPROVED" && status !== "REJECTED") {
    fail(`${adminPath}/commissions`, "Choose Approved or Rejected.");
  }
  await prisma.$transaction(async (tx) => {
    const result = await tx.commission.updateMany({
      where: { id: commissionId, status: "PENDING" },
      data: { status },
    });
    if (!result.count) fail(`${adminPath}/commissions`, "Commission not found or already reviewed.");
    await writeAudit(tx, actor.id, "REVIEW", "Commission", commissionId, { status });
    const commission = await tx.commission.findUniqueOrThrow({ where: { id: commissionId } });
    await tx.notification.create({
      data: {
        userId: commission.partnerUserId,
        title: "Commission updated",
        message: `A demo commission was ${status.toLowerCase()}.`,
      },
    });
  });
  revalidatePath(`${adminPath}/commissions`);
  revalidatePath(`${partnerPath}/commissions`);
  redirect(`${adminPath}/commissions?notice=Commission%20reviewed.`);
}

const payoutAmountSchema = z.string().regex(/^\d{1,10}(\.\d{1,2})?$/);

export async function requestPayout(formData: FormData) {
  const partner = await requireRole(["PARTNER"]);
  const amountText = formString(formData, "amount");
  if (!payoutAmountSchema.safeParse(amountText).success || Number(amountText) <= 0) {
    fail(`${partnerPath}/payouts`, "Enter a positive payout amount with up to two decimal places.");
  }
  const requestedAmount = new Prisma.Decimal(amountText);
  try {
    await prisma.$transaction(
      async (tx) => {
        const commissionTotal = (await tx.commission.aggregate({
          where: { partnerUserId: partner.id, status: "APPROVED" },
          _sum: { amount: true },
        }))._sum.amount ?? new Prisma.Decimal(0);
        const existingPayouts = await tx.payoutRequest.findMany({
          where: { partnerUserId: partner.id, status: { in: ["PENDING", "APPROVED", "DEMO_COMPLETED"] } },
          select: { amount: true },
        });
        const reserved = existingPayouts.reduce(
          (sum, payout) => sum.plus(payout.amount),
          new Prisma.Decimal(0),
        );
        if (requestedAmount.greaterThan(commissionTotal.minus(reserved))) {
          fail(`${partnerPath}/payouts`, "The request exceeds your available approved demo commission balance.");
        }
        await tx.payoutRequest.create({
          data: { partnerUserId: partner.id, amount: requestedAmount },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      fail(`${partnerPath}/payouts`, "Your balance changed while submitting. Refresh and try again.");
    }
    throw error;
  }
  revalidatePath(`${partnerPath}/payouts`);
  revalidatePath(`${adminPath}/payouts`);
  redirect(`${partnerPath}/payouts?notice=Payout%20request%20submitted%20for%20demo%20review.`);
}

export async function reviewPayout(formData: FormData) {
  const actor = await requireRole(["ADMIN"]);
  const payoutId = formString(formData, "payoutId");
  const status = formString(formData, "status");
  if (!["APPROVED", "REJECTED", "DEMO_COMPLETED"].includes(status)) {
    fail(`${adminPath}/payouts`, "Choose a valid demo payout status.");
  }
  const existing = await prisma.payoutRequest.findUnique({
    where: { id: payoutId },
    select: { id: true, status: true, partnerUserId: true },
  });
  if (
    !existing ||
    !canMovePayoutStatus(existing.status, status)
  ) {
    fail(`${adminPath}/payouts`, "This payout request cannot move to that status.");
  }
  await prisma.$transaction(async (tx) => {
    const updated = await tx.payoutRequest.updateMany({
      where: { id: existing.id, status: existing.status },
      data: { status: status as "APPROVED" | "REJECTED" | "DEMO_COMPLETED", reviewedById: actor.id, reviewedAt: new Date() },
    });
    if (!updated.count) fail(`${adminPath}/payouts`, "The request changed while being reviewed. Refresh and retry.");
    await writeAudit(tx, actor.id, "REVIEW", "PayoutRequest", existing.id, { status, demoOnly: true });
    await tx.notification.create({
      data: {
        userId: existing.partnerUserId,
        title: "Demo payout request updated",
        message: `Your demo payout request status is ${status.toLowerCase()}. No money was transferred.`,
      },
    });
  });
  revalidatePath(`${adminPath}/payouts`);
  revalidatePath(`${partnerPath}/payouts`);
  redirect(`${adminPath}/payouts?notice=Demo%20payout%20status%20updated.`);
}

const profileSchema = z.object({
  name: z.string().trim().min(2).max(100),
  businessName: z.string().trim().max(120),
  department: z.string().trim().max(120),
});

export async function updateOwnProfile(formData: FormData) {
  const user = await requireRole(["EMPLOYEE", "PARTNER"]);
  const parsed = profileSchema.safeParse({
    name: formString(formData, "name"),
    businessName: formString(formData, "businessName"),
    department: formString(formData, "department"),
  });
  const path = user.role === "EMPLOYEE" ? `${employeePath}/profile` : `${partnerPath}/profile`;
  if (!parsed.success) fail(path, "Enter a valid name and profile details.");
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { name: parsed.data.name } });
    if (user.role === "EMPLOYEE") {
      await tx.employeeProfile.upsert({
        where: { userId: user.id },
        update: { department: parsed.data.department || null },
        create: { userId: user.id, department: parsed.data.department || null },
      });
    } else {
      await tx.partnerProfile.upsert({
        where: { userId: user.id },
        update: { businessName: parsed.data.businessName || null },
        create: { userId: user.id, businessName: parsed.data.businessName || null },
      });
    }
  });
  finish(path, "Profile updated.");
}

export async function savePlatformSetting(formData: FormData) {
  const actor = await requireRole(["ADMIN"]);
  const key = formString(formData, "key");
  const value = formString(formData, "value");
  const allowedKeys = ["demo_mode", "commission_currency", "support_email"];
  if (!allowedKeys.includes(key) || !value || value.length > 200) {
    fail(`${adminPath}/settings`, "Choose an approved setting and enter a value of 1–200 characters.");
  }
  if (
    (key === "demo_mode" && value !== "true") ||
    (key === "commission_currency" && value !== "INR") ||
    (key === "support_email" && !z.string().email().safeParse(value).success)
  ) {
    fail(`${adminPath}/settings`, "Demo mode must stay enabled, currency must remain INR, and the support email must be valid.");
  }
  await prisma.$transaction(async (tx) => {
    await tx.platformSetting.upsert({
      where: { key },
      update: { value, updatedById: actor.id },
      create: { key, value, updatedById: actor.id },
    });
    await writeAudit(tx, actor.id, "UPDATE", "PlatformSetting", key);
  });
  finish(`${adminPath}/settings`, "Setting saved.");
}
