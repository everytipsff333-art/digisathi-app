"use server";

import { randomBytes } from "node:crypto";
import { hash } from "bcryptjs";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth/permissions";
import {
  canEmployeeUpdateLeadStatus,
  getLeadCreditDecision,
} from "@/lib/workflows";
import { getEmployeeLeadScope } from "@/lib/employee-scope";
import { parseIndiaDateTimeLocal } from "@/lib/employee-workflows";
import { decryptField, encryptField } from "@/lib/field-encryption";
import { productCategories } from "@/lib/product-categories";
import {
  allocatePaymentAcrossCommissions,
  getWalletSummary,
  isSamePayoutRequest,
  isWithdrawalAmountAllowed,
} from "@/lib/wallet";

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
    const remainingAssignment = await tx.employeePartner.findFirst({
      where: { partnerUserId, employee: { status: "ACTIVE" } },
      orderBy: { assignedAt: "asc" },
      select: { employeeUserId: true },
    });
    const openStatuses = [
      "RAW",
      "NEW",
      "ASSIGNED",
      "CONTACTED",
      "IN_PROGRESS",
      "PENDING",
      "ACTION_REQUIRED",
    ] as const;
    if (remainingAssignment) {
      await tx.lead.updateMany({
        where: {
          partnerUserId,
          assignedEmployeeId: employeeUserId,
          status: { in: [...openStatuses] },
        },
        data: { assignedEmployeeId: remainingAssignment.employeeUserId },
      });
      await tx.notification.create({
        data: {
          userId: remainingAssignment.employeeUserId,
          title: "Partner leads reassigned",
          message: "Open leads from an assigned Partner are now in your queue.",
        },
      });
    } else {
      await tx.lead.updateMany({
        where: {
          partnerUserId,
          assignedEmployeeId: employeeUserId,
          status: { in: openStatuses.filter((status) => status !== "ASSIGNED") },
        },
        data: { assignedEmployeeId: null },
      });
      await tx.lead.updateMany({
        where: {
          partnerUserId,
          assignedEmployeeId: employeeUserId,
          status: "ASSIGNED",
        },
        data: { assignedEmployeeId: null, status: "NEW" },
      });
    }
    await writeAudit(tx, actor.id, "UNASSIGN", "EmployeePartner", `${employeeUserId}:${partnerUserId}`, {
      reassignedTo: remainingAssignment?.employeeUserId ?? null,
    });
  });
  revalidatePath(`${employeePath}/partners`);
  revalidatePath(`${employeePath}/leads`);
  finish(`${adminPath}/partners`, "Partner assignment removed.");
}

const productSchema = z.object({
  name: z.string().trim().min(2).max(100),
  category: z.enum(productCategories),
  description: z.string().trim().max(500),
  imageUrl: z.union([
    z.literal(""),
    z.string().url().max(2048).refine((value) => new URL(value).protocol === "https:"),
  ]).transform((value) => value || null),
  termsAndConditions: z.string().trim().max(10000),
  payoutExplanation: z.string().trim().max(2000),
  commissionType: z.enum(["FIXED", "PERCENTAGE"]),
  commissionAmount: z
    .string()
    .regex(/^\d{1,7}(\.\d{1,2})?$/)
    .transform((value) => new Prisma.Decimal(value))
    .refine((value) => value.lte(1000000)),
}).superRefine((product, context) => {
  if (
    product.commissionType === "PERCENTAGE" &&
    product.commissionAmount.greaterThan(100)
  ) {
    context.addIssue({
      code: "custom",
      path: ["commissionAmount"],
      message: "Percentage commissions cannot exceed 100.",
    });
  }
});

