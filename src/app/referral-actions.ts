"use server";

import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import { redirect } from "next/navigation";
import { z } from "zod";
import { encryptField } from "@/lib/field-encryption";
import { requireRole } from "@/lib/auth/permissions";
import { prisma } from "@/lib/prisma";
import { createReferralUrl, hashReferralToken } from "@/lib/referral-links";
import { publicReferralSchema } from "@/lib/public-referral";

function publicReferralError(token: string, message: string): never {
  redirect(`/refer/${token}?error=${encodeURIComponent(message)}`);
}

export async function createProductReferralLink(
  productId: string,
): Promise<{ ok: true; url: string } | { ok: false; message: string }> {
  const partner = await requireRole(["PARTNER"]);
  const parsedProductId = z.string().min(1).max(64).safeParse(productId);
  if (!parsedProductId.success) {
    return { ok: false, message: "Choose an available product." };
  }
  const product = await prisma.product.findFirst({
    where: { id: parsedProductId.data, active: true },
    select: { id: true },
  });
  if (!product) {
    return { ok: false, message: "This product is no longer available." };
  }

  const baseUrl = process.env.NEXTAUTH_URL;
  if (!baseUrl) {
    return { ok: false, message: "Referral sharing is not configured. Contact support." };
  }

  const token = randomBytes(32).toString("hex");
  const tokenHash = hashReferralToken(token);
  if (!tokenHash) {
    return { ok: false, message: "Unable to create a secure referral link. Please try again." };
  }
  let url: string;
  try {
    url = createReferralUrl(baseUrl, token);
  } catch (error) {
    if (error instanceof Error) {
      return { ok: false, message: "Referral sharing is not configured. Contact support." };
    }
    throw error;
  }
  const createdAt = new Date();
  let created: boolean;
  try {
    created = await prisma.$transaction(async (tx) => {
      const recentLinks = await tx.referralLink.count({
        where: {
          partnerUserId: partner.id,
          createdAt: { gte: new Date(createdAt.getTime() - 60 * 60 * 1000) },
        },
      });
      if (recentLinks >= 20) {
        return false;
      }
      const link = await tx.referralLink.create({
        data: {
          tokenHash,
          partnerUserId: partner.id,
          productId: product.id,
          expiresAt: new Date(createdAt.getTime() + 7 * 24 * 60 * 60 * 1000),
        },
        select: { id: true, expiresAt: true },
      });
      await tx.auditLog.create({
        data: {
          actorId: partner.id,
          action: "CREATE_REFERRAL_LINK",
          entity: "ReferralLink",
          entityId: link.id,
          metadata: {
            productId: product.id,
            expiresAt: link.expiresAt.toISOString(),
          },
        },
      });
      return true;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      return { ok: false, message: "Unable to create a link right now. Please try again." };
    }
    throw error;
  }
  if (!created) {
    return { ok: false, message: "You have reached the referral-link limit. Try again later." };
  }
  return { ok: true, url };
}

export async function submitSharedReferral(formData: FormData) {
  const token = typeof formData.get("token") === "string"
    ? String(formData.get("token")).trim()
    : "";
  const tokenHash = hashReferralToken(token);
  if (!tokenHash) redirect("/refer/unavailable");

  const parsed = publicReferralSchema.safeParse({
    token,
    customerName: formData.get("customerName"),
    customerPhone: formData.get("customerPhone"),
    customerState: formData.get("customerState"),
    customerDistrict: formData.get("customerDistrict"),
    customerPinCode: formData.get("customerPinCode"),
    customerConsent: formData.get("customerConsent"),
  });
  if (!parsed.success) {
    publicReferralError(token, "Check the form details and confirm consent before submitting.");
  }

  const now = new Date();
  try {
    await prisma.$transaction(async (tx) => {
      const link = await tx.referralLink.findFirst({
        where: {
          tokenHash,
          consumedAt: null,
          leadId: null,
          expiresAt: { gt: now },
          partner: { status: "ACTIVE" },
          product: { active: true },
        },
        select: {
          id: true,
          partnerUserId: true,
          productId: true,
          product: {
            select: {
              name: true,
              category: true,
              commissionType: true,
              commissionAmount: true,
            },
          },
        },
      });
      if (!link) {
        publicReferralError(token, "This referral link has expired or was already used.");
      }

      const claim = await tx.referralLink.updateMany({
        where: {
          id: link.id,
          consumedAt: null,
          leadId: null,
          expiresAt: { gt: now },
        },
        data: { consumedAt: now },
      });
      if (!claim.count) {
        publicReferralError(token, "This referral link has expired or was already used.");
      }

      const assignedEmployee = await tx.employeePartner.findFirst({
        where: {
          partnerUserId: link.partnerUserId,
          employee: { status: "ACTIVE" },
        },
        orderBy: { assignedAt: "asc" },
        select: { employeeUserId: true },
      });
      const leadId = randomBytes(16).toString("hex");
      const leadCode = `DS-${randomBytes(6).toString("hex").toUpperCase()}`;
      await tx.lead.create({
        data: {
          id: leadId,
          leadCode,
          partnerUserId: link.partnerUserId,
          assignedEmployeeId: assignedEmployee?.employeeUserId,
          productId: link.productId,
          customerLabel: leadCode,
          customerName: encryptField(parsed.data.customerName),
          customerPhoneEncrypted: encryptField(parsed.data.customerPhone),
          customerState: encryptField(parsed.data.customerState),
          customerDistrict: encryptField(parsed.data.customerDistrict),
          customerPinCode: encryptField(parsed.data.customerPinCode),
          productNameSnapshot: link.product.name,
          productCategorySnapshot: link.product.category,
          commissionTypeSnapshot: link.product.commissionType,
          commissionAmountSnapshot: link.product.commissionAmount,
          status: "RAW",
        },
      });
      await tx.referral.create({
        data: { leadId, partnerUserId: link.partnerUserId, consentedAt: now },
      });
      await tx.referralLink.update({
        where: { id: link.id },
        data: { leadId },
      });
      await tx.auditLog.create({
        data: {
          action: "PUBLIC_REFERRAL_SUBMITTED",
          entity: "Lead",
          entityId: leadId,
          metadata: {
            productId: link.productId,
            referralLinkId: link.id,
            leadCode,
          },
        },
      });
      if (assignedEmployee) {
        await tx.notification.create({
          data: {
            userId: assignedEmployee.employeeUserId,
            title: "New referral assigned",
            message: `Lead ${leadCode} is ready for review.`,
          },
        });
      }
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
      publicReferralError(token, "This referral was submitted at the same time elsewhere. Check whether it was received.");
    }
    throw error;
  }

  redirect("/refer/received");
}