export async function createProduct(formData: FormData) {
  const actor = await requireRole(["ADMIN"]);
  const parsed = productSchema.safeParse({
    name: formString(formData, "name"),
    category: formString(formData, "category"),
    description: formString(formData, "description"),
    imageUrl: formString(formData, "imageUrl"),
    termsAndConditions: formString(formData, "termsAndConditions"),
    payoutExplanation: formString(formData, "payoutExplanation"),
    commissionType: formString(formData, "commissionType"),
    commissionAmount: formString(formData, "commissionAmount"),
  });
  if (!parsed.success) fail(`${adminPath}/products`, "Enter valid product details and a non-negative commission amount.");
  await prisma.$transaction(async (tx) => {
    const product = await tx.product.create({
      data: parsed.data,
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
  const parsed = productSchema.safeParse({
    name,
    category,
    description,
    imageUrl: formString(formData, "imageUrl"),
    termsAndConditions: formString(formData, "termsAndConditions"),
    payoutExplanation: formString(formData, "payoutExplanation"),
    commissionType: formString(formData, "commissionType"),
    commissionAmount: formString(formData, "commissionAmount"),
  });
  if (!parsed.success) {
    fail(`${adminPath}/products`, "Enter valid product details and a non-negative commission amount.");
  }
  const product = await prisma.product.findUnique({ where: { id: productId }, select: { id: true } });
  if (!product) fail(`${adminPath}/products`, "Product not found.");
  await prisma.$transaction(async (tx) => {
    await tx.product.update({
      where: { id: product.id },
      data: parsed.data,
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
    const openStatuses = [
      "RAW",
      "NEW",
      "ASSIGNED",
      "CONTACTED",
      "IN_PROGRESS",
      "PENDING",
      "ACTION_REQUIRED",
    ] as const;
    const assignedLeads = await tx.lead.updateMany({
      where: {
        partnerUserId,
        assignedEmployeeId: null,
        status: { in: [...openStatuses] },
      },
      data: { assignedEmployeeId: employeeUserId },
    });
    await tx.lead.updateMany({
      where: {
        partnerUserId,
        assignedEmployeeId: employeeUserId,
        status: { in: ["RAW", "NEW"] },
      },
      data: { status: "ASSIGNED" },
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

const referralSchema = z.object({
  productId: z.string().min(1),
  customerName: z.string().trim().min(2).max(120),
  customerPhone: z.string().trim().regex(/^[6-9]\d{9}$/),
  customerState: z.string().trim().min(2).max(80),
  customerDistrict: z.string().trim().min(2).max(80),
  customerPinCode: z.string().trim().regex(/^\d{6}$/),
  customerConsent: z.literal("on"),
});

export async function submitReferral(formData: FormData) {
  const partner = await requireRole(["PARTNER"]);
  const parsed = referralSchema.safeParse({
    productId: formString(formData, "productId"),
    customerName: formString(formData, "customerName"),
    customerPhone: formString(formData, "customerPhone"),
    customerState: formString(formData, "customerState"),
    customerDistrict: formString(formData, "customerDistrict"),
    customerPinCode: formString(formData, "customerPinCode"),
    customerConsent: formData.get("customerConsent"),
  });
  if (!parsed.success) fail(`${partnerPath}/referrals`, "Enter valid customer details, select a product, and confirm customer consent.");
  const product = await prisma.product.findFirst({
    where: { id: parsed.data.productId, active: true },
    select: {
      id: true,
      name: true,
      category: true,
      commissionType: true,
      commissionAmount: true,
    },
  });
  if (!product) fail(`${partnerPath}/referrals`, "That product is not currently available.");
  const assignment = await prisma.employeePartner.findFirst({
    where: { partnerUserId: partner.id, employee: { status: "ACTIVE" } },
    orderBy: { assignedAt: "asc" },
    select: { employeeUserId: true },
  });
  const leadId = randomBytes(16).toString("hex");
  const leadCode = `DS-${randomBytes(6).toString("hex").toUpperCase()}`;
  await prisma.$transaction(async (tx) => {
    await tx.lead.create({
      data: {
        id: leadId,
        leadCode,
        partnerUserId: partner.id,
        assignedEmployeeId: assignment?.employeeUserId,
        productId: product.id,
        customerLabel: leadCode,
        customerName: encryptField(parsed.data.customerName),
        customerPhoneEncrypted: encryptField(parsed.data.customerPhone),
        customerState: encryptField(parsed.data.customerState),
        customerDistrict: encryptField(parsed.data.customerDistrict),
        customerPinCode: encryptField(parsed.data.customerPinCode),
        productNameSnapshot: product.name,
        productCategorySnapshot: product.category,
        commissionTypeSnapshot: product.commissionType,
        commissionAmountSnapshot: product.commissionAmount,
        status: "RAW",
      },
    });
    await tx.referral.create({
      data: { leadId, partnerUserId: partner.id, consentedAt: new Date() },
    });
    await writeAudit(tx, partner.id, "CREATE_REFERRAL", "Lead", leadId, {
      productId: product.id,
      leadCode,
    });
    if (assignment) {
      await tx.notification.create({
        data: {
          userId: assignment.employeeUserId,
          title: "New referral assigned",
          message: `Lead ${leadCode} is ready for review.`,
        },
      });
    }
  });
  revalidatePath(`${partnerPath}/referrals`);
  revalidatePath(`${partnerPath}/leads`);
  revalidatePath(`${employeePath}/leads`);
  redirect(`${partnerPath}/referrals?notice=Referral%20submitted.`);
}

const leadStatuses = ["RAW", "PENDING", "CONTACTED", "IN_PROGRESS"] as const;

export async function setLeadStatus(formData: FormData) {
  const actor = await requireRole(["ADMIN", "EMPLOYEE"]);
  const leadId = formString(formData, "leadId");
  const status = formString(formData, "status");
  if (!leadStatuses.includes(status as (typeof leadStatuses)[number])) {
    fail(actor.role === "ADMIN" ? `${adminPath}/leads` : `${employeePath}/leads`, "Choose a valid lead status.");
  }
  const isAdmin = actor.role === "ADMIN";
  const allowedStatuses = isAdmin
    ? leadStatuses
    : (["CONTACTED", "IN_PROGRESS"] as const);
  if (!allowedStatuses.some((allowedStatus) => allowedStatus === status)) {
    fail(
      isAdmin ? `${adminPath}/leads` : `${employeePath}/leads`,
      "Approval, rejection, and payment must use their dedicated review workflows.",
    );
  }
  const lead = await prisma.lead.findFirst({
    where: {
      id: leadId,
      ...(isAdmin ? {} : getEmployeeLeadScope(actor.id)),
    },
  });
  if (!lead) fail(isAdmin ? `${adminPath}/leads` : `${employeePath}/leads`, "Lead not found or not assigned to you.");
  if (
    isAdmin &&
    ["APPROVED", "REJECTED", "COMPLETED", "PAID"].includes(lead.status)
  ) {
    fail(`${adminPath}/leads`, "Final lead decisions cannot be changed through this workflow.");
  }
  if (
    !isAdmin &&
    !canEmployeeUpdateLeadStatus(
      lead.status,
      status as "CONTACTED" | "IN_PROGRESS",
    )
  ) {
    fail(`${employeePath}/leads`, "Employees can move assigned leads only to Contacted or In Progress.");
  }

  await prisma.$transaction(async (tx) => {
    const updated = await tx.lead.updateMany({
      where: {
        id: lead.id,
        status: lead.status,
        ...(isAdmin ? {} : getEmployeeLeadScope(actor.id)),
      },
      data: { status: status as (typeof leadStatuses)[number] },
    });
    if (!updated.count) fail(isAdmin ? `${adminPath}/leads` : `${employeePath}/leads`, "The lead changed while you were updating it. Refresh and retry.");
    await writeAudit(tx, actor.id, "LEAD_STATUS_CHANGED", "Lead", lead.id, {
      from: lead.status,
      to: status,
    });
  });
  revalidatePath(`${adminPath}/leads`);
  revalidatePath(`${employeePath}/leads`);
  revalidatePath(`${partnerPath}/leads`);
  redirect(`${isAdmin ? `${adminPath}/leads` : `${employeePath}/leads`}?notice=Lead%20status%20updated.`);
}

export async function reviewEmployeeLead(formData: FormData) {
  const employee = await requireRole(["EMPLOYEE"]);
  const leadId = formString(formData, "leadId");
  const status = formString(formData, "status");
  const reason = formString(formData, "reason").slice(0, 500);
  const amountText = formString(formData, "amount");
  const skipBalance = formData.get("skipBalance") === "on";
  const path = `${employeePath}/leads`;

  if (!["PENDING", "APPROVED", "REJECTED", "ACTION_REQUIRED"].includes(status)) {
    fail(path, "Choose a valid lead review action.");
  }
  if ((status === "REJECTED" || status === "ACTION_REQUIRED") && reason.length < 5) {
    fail(path, "Provide a clear reason of at least five characters.");
  }
  const creditDecision = getLeadCreditDecision(status, amountText, skipBalance);
  if (!creditDecision.valid) {
    fail(
      path,
      status === "APPROVED"
        ? "Enter a positive approved commission amount up to ₹1,000,000."
        : status === "ACTION_REQUIRED"
          ? "Enter a positive credit amount or explicitly choose Skip Balance."
          : "The credit amount is invalid.",
    );
  }
  const amount = status === "APPROVED" ? creditDecision.amount : null;
  const optionalAmount =
    status === "ACTION_REQUIRED" ? creditDecision.amount : null;

  try {
    await prisma.$transaction(async (tx) => {
      const lead = await tx.lead.findFirst({
        where: { id: leadId, ...getEmployeeLeadScope(employee.id) },
        select: {
          id: true,
          leadCode: true,
          status: true,
          updatedAt: true,
          partnerUserId: true,
          productId: true,
        },
      });
      if (!lead) fail(path, "Lead not found or not assigned to you.");

      const allowedSourceStatuses = status === "PENDING"
        ? ["RAW", "NEW", "ASSIGNED", "CONTACTED", "IN_PROGRESS", "ACTION_REQUIRED"]
        : status === "APPROVED" || status === "REJECTED" || status === "ACTION_REQUIRED"
          ? ["PENDING"]
          : [];
      if (!allowedSourceStatuses.includes(lead.status)) {
        fail(path, "This lead has already moved to another workflow state. Refresh and retry.");
      }

      const changed = await tx.lead.updateMany({
        where: {
          id: lead.id,
          ...getEmployeeLeadScope(employee.id),
          status: lead.status,
        },
        data: {
          status: status as "PENDING" | "APPROVED" | "REJECTED" | "ACTION_REQUIRED",
          statusReason: status === "REJECTED" || status === "ACTION_REQUIRED" ? reason : null,
        },
      });
      if (!changed.count) fail(path, "The lead changed while you were reviewing it. Refresh and retry.");

      if (status === "APPROVED" && amount) {
        await tx.commission.create({
          data: {
            leadId: lead.id,
            partnerUserId: lead.partnerUserId,
            productId: lead.productId,
            amount,
            status: "APPROVED",
          },
        });
        await tx.walletTransaction.create({
          data: {
            partnerUserId: lead.partnerUserId,
            type: "CREDIT",
            amount,
            leadId: lead.id,
            actorId: employee.id,
            idempotencyKey: `lead-credit:${lead.id}`,
            description: `Approved commission for ${lead.leadCode ?? lead.id}`,
          },
        });
        await tx.notification.create({
          data: {
            userId: lead.partnerUserId,
            title: "Lead approved",
            message: `Lead ${lead.leadCode ?? lead.id} was approved and credited ₹${amount.toFixed(2)} to your wallet.`,
          },
        });
      } else if (status === "REJECTED" || status === "ACTION_REQUIRED") {
        if (status === "ACTION_REQUIRED" && optionalAmount) {
          await tx.commission.create({
            data: {
              leadId: lead.id,
              partnerUserId: lead.partnerUserId,
              productId: lead.productId,
              amount: optionalAmount,
              status: "APPROVED",
            },
          });
          await tx.walletTransaction.create({
            data: {
              partnerUserId: lead.partnerUserId,
              type: "CREDIT",
              amount: optionalAmount,
              leadId: lead.id,
              actorId: employee.id,
              idempotencyKey: `action-required:${lead.id}:${randomBytes(16).toString("hex")}`,
              description: `Action Required credit for ${lead.leadCode ?? lead.id}`,
            },
          });
        }
        await tx.notification.create({
          data: {
            userId: lead.partnerUserId,
            title: status === "REJECTED" ? "Lead rejected" : "Lead needs your attention",
            message: status === "REJECTED"
              ? `Lead ${lead.leadCode ?? lead.id}: ${reason}`
              : `Lead ${lead.leadCode ?? lead.id}: ${reason}${optionalAmount ? ` A credit of ₹${optionalAmount.toFixed(2)} was added to your wallet.` : " No wallet credit was made."}`,
          },
        });
      }

      await writeAudit(tx, employee.id, "LEAD_STATUS_CHANGED", "Lead", lead.id, {
        from: lead.status,
        to: status,
        ...(status === "APPROVED" && amount ? { approvedAmount: amount.toFixed(2) } : {}),
        ...(status === "ACTION_REQUIRED"
          ? {
              creditOption: optionalAmount ? "CREDITED" : "SKIPPED",
              ...(optionalAmount ? { creditedAmount: optionalAmount.toFixed(2) } : {}),
            }
          : {}),
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      fail(path, "The lead changed while you were reviewing it. Refresh and retry.");
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      fail(path, "This lead already has a commission credit.");
    }
    throw error;
  }

  revalidatePath(path);
  revalidatePath(`${partnerPath}/leads`);
  revalidatePath(`${partnerPath}/commissions`);
  revalidatePath(`${partnerPath}/payouts`);
  revalidatePath(`${adminPath}/leads`);
  redirect(`${path}?notice=Lead%20review%20saved.`);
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
    select: { id: true, partnerUserId: true, status: true },
  });
  if (!lead) fail(`${adminPath}/leads`, "Lead not found.");
  if (!["RAW", "NEW", "ASSIGNED", "CONTACTED", "IN_PROGRESS", "PENDING", "ACTION_REQUIRED"].includes(lead.status)) {
    fail(`${adminPath}/leads`, "Only open leads can be assigned.");
  }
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
      where: { id: leadId, status: lead.status },
      data: {
        assignedEmployeeId: employee.id,
        ...(lead.status === "RAW" || lead.status === "NEW" ? { status: "ASSIGNED" } : {}),
      },
    });
    if (!result.count) fail(`${adminPath}/leads`, "The lead changed while being assigned. Refresh and retry.");
    await tx.notification.create({
      data: { userId: employee.id, title: "Lead assigned", message: "A lead has been assigned to your queue." },
    });
    await writeAudit(tx, actor.id, "ASSIGN", "Lead", leadId, {
      employeeUserId,
      from: lead.status,
      to: lead.status === "RAW" || lead.status === "NEW" ? "ASSIGNED" : lead.status,
    });
  });
  revalidatePath(`${adminPath}/leads`);
  revalidatePath(`${employeePath}/leads`);
  redirect(`${adminPath}/leads?notice=Lead%20assigned.`);
}

export async function recordFollowUp(formData: FormData) {
  const employee = await requireRole(["EMPLOYEE"]);
  const leadId = formString(formData, "leadId");
  const note = formString(formData, "note").slice(0, 1000);
  const followUpDateText = formString(formData, "followUpAt");
  const followUpAt = followUpDateText
    ? parseIndiaDateTimeLocal(followUpDateText)
    : new Date();
  if (note.length < 3) {
    fail(`${employeePath}/followups`, "Enter follow-up notes of at least three characters.");
  }
  if (!followUpAt || Number.isNaN(followUpAt.getTime())) {
    fail(`${employeePath}/followups`, "Choose a valid follow-up date.");
  }
  await prisma.$transaction(async (tx) => {
    const lead = await tx.lead.findFirst({
      where: { id: leadId, ...getEmployeeLeadScope(employee.id) },
      select: { id: true, status: true },
    });
    if (!lead) fail(`${employeePath}/followups`, "Lead not found or not assigned to you.");
    await tx.followUp.create({
      data: { leadId: lead.id, employeeId: employee.id, note, followUpAt },
    });
    if (lead.status === "NEW" || lead.status === "ASSIGNED") {
      const updated = await tx.lead.updateMany({
        where: {
          id: lead.id,
          ...getEmployeeLeadScope(employee.id),
          status: lead.status,
        },
        data: { status: "CONTACTED" },
      });
      if (!updated.count) fail(`${employeePath}/followups`, "Lead assignment changed. Refresh and retry.");
    }
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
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

async function getWalletBalance(tx: Prisma.TransactionClient, partnerUserId: string) {
  return (await getWalletSummary(tx, partnerUserId)).balance;
}

const payoutRequestSchema = z.object({
  amount: z.string().regex(/^\d{1,10}(\.\d{1,2})?$/),
  idempotencyKey: z.string().regex(/^[a-f0-9]{32}$/),
  method: z.enum(["UPI", "BANK"]),
  upiId: z.string().trim().max(120),
  accountHolderName: z.string().trim().max(120),
  bankName: z.string().trim().max(120),
  accountNumber: z.string().trim().max(32),
  ifscCode: z.string().trim().max(11),
  acknowledge: z.literal("on"),
});

export async function requestPayout(formData: FormData) {
  const partner = await requireRole(["PARTNER"]);
  const parsed = payoutRequestSchema.safeParse({
    amount: formString(formData, "amount"),
    idempotencyKey: formString(formData, "idempotencyKey"),
    method: formString(formData, "method"),
    upiId: formString(formData, "upiId"),
    accountHolderName: formString(formData, "accountHolderName"),
    bankName: formString(formData, "bankName"),
    accountNumber: formString(formData, "accountNumber"),
    ifscCode: formString(formData, "ifscCode").toUpperCase(),
    acknowledge: formData.get("acknowledge"),
  });
  if (!parsed.success || (parsed.data.method === "UPI" && !/^[\w.-]{2,100}@[\w.-]{2,50}$/.test(parsed.data.upiId)) || (parsed.data.method === "BANK" && (
    parsed.data.accountHolderName.length < 2 ||
    parsed.data.bankName.length < 2 ||
    !/^\d{6,24}$/.test(parsed.data.accountNumber) ||
    !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(parsed.data.ifscCode)
  ))) {
    fail(`${partnerPath}/payouts`, "Enter valid payout details and confirm the request details.");
  }
  const requestedAmount = new Prisma.Decimal(parsed.data.amount);
  if (!requestedAmount.greaterThan(0)) {
    fail(`${partnerPath}/payouts`, "Enter a positive withdrawal amount.");
  }
  try {
    await prisma.$transaction(
      async (tx) => {
        const existingRequest = await tx.payoutRequest.findUnique({
          where: { idempotencyKey: parsed.data.idempotencyKey },
          select: {
            id: true,
            partnerUserId: true,
            amount: true,
            method: true,
            upiIdEncrypted: true,
            accountHolderName: true,
            bankName: true,
            accountNumberEncrypted: true,
            ifscCode: true,
          },
        });
        if (existingRequest) {
          if (existingRequest.partnerUserId !== partner.id) {
            fail(`${partnerPath}/payouts`, "This request token has already been used.");
          }
          const sameRequest = isSamePayoutRequest(
            {
              amount: existingRequest.amount,
              method: existingRequest.method,
              upiId: decryptField(existingRequest.upiIdEncrypted),
              accountHolderName: existingRequest.accountHolderName,
              bankName: existingRequest.bankName,
              accountNumber: decryptField(existingRequest.accountNumberEncrypted),
              ifscCode: existingRequest.ifscCode,
            },
            {
              amount: requestedAmount,
              method: parsed.data.method,
              upiId: parsed.data.method === "UPI" ? parsed.data.upiId : null,
              accountHolderName: parsed.data.method === "BANK" ? parsed.data.accountHolderName : null,
              bankName: parsed.data.method === "BANK" ? parsed.data.bankName : null,
              accountNumber: parsed.data.method === "BANK" ? parsed.data.accountNumber : null,
              ifscCode: parsed.data.method === "BANK" ? parsed.data.ifscCode : null,
            },
          );
          if (!sameRequest) {
            fail(`${partnerPath}/payouts`, "This request token has already been used for different details.");
          }
          return;
        }
        const { available } = await getWalletSummary(tx, partner.id);
        if (!isWithdrawalAmountAllowed(requestedAmount, available)) {
          fail(`${partnerPath}/payouts`, "The request exceeds your available wallet balance after pending requests.");
        }
        const payout = await tx.payoutRequest.create({
          data: {
            partnerUserId: partner.id,
            amount: requestedAmount,
            idempotencyKey: parsed.data.idempotencyKey,
            method: parsed.data.method,
            upiIdEncrypted: parsed.data.method === "UPI" ? encryptField(parsed.data.upiId) : null,
            accountHolderName: parsed.data.method === "BANK" ? parsed.data.accountHolderName : null,
            bankName: parsed.data.method === "BANK" ? parsed.data.bankName : null,
            accountNumberEncrypted: parsed.data.method === "BANK" ? encryptField(parsed.data.accountNumber) : null,
            ifscCode: parsed.data.method === "BANK" ? parsed.data.ifscCode : null,
            acknowledgedAt: new Date(),
          },
        });
        await writeAudit(tx, partner.id, "CREATE", "PayoutRequest", payout.id, {
          amount: requestedAmount.toFixed(2),
          method: parsed.data.method,
        });
        const admins = await tx.user.findMany({
          where: { role: "ADMIN", status: "ACTIVE" },
          select: { id: true },
        });
        if (admins.length) {
          await tx.notification.createMany({
            data: admins.map((admin) => ({
              userId: admin.id,
              title: "Withdrawal request received",
              message: `A partner submitted a ${parsed.data.method} request for ₹${requestedAmount.toFixed(2)}.`,
            })),
          });
        }
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      fail(`${partnerPath}/payouts`, "Your balance changed while submitting. Refresh and try again.");
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      fail(`${partnerPath}/payouts`, "This withdrawal request was already submitted.");
    }
    throw error;
  }
  revalidatePath(`${partnerPath}/payouts`);
  revalidatePath(`${adminPath}/payouts`);
  redirect(`${partnerPath}/payouts?notice=Manual%20withdrawal%20request%20submitted.%20No%20money%20was%20transferred.`);
}

export async function reviewPayout(formData: FormData) {
  const actor = await requireRole(["ADMIN"]);
  const payoutId = formString(formData, "payoutId");
  const status = formString(formData, "status");
  if (status !== "APPROVED" && status !== "REJECTED") {
    fail(`${adminPath}/payouts`, "Choose Approve or Reject. Payments require a separate confirmation.");
  }
  const existing = await prisma.payoutRequest.findUnique({
    where: { id: payoutId },
    select: { id: true, status: true, partnerUserId: true },
  });
  if (!existing || existing.status !== "PENDING") {
    fail(`${adminPath}/payouts`, "This payout request cannot move to that status.");
  }
  await prisma.$transaction(async (tx) => {
    const updated = await tx.payoutRequest.updateMany({
      where: { id: existing.id, status: existing.status },
      data: { status, reviewedById: actor.id, reviewedAt: new Date() },
    });
    if (!updated.count) fail(`${adminPath}/payouts`, "The request changed while being reviewed. Refresh and retry.");
    await writeAudit(tx, actor.id, "REVIEW", "PayoutRequest", existing.id, { status, manualPaymentOnly: true });
    await tx.notification.create({
      data: {
        userId: existing.partnerUserId,
        title: "Withdrawal request updated",
        message: status === "APPROVED"
          ? "Your withdrawal request was approved for manual processing. No money was transferred by DigiSathi."
          : "Your withdrawal request was rejected.",
      },
    });
  });
  revalidatePath(`${adminPath}/payouts`);
  revalidatePath(`${partnerPath}/payouts`);
  redirect(`${adminPath}/payouts?notice=Withdrawal%20request%20reviewed.`);
}

const payoutConfirmationSchema = z.object({
  payoutId: z.string().min(1),
  amount: z.string().regex(/^\d{1,10}(\.\d{1,2})?$/),
  reference: z.string().trim().max(120),
  idempotencyKey: z.string().regex(/^[a-f0-9]{32}$/),
});

export async function confirmPayoutPayment(formData: FormData) {
  const admin = await requireRole(["ADMIN"]);
  const parsed = payoutConfirmationSchema.safeParse({
    payoutId: formString(formData, "payoutId"),
    amount: formString(formData, "amount"),
    reference: formString(formData, "reference"),
    idempotencyKey: formString(formData, "idempotencyKey"),
  });
  const path = `${adminPath}/payouts`;
  if (!parsed.success) fail(path, "Enter a valid payment amount, reference, and confirmation token.");
  const paymentAmount = new Prisma.Decimal(parsed.data.amount);
  if (!paymentAmount.greaterThan(0)) fail(path, "The paid amount must be greater than zero.");

  try {
    await prisma.$transaction(async (tx) => {
      const previousPayment = await tx.payoutPayment.findUnique({
        where: { idempotencyKey: parsed.data.idempotencyKey },
        select: { payoutRequestId: true, amount: true, reference: true },
      });
      if (previousPayment) {
        if (
          previousPayment.payoutRequestId !== parsed.data.payoutId ||
          !previousPayment.amount.equals(paymentAmount) ||
          previousPayment.reference !== (parsed.data.reference || null)
        ) {
          fail(path, "This confirmation token was already used for a different payment.");
        }
        return;
      }

      const payout = await tx.payoutRequest.findUnique({
        where: { id: parsed.data.payoutId },
        select: {
          id: true,
          amount: true,
          paidAmount: true,
          status: true,
          partnerUserId: true,
        },
      });
      if (!payout || !["APPROVED", "PARTIALLY_PAID"].includes(payout.status)) {
        fail(path, "Only approved, unpaid requests can be confirmed.");
      }
      const remainingRequest = payout.amount.minus(payout.paidAmount);
      if (paymentAmount.greaterThan(remainingRequest)) {
        fail(path, "The confirmed amount cannot exceed the remaining requested amount.");
      }
      const balance = await getWalletBalance(tx, payout.partnerUserId);
      const otherRequests = await tx.payoutRequest.findMany({
        where: {
          partnerUserId: payout.partnerUserId,
          id: { not: payout.id },
          status: { in: ["PENDING", "APPROVED", "PARTIALLY_PAID"] },
        },
        select: { amount: true, paidAmount: true },
      });
      const otherReservations = otherRequests.reduce(
        (sum, request) => sum.plus(request.amount.minus(request.paidAmount)),
        new Prisma.Decimal(0),
      );
      if (paymentAmount.greaterThan(balance.minus(otherReservations))) {
        fail(path, "The confirmed payment would overdraw the wallet or a reserved request.");
      }

      const commissions = await tx.commission.findMany({
        where: { partnerUserId: payout.partnerUserId, status: "APPROVED" },
        include: { payoutAllocations: { select: { amount: true } } },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      });
      const eligible = commissions.map((commission) => ({
        commission,
        allocated: commission.payoutAllocations.reduce(
          (total, allocation) => total.plus(allocation.amount),
          new Prisma.Decimal(0),
        ),
      }));
      const allocationPlan = allocatePaymentAcrossCommissions(
        paymentAmount,
        eligible.map(({ commission, allocated }) => ({
          commissionId: commission.id,
          leadId: commission.leadId,
          amount: commission.amount,
          allocated,
        })),
      );
      if (allocationPlan.unallocated.greaterThan(0)) {
        fail(path, "The wallet ledger does not reconcile with approved commissions; no payment was recorded.");
      }

      const payment = await tx.payoutPayment.create({
        data: {
          payoutRequestId: payout.id,
          amount: paymentAmount,
          reference: parsed.data.reference || null,
          idempotencyKey: parsed.data.idempotencyKey,
          confirmedById: admin.id,
        },
      });

      for (const allocation of allocationPlan.allocations) {
        await tx.payoutAllocation.create({
          data: {
            payoutPaymentId: payment.id,
            commissionId: allocation.commissionId,
            amount: allocation.amount,
          },
        });
        const commission = eligible.find(
          ({ commission: item }) => item.id === allocation.commissionId,
        )?.commission;
        if (!commission) {
          throw new Error("Payment allocation referenced a commission that was not loaded.");
        }
        const previouslyAllocated = commission.payoutAllocations.reduce(
          (total, entry) => total.plus(entry.amount),
          new Prisma.Decimal(0),
        );
        const remainingCommission = commission.amount.minus(previouslyAllocated);
        if (allocation.amount.equals(remainingCommission)) {
          await tx.commission.update({
            where: { id: commission.id },
            data: { status: "PAID" },
          });
          const outstandingCommissions = await tx.commission.count({
            where: { leadId: commission.leadId, status: { in: ["APPROVED", "PENDING"] } },
          });
          if (!outstandingCommissions) {
            const paidLead = await tx.lead.updateMany({
              where: { id: commission.leadId, status: "APPROVED" },
              data: { status: "PAID" },
            });
            if (paidLead.count) {
              await writeAudit(tx, admin.id, "LEAD_STATUS_CHANGED", "Lead", commission.leadId, {
                from: "APPROVED",
                to: "PAID",
              });
            }
          }
        }
      }

      await tx.walletTransaction.create({
        data: {
          partnerUserId: payout.partnerUserId,
          type: "DEBIT",
          amount: paymentAmount,
          payoutPaymentId: payment.id,
          actorId: admin.id,
          idempotencyKey: `payout-debit:${parsed.data.idempotencyKey}`,
          description: `Manual payment confirmation for request ${payout.id}`,
        },
      });

      const newPaidAmount = payout.paidAmount.plus(paymentAmount);
      const fullyPaid = newPaidAmount.greaterThanOrEqualTo(payout.amount);
      const updated = await tx.payoutRequest.updateMany({
        where: {
          id: payout.id,
          status: payout.status,
          paidAmount: payout.paidAmount,
        },
        data: {
          paidAmount: newPaidAmount,
          status: fullyPaid ? "PAID" : "PARTIALLY_PAID",
          paymentReference: parsed.data.reference || null,
          paidAt: fullyPaid ? new Date() : null,
          confirmedById: admin.id,
        },
      });
      if (!updated.count) fail(path, "The payout request changed during confirmation. Refresh and retry.");

      await writeAudit(tx, admin.id, "CONFIRM_PAYMENT", "PayoutRequest", payout.id, {
        amount: paymentAmount.toFixed(2),
        reference: parsed.data.reference || null,
        fullyPaid,
        manualPaymentOnly: true,
      });
      await tx.notification.create({
        data: {
          userId: payout.partnerUserId,
          title: fullyPaid ? "Withdrawal marked paid" : "Partial withdrawal recorded",
          message: `₹${paymentAmount.toFixed(2)} was recorded as a manual payment. DigiSathi did not transfer funds.`,
        },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      fail(path, "The partner balance changed during confirmation. Refresh and retry.");
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      fail(path, "This payment confirmation was already recorded.");
    }
    throw error;
  }

  revalidatePath(path);
  revalidatePath(`${partnerPath}/payouts`);
  revalidatePath(`${partnerPath}/commissions`);
  revalidatePath(`${partnerPath}/leads`);
  revalidatePath(`${adminPath}/reports`);
  redirect(`${path}?notice=Manual%20payment%20confirmation%20recorded.%20No%20money%20was%20transferred%20by%20DigiSathi.`);
}

const profileSchema = z.object({
  name: z.string().trim().min(2).max(100),
  businessName: z.string().trim().max(120),
  department: z.string().trim().max(120),
  address: z.string().trim().max(500),
  phone: z.string().trim().max(16),
  panNumber: z.string().trim().max(10).toUpperCase(),
});

export async function updateOwnProfile(formData: FormData) {
  const user = await requireRole(["EMPLOYEE", "PARTNER"]);
  const parsed = profileSchema.safeParse({
    name: formString(formData, "name"),
    businessName: formString(formData, "businessName"),
    department: formString(formData, "department"),
    address: formString(formData, "address"),
    phone: formString(formData, "phone"),
    panNumber: formString(formData, "panNumber"),
  });
  const path = user.role === "EMPLOYEE" ? `${employeePath}/profile` : `${partnerPath}/profile`;
  if (!parsed.success) fail(path, "Enter a valid name and profile details.");
  if (
    user.role === "PARTNER" &&
    (parsed.data.address.length < 5 ||
      !/^\+?[1-9]\d{7,14}$/.test(parsed.data.phone) ||
      (parsed.data.panNumber !== "" &&
        !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(parsed.data.panNumber)))
  ) {
    fail(path, "Enter an address, valid phone number, and valid PAN before submitting verification.");
  }
  try {
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          name: parsed.data.name,
        },
      });
      if (user.role === "EMPLOYEE") {
        await tx.employeeProfile.upsert({
          where: { userId: user.id },
          update: { department: parsed.data.department || null },
          create: { userId: user.id, department: parsed.data.department || null },
        });
      } else {
        const existingProfile = await tx.partnerProfile.findUnique({
          where: { userId: user.id },
          select: { panEncrypted: true },
        });
        if (!existingProfile?.panEncrypted && !parsed.data.panNumber) {
          fail(path, "Enter a valid PAN before submitting your profile for verification.");
        }
        await tx.partnerProfile.upsert({
          where: { userId: user.id },
          update: {
            businessName: parsed.data.businessName || null,
            address: parsed.data.address,
            phoneEncrypted: encryptField(parsed.data.phone),
            ...(parsed.data.panNumber
              ? { panEncrypted: encryptField(parsed.data.panNumber) }
              : {}),
            verificationStatus: "PENDING",
            verificationSubmittedAt: new Date(),
            verificationReviewedAt: null,
            verificationReviewerId: null,
            verificationReason: null,
          },
          create: {
            userId: user.id,
            businessName: parsed.data.businessName || null,
            address: parsed.data.address,
            phoneEncrypted: encryptField(parsed.data.phone),
            panEncrypted: encryptField(parsed.data.panNumber),
            verificationStatus: "PENDING",
            verificationSubmittedAt: new Date(),
          },
        });
        await writeAudit(tx, user.id, "SUBMIT_FOR_VERIFICATION", "PartnerProfile", user.id);
        const assignments = await tx.employeePartner.findMany({
          where: { partnerUserId: user.id },
          select: { employeeUserId: true },
        });
        if (assignments.length) {
          await tx.notification.createMany({
            data: assignments.map(({ employeeUserId }) => ({
              userId: employeeUserId,
              title: "Partner profile submitted",
              message: "An assigned Partner submitted profile details for verification.",
            })),
          });
        }
      }
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      fail(path, "That email address is already in use.");
    }
    throw error;
  }
  finish(path, "Profile updated.");
}

export async function reviewPartnerProfile(formData: FormData) {
  const employee = await requireRole(["EMPLOYEE"]);
  const partnerUserId = formString(formData, "partnerUserId");
  const decision = formString(formData, "decision");
  const reason = formString(formData, "reason").slice(0, 500);
  const path = `${employeePath}/partners`;
  const decisions = ["APPROVED", "REJECTED", "CORRECTIONS_REQUESTED"] as const;
  if (!decisions.includes(decision as (typeof decisions)[number])) {
    fail(path, "Choose a valid verification decision.");
  }
  if (decision !== "APPROVED" && reason.length < 5) {
    fail(path, "Provide a clear reason of at least five characters.");
  }

  await prisma.$transaction(async (tx) => {
    const assignment = await tx.employeePartner.findFirst({
      where: {
        employeeUserId: employee.id,
        partnerUserId,
        partner: { status: "ACTIVE" },
      },
      select: { id: true },
    });
    if (!assignment) fail(path, "Partner is not assigned to you.");

    const updated = await tx.partnerProfile.updateMany({
      where: { userId: partnerUserId, verificationStatus: "PENDING" },
      data: {
        verificationStatus: decision as "APPROVED" | "REJECTED" | "CORRECTIONS_REQUESTED",
        verificationReviewerId: employee.id,
        verificationReviewedAt: new Date(),
        verificationReason: decision === "APPROVED" ? null : reason,
      },
    });
    if (!updated.count) fail(path, "No pending profile submission was found.");

    await writeAudit(tx, employee.id, "PROFILE_VERIFICATION", "PartnerProfile", partnerUserId, {
      decision,
    });
    await tx.notification.create({
      data: {
        userId: partnerUserId,
        title: "Partner profile reviewed",
        message: decision === "APPROVED"
          ? "Your profile is verified."
          : `Your profile needs attention: ${reason}`,
      },
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  revalidatePath(path);
  revalidatePath(`${partnerPath}/profile`);
  redirect(`${path}?notice=Partner%20profile%20reviewed.`);
}

export async function savePlatformSetting(formData: FormData) {
  const actor = await requireRole(["ADMIN"]);
  const key = formString(formData, "key");
  const value = formString(formData, "value");
  const allowedKeys = ["support_email"];
  if (!allowedKeys.includes(key) || !value || value.length > 200) {
    fail(`${adminPath}/settings`, "Enter a valid support email address.");
  }
  if (!z.string().email().max(254).safeParse(value).success) {
    fail(`${adminPath}/settings`, "Enter a valid support email address.");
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

export async function updateAdminProfile(formData: FormData) {
  const admin = await requireRole(["ADMIN"]);
  const parsed = z.object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
  }).safeParse({
    name: formString(formData, "name"),
    email: formString(formData, "email"),
  });
  const path = `${adminPath}/profile`;
  if (!parsed.success) fail(path, "Enter a valid name and email address.");
  try {
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: admin.id },
        data: parsed.data,
      });
      await writeAudit(tx, admin.id, "UPDATE", "User", admin.id, {
        role: "ADMIN",
        emailChanged: parsed.data.email !== admin.email,
      });
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      fail(path, "That email address is already in use.");
    }
    throw error;
  }
  revalidatePath(path);
  revalidatePath(adminPath);
  redirect(`${path}?notice=Profile%20updated.`);
}

const announcementSchema = z.object({
  audience: z.enum(["ALL_PARTNERS", "ONE_PARTNER"]),
  partnerUserId: z.string().max(64),
  announcementType: z.enum(["PLATFORM", "CAMPAIGN", "PRODUCT"]),
  campaignId: z.string().max(64),
  productId: z.string().max(64),
  title: z.string().trim().min(2).max(100),
  message: z.string().trim().min(5).max(1000),
});

export async function sendAnnouncement(formData: FormData) {
  const admin = await requireRole(["ADMIN"]);
  const parsed = announcementSchema.safeParse({
    audience: formString(formData, "audience"),
    partnerUserId: formString(formData, "partnerUserId"),
    announcementType: formString(formData, "announcementType"),
    campaignId: formString(formData, "campaignId"),
    productId: formString(formData, "productId"),
    title: formString(formData, "title"),
    message: formString(formData, "message"),
  });
  const path = `${adminPath}/announcements`;
  if (!parsed.success) fail(path, "Enter a title and message, and choose a valid Partner audience.");

  let contextLabel = "";
  if (parsed.data.announcementType === "CAMPAIGN") {
    if (parsed.data.productId) fail(path, "Choose either a campaign or product announcement.");
    const campaign = await prisma.campaign.findFirst({
      where: { id: parsed.data.campaignId, status: "ACTIVE" },
      select: { name: true },
    });
    if (!campaign) fail(path, "Choose an active campaign for this announcement.");
    contextLabel = `Campaign · ${campaign.name}`;
  } else if (parsed.data.announcementType === "PRODUCT") {
    if (parsed.data.campaignId) fail(path, "Choose either a campaign or product announcement.");
    const product = await prisma.product.findFirst({
      where: { id: parsed.data.productId, active: true },
      select: { name: true },
    });
    if (!product) fail(path, "Choose a live product for this announcement.");
    contextLabel = `Product · ${product.name}`;
  } else if (parsed.data.campaignId || parsed.data.productId) {
    fail(path, "Remove campaign or product selection from a platform announcement.");
  }

  const recipients = await prisma.user.findMany({
    where: {
      role: "PARTNER",
      status: "ACTIVE",
      ...(parsed.data.audience === "ONE_PARTNER"
        ? { id: parsed.data.partnerUserId }
        : {}),
    },
    select: { id: true },
  });
  if (parsed.data.audience === "ONE_PARTNER" && !recipients.length) {
    fail(path, "Choose an active Partner account.");
  }

  await prisma.$transaction(async (tx) => {
    if (recipients.length) {
      await tx.notification.createMany({
        data: recipients.map(({ id }) => ({
          userId: id,
          title: contextLabel
            ? `${contextLabel}: ${parsed.data.title}`
            : parsed.data.title,
          message: parsed.data.message,
        })),
      });
    }
    await writeAudit(tx, admin.id, "SEND_ANNOUNCEMENT", "Notification", "partners", {
      audience: parsed.data.audience,
      announcementType: parsed.data.announcementType,
      ...(parsed.data.campaignId ? { campaignId: parsed.data.campaignId } : {}),
      ...(parsed.data.productId ? { productId: parsed.data.productId } : {}),
      recipientCount: recipients.length,
    });
  });
  revalidatePath(path);
  revalidatePath(`${partnerPath}/notifications`);
  redirect(`${path}?notice=Announcement%20sent%20to%20${recipients.length}%20Partner(s).`);
}

export async function markNotificationRead(formData: FormData) {
  const user = await requireRole(["ADMIN", "EMPLOYEE", "PARTNER"]);
  const notificationId = formString(formData, "notificationId");
  if (!notificationId) fail(`/${user.role.toLowerCase()}/notifications`, "Choose a valid notification.");
  const notification = await prisma.notification.findFirst({
    where: { id: notificationId, userId: user.id },
    select: { readAt: true },
  });
  const path = `/${user.role.toLowerCase()}/notifications`;
  if (!notification) fail(path, "Notification not found.");
  if (!notification.readAt) {
    await prisma.notification.updateMany({
      where: { id: notificationId, userId: user.id, readAt: null },
      data: { readAt: new Date() },
    });
  }
  revalidatePath(path);
  redirect(`${path}?notice=Notification%20updated.`);
}
