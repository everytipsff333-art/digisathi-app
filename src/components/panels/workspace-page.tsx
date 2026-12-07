import Link from "next/link";
import Image from "next/image";
import { randomBytes } from "node:crypto";
import { notFound, unstable_rethrow } from "next/navigation";
import { Prisma, type Role, type WalletTransactionType } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logServerError } from "@/lib/server-error";
import { requireRole } from "@/lib/auth/permissions";
import {
  decryptField,
  decryptStoredField,
  maskSensitiveValue,
} from "@/lib/field-encryption";
import { getWalletSummary } from "@/lib/wallet";
import { parseDateRange } from "@/lib/reporting";
import {
  getEmployeeFollowUpScope,
  getEmployeeLeadScope,
} from "@/lib/employee-scope";
import {
  assignLead,
  assignPartner,
  confirmPayoutPayment,
  createCampaign,
  createEmployee,
  createPartner,
  createProduct,
  recordFollowUp,
  reviewEmployeeLead,
  reviewCommission,
  reviewPayout,
  reviewPartnerProfile,
  savePlatformSetting,
  setCampaignStatus,
  setLeadStatus,
  submitReferral,
  toggleProduct,
  toggleUserStatus,
  unassignPartner,
  updateAdminProfile,
  updateCampaign,
  updateManagedUser,
  updateOwnProfile,
  updateProduct,
  markNotificationRead,
  sendAnnouncement,
} from "@/app/actions";
import { ConfirmSubmitButton } from "@/components/panels/confirm-submit-button";
import { FormSubmitButton } from "@/components/panels/form-submit-button";
import { WithdrawalRequestForm } from "@/components/panels/withdrawal-request-form";
import { ProductShareButton } from "@/components/panels/product-share-button";
import {
  getProductCategory,
  getProductCategoryAliases,
  productCategories,
} from "@/lib/product-categories";

type SearchParams = {
  q?: string;
  category?: string;
  status?: string;
  sort?: string;
  page?: string;
  from?: string;
  to?: string;
  partnerId?: string;
  productId?: string;
  followUpPeriod?: string;
  notice?: string;
  error?: string;
};

type TableRow = {
  id: string;
  primary: string;
  secondary: string;
  status: string;
  date: Date;
  userRole?: "EMPLOYEE" | "PARTNER";
  userName?: string;
  email?: string;
  department?: string;
  businessName?: string;
  partnerVerificationStatus?: string;
  partnerVerificationReason?: string | null;
  partnerAddress?: string | null;
  partnerPhone?: string;
  partnerHasPan?: boolean;
  partnerPanMasked?: string;
  assignments?: { employeeUserId: string; employeeName: string }[];
  category?: string;
  description?: string;
  commissionAmount?: string;
  commissionType?: "FIXED" | "PERCENTAGE";
  imageUrl?: string | null;
  termsAndConditions?: string;
  payoutExplanation?: string;
  payoutAmount?: string;
  paidAmount?: string;
  payoutMethod?: string;
  payoutDetails?: string;
  payoutPayments?: string;
  notificationIsRead?: boolean;
};

const pageDetails: Record<string, { title: string; description: string }> = {
  employees: { title: "Employee management", description: "Manage employee access and partner assignments." },
  partners: { title: "Partner management", description: "Manage partner accounts and employee coverage." },
  products: { title: "Product management", description: "Manage live offer details, categories, and partner payouts." },
  campaigns: { title: "Campaign management", description: "Create campaigns and control their availability." },
  announcements: { title: "Partner announcements", description: "Send an individual or platform-wide message to active Partners." },
  notifications: { title: "Notifications", description: "Messages addressed to your account." },
  team: { title: "My team", description: "Employees currently assigned to support your partner account." },
  leads: { title: "Lead management", description: "Review the referral pipeline and manage authorized lead actions." },
  audit: { title: "Audit log", description: "Review recent administrative and workflow events without exposing secrets." },
  followups: { title: "Follow-up management", description: "Log structured follow-up outcomes for leads assigned to you." },
  commissions: { title: "Commission management", description: "Review partner earnings from completed referrals." },
  payouts: { title: "Payout management", description: "Review requests and record confirmed manual payments." },
  referrals: { title: "My referrals", description: "Submit a referral using a pseudonymous label and track its progress." },
  reports: { title: "Business reports", description: "Live summaries calculated from records currently in this database." },
  performance: { title: "Performance", description: "Your assigned partner and lead activity from this database." },
  profile: { title: "My profile", description: "Update permitted profile information for your account." },
  settings: { title: "Platform settings", description: "Manage the demo platform's explicitly supported settings." },
};

const sectionStatus: Record<string, string[]> = {
  employees: ["ACTIVE", "SUSPENDED"],
  partners: ["ACTIVE", "SUSPENDED"],
  products: ["ACTIVE", "INACTIVE"],
  campaigns: ["DRAFT", "ACTIVE", "PAUSED", "COMPLETED"],
  leads: ["RAW", "NEW", "ASSIGNED", "CONTACTED", "IN_PROGRESS", "PENDING", "APPROVED", "REJECTED", "ACTION_REQUIRED", "COMPLETED", "PAID"],
  commissions: ["PENDING", "APPROVED", "REJECTED", "PAID"],
  payouts: ["PENDING", "APPROVED", "PARTIALLY_PAID", "REJECTED", "PAID"],
  notifications: ["UNREAD", "READ"],
};

const formatStatus = (status: string) =>
  status
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");

const dateLabel = (date: Date) =>
  new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(date);

function auditMetadataLabel(metadata: Prisma.JsonValue | null) {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return "No safe metadata";
  }
  const allowedKeys = new Set([
    "role",
    "status",
    "active",
    "from",
    "to",
    "amount",
    "approvedAmount",
    "creditedAmount",
    "creditOption",
    "method",
    "audience",
    "announcementType",
    "campaignId",
    "recipientCount",
    "reassignedTo",
    "productId",
    "leadCode",
    "expiresAt",
    "fullyPaid",
    "manualPaymentOnly",
    "decision",
  ]);
  const entries = Object.entries(metadata)
    .filter(([key, value]) => allowedKeys.has(key) && value !== null && typeof value !== "object")
    .slice(0, 6);
  return entries.length
    ? entries.map(([key, value]) => `${key}: ${String(value).slice(0, 80)}`).join(" · ")
    : "No safe metadata";
}

function getWhereSearch(q: string) {
  return q ? { contains: q, mode: "insensitive" as const } : undefined;
}

function queryHref(
  section: string,
  page: number,
  search: Pick<
    SearchParams,
    "q" | "status" | "sort" | "category" | "from" | "to" | "partnerId" | "productId" | "followUpPeriod"
  >,
) {
  const params = new URLSearchParams();
  if (search.q) params.set("q", search.q);
  if (search.status) params.set("status", search.status);
  if (search.sort) params.set("sort", search.sort);
  if (search.category) params.set("category", search.category);
  if (search.from) params.set("from", search.from);
  if (search.to) params.set("to", search.to);
  if (search.partnerId) params.set("partnerId", search.partnerId);
  if (search.productId) params.set("productId", search.productId);
  if (search.followUpPeriod) params.set("followUpPeriod", search.followUpPeriod);
  params.set("page", String(page));
  return `/` + section + `?${params.toString()}`;
}

function Field({
  label,
  name,
  required = false,
  type = "text",
  inputMode,
  placeholder,
  defaultValue,
  maxLength,
}: {
  label: string;
  name: string;
  required?: boolean;
  type?: string;
  inputMode?: "numeric" | "decimal" | "tel" | "text" | "email";
  placeholder?: string;
  defaultValue?: string;
  maxLength?: number;
}) {
  return (
    <label className="field-label">
      {label}
      <input
        className="form-control"
        defaultValue={defaultValue}
        maxLength={maxLength ?? (name === "description" ? 500 : 120)}
        name={name}
        inputMode={inputMode}
        placeholder={placeholder}
        required={required}
        type={type}
      />
    </label>
  );
}

function StatusPill({ status }: { status: string }) {
  return (
    <span className="status-pill" data-status={formatStatus(status)}>
      {formatStatus(status)}
    </span>
  );
}

function StatusFilter({
  section,
  value,
  options,
}: {
  section: string;
  value?: string;
  options: string[];
}) {
  return (
    <label className="field-label filter-field">
      Status
      <select className="form-control" defaultValue={value ?? ""} name="status">
        <option value="">All statuses</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {formatStatus(option)}
          </option>
        ))}
      </select>
      <input name="section" type="hidden" value={section} />
    </label>
  );
}

type WorkspacePageProps = {
  role: Role;
  section: string;
  searchParams: Promise<SearchParams>;
};

export async function WorkspacePage(props: WorkspacePageProps) {
  try {
    return await renderWorkspacePage(props);
  } catch (error) {
    unstable_rethrow(error);
    logServerError(`workspace:${props.role.toLowerCase()}/${props.section}`, error);
    throw error;
  }
}

async function renderWorkspacePage({ role, section, searchParams }: WorkspacePageProps) {
  const actor = await requireRole([role]);
  const details = pageDetails[section];
  if (!details) notFound();

  const params = await searchParams;
  const q = (params.q ?? "").trim().slice(0, 80);
  const validStatuses =
    role === "PARTNER" && (section === "products" || section === "campaigns")
      ? []
      : sectionStatus[section] ?? [];
  const status = validStatuses.includes(params.status ?? "") ? params.status : undefined;
  const parsedReportRange = parseDateRange(params.from ?? null, params.to ?? null);
  const reportDateWhere = parsedReportRange.ok &&
    (parsedReportRange.from || parsedReportRange.toExclusive)
    ? {
        createdAt: {
          ...(parsedReportRange.from ? { gte: parsedReportRange.from } : {}),
          ...(parsedReportRange.toExclusive ? { lt: parsedReportRange.toExclusive } : {}),
        },
      }
    : {};
  const category = role === "PARTNER"
    ? getProductCategory(params.category ?? "")
    : undefined;
  const page = Math.max(1, Math.min(10000, Number.parseInt(params.page ?? "1", 10) || 1));
  const take = 10;
  const skip = (page - 1) * take;
  const search = getWhereSearch(q);
  const order = params.sort === "oldest" ? "asc" : "desc";
  let rows: TableRow[] = [];
  let total = 0;
  let profile: {
    name: string;
    email: string;
    department?: string | null;
    businessName?: string | null;
    address?: string | null;
    phone?: string;
    verificationStatus?: string;
    verificationReason?: string | null;
    hasPan?: boolean;
  } | null = null;
  let walletSummary: Awaited<ReturnType<typeof getWalletSummary>> | null = null;
  let supportEmail = "";
  let walletTransactions: {
    id: string;
    type: WalletTransactionType;
    amount: Prisma.Decimal;
    description: string;
    createdAt: Date;
  }[] = [];
  let employeeOptions: { id: string; name: string }[] = [];
  let partnerOptions: { id: string; name: string }[] = [];
  let productOptions: { id: string; name: string }[] = [];
  let campaignOptions: { id: string; name: string }[] = [];
  let leadOptions: { id: string; customerLabel: string; product: { name: string } }[] = [];
  let reportMetrics: { label: string; value: string; note: string }[] = [];
  let reportRows: TableRow[] = [];

  if (section === "employees") {
    const where = {
      role: "EMPLOYEE" as const,
      ...(status ? { status: status as "ACTIVE" | "SUSPENDED" } : {}),
      ...(search ? { OR: [{ name: search }, { email: search }] } : {}),
    };
    const [users, count] = await Promise.all([
      prisma.user.findMany({
        where,
        select: {
          id: true,
          name: true,
          email: true,
          status: true,
          createdAt: true,
          lastLoginAt: true,
          employeeProfile: true,
          employeeAssignments: { select: { partnerUserId: true } },
        },
        orderBy: q ? { name: order } : { createdAt: order },
        skip,
        take,
      }),
      prisma.user.count({ where }),
    ]);
    rows = users.map((user) => ({
      id: user.id,
      primary: user.name,
      secondary: `${user.email} · ${user.employeeProfile?.department ?? "No department"} · ${user.employeeAssignments.length} partners · Last login: ${user.lastLoginAt ? dateLabel(user.lastLoginAt) : "Never"}`,
      status: user.status,
      date: user.createdAt,
      userRole: "EMPLOYEE",
      userName: user.name,
      email: user.email,
      department: user.employeeProfile?.department ?? "",
    }));
    total = count;
  } else if (section === "partners") {
    const where = {
      role: "PARTNER" as const,
      ...(role === "EMPLOYEE" ? { partnerAssignments: { some: { employeeUserId: actor.id } } } : {}),
      ...(status ? { status: status as "ACTIVE" | "SUSPENDED" } : {}),
      ...(search ? { OR: [{ name: search }, { email: search }, { partnerProfile: { is: { businessName: search } } }] } : {}),
    };
    const [users, count, employees, partners] = await Promise.all([
      prisma.user.findMany({
        where,
        select: {
          id: true,
          name: true,
          email: true,
          status: true,
          createdAt: true,
          partnerProfile: true,
          partnerAssignments: {
            select: {
              employeeUserId: true,
              employee: { select: { name: true } },
            },
          },
        },
        orderBy: { createdAt: order },
        skip,
        take,
      }),
      prisma.user.count({ where }),
      role === "ADMIN"
        ? prisma.user.findMany({ where: { role: "EMPLOYEE", status: "ACTIVE" }, select: { id: true, name: true }, orderBy: { name: "asc" } })
        : Promise.resolve([]),
      role === "ADMIN"
        ? prisma.user.findMany({ where: { role: "PARTNER", status: "ACTIVE" }, select: { id: true, name: true }, orderBy: { name: "asc" } })
        : Promise.resolve([]),
    ]);
    const employeePartnerLeadGroups = role === "EMPLOYEE" && users.length
      ? await prisma.lead.groupBy({
          by: ["partnerUserId", "status"],
          where: {
            ...getEmployeeLeadScope(actor.id),
            partnerUserId: { in: users.map((user) => user.id) },
          },
          _count: { _all: true },
        })
      : [];
    const employeePartnerLeadCounts = new Map<string, { total: number; approved: number }>();
    for (const group of employeePartnerLeadGroups) {
      const counts = employeePartnerLeadCounts.get(group.partnerUserId) ?? {
        total: 0,
        approved: 0,
      };
      counts.total += group._count._all;
      if (group.status === "APPROVED" || group.status === "PAID") {
        counts.approved += group._count._all;
      }
      employeePartnerLeadCounts.set(group.partnerUserId, counts);
    }
    rows = users.map((user) => ({
      id: user.id,
      primary: user.partnerProfile?.businessName || user.name,
      secondary: `${user.email} · Employee: ${user.partnerAssignments[0]?.employee.name ?? "Unassigned"}${role === "EMPLOYEE" ? ` · Leads: ${employeePartnerLeadCounts.get(user.id)?.total ?? 0} · Approved/paid: ${employeePartnerLeadCounts.get(user.id)?.approved ?? 0}` : ""}`,
      status: user.status,
      date: user.createdAt,
      userRole: "PARTNER",
      userName: user.name,
      email: user.email,
      businessName: user.partnerProfile?.businessName ?? "",
      partnerVerificationStatus: user.partnerProfile?.verificationStatus,
      partnerVerificationReason: user.partnerProfile?.verificationReason,
      partnerAddress: user.partnerProfile?.address,
      partnerPhone: user.partnerProfile?.phoneEncrypted
        ? decryptField(user.partnerProfile.phoneEncrypted) ?? "Not provided"
        : "Not provided",
      partnerHasPan: Boolean(user.partnerProfile?.panEncrypted),
      partnerPanMasked: user.partnerProfile?.panEncrypted
        ? maskSensitiveValue(decryptField(user.partnerProfile.panEncrypted))
        : "Not provided",
      assignments: user.partnerAssignments.map((assignment) => ({
        employeeUserId: assignment.employeeUserId,
        employeeName: assignment.employee.name,
      })),
    }));
    total = count;
    employeeOptions = employees;
    partnerOptions = partners;
  } else if (section === "products") {
    const active = role === "PARTNER" ? true : status === "ACTIVE" ? true : status === "INACTIVE" ? false : undefined;
    const where = {
      ...(active === undefined ? {} : { active }),
      ...((category || search) ? {
        AND: [
          ...(category
            ? [{ category: { in: [...getProductCategoryAliases(category)], mode: "insensitive" as const } }]
            : []),
          ...(search
            ? [{ OR: [{ name: search }, { category: search }, { description: search }] }]
            : []),
        ],
      } : {}),
    };
    const [products, count] = await Promise.all([
      prisma.product.findMany({ where, orderBy: { createdAt: order }, skip, take }),
      prisma.product.count({ where }),
    ]);
    rows = products.map((product) => ({
      id: product.id,
      primary: product.name,
      secondary: `${product.category} · ${product.commissionType === "PERCENTAGE" ? `${Number(product.commissionAmount).toFixed(2)}%` : `₹${Number(product.commissionAmount).toFixed(2)}`} · ${product.description || "No description"}${product.payoutExplanation ? ` · ${product.payoutExplanation}` : ""}${product.termsAndConditions ? ` · Terms: ${product.termsAndConditions}` : ""}`,
      status: product.active ? "ACTIVE" : "INACTIVE",
      date: product.createdAt,
      category: product.category,
      description: product.description,
      commissionAmount: Number(product.commissionAmount).toFixed(2),
      commissionType: product.commissionType,
      imageUrl: product.imageUrl,
      termsAndConditions: product.termsAndConditions,
      payoutExplanation: product.payoutExplanation,
    }));
    total = count;
  } else if (section === "campaigns") {
    const now = new Date();
    const where = {
      ...(role === "PARTNER"
        ? {
            status: "ACTIVE" as const,
            AND: [
              { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
              { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
            ],
          }
        : status
          ? { status: status as "DRAFT" | "ACTIVE" | "PAUSED" | "COMPLETED" }
          : {}),
      ...(search ? { OR: [{ name: search }, { description: search }] } : {}),
    };
    const [campaigns, count, products] = await Promise.all([
      prisma.campaign.findMany({ where, orderBy: { createdAt: order }, include: { _count: { select: { products: true } } }, skip, take }),
      prisma.campaign.count({ where }),
      role === "ADMIN"
        ? prisma.product.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } })
        : Promise.resolve([]),
    ]);
    rows = campaigns.map((campaign) => ({
      id: campaign.id,
      primary: campaign.name,
      secondary: `${campaign._count.products} products · ${campaign.description || "No description"}`,
      status: campaign.status,
      date: campaign.createdAt,
      description: campaign.description,
    }));
    total = count;
    productOptions = products;
  } else if (section === "leads") {
    const scope = role === "EMPLOYEE"
      ? getEmployeeLeadScope(actor.id)
      : role === "PARTNER"
        ? { partnerUserId: actor.id }
        : {};
    const employeePartnerId = role === "EMPLOYEE" && params.partnerId
      ? params.partnerId.slice(0, 64)
      : undefined;
    const employeeProductId = role === "EMPLOYEE" && params.productId
      ? params.productId.slice(0, 64)
      : undefined;
    const employeeDateWhere = role === "EMPLOYEE" && parsedReportRange.ok
      ? reportDateWhere
      : {};
    const where = {
      ...scope,
      ...employeeDateWhere,
      ...(employeePartnerId ? { partnerUserId: employeePartnerId } : {}),
      ...(employeeProductId ? { productId: employeeProductId } : {}),
      ...(status ? { status: status as "RAW" | "NEW" | "ASSIGNED" | "CONTACTED" | "IN_PROGRESS" | "PENDING" | "APPROVED" | "REJECTED" | "ACTION_REQUIRED" | "COMPLETED" | "PAID" } : {}),
      ...(search ? { OR: [{ id: search }, { leadCode: search }, { customerLabel: search }, { product: { name: search } }, { partner: { name: search } }] } : {}),
    };
    const [leads, count, employees, assignedPartners, leadProducts] = await Promise.all([
      prisma.lead.findMany({
        where,
        include: {
          partner: { select: { name: true } },
          assignedEmployee: { select: { name: true } },
          product: { select: { name: true } },
        },
        orderBy: { createdAt: order },
        skip,
        take,
      }),
      prisma.lead.count({ where }),
      role === "ADMIN"
        ? prisma.user.findMany({ where: { role: "EMPLOYEE", status: "ACTIVE" }, select: { id: true, name: true }, orderBy: { name: "asc" } })
        : Promise.resolve([]),
      role === "EMPLOYEE"
        ? prisma.user.findMany({
            where: { role: "PARTNER", partnerAssignments: { some: { employeeUserId: actor.id } } },
            select: { id: true, name: true },
            orderBy: { name: "asc" },
          })
        : Promise.resolve([]),
      role === "EMPLOYEE"
        ? prisma.product.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } })
        : Promise.resolve([]),
    ]);
    const statusChanges = leads.length
      ? await prisma.auditLog.findMany({
          where: {
            entity: "Lead",
            entityId: { in: leads.map((lead) => lead.id) },
            action: "LEAD_STATUS_CHANGED",
          },
          select: { entityId: true, metadata: true, createdAt: true },
          orderBy: { createdAt: "desc" },
          take: 500,
        })
      : [];
    const statusHistory = new Map<string, string[]>();
    for (const change of statusChanges) {
      const metadata = change.metadata;
      if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) continue;
      if (!("from" in metadata) || !("to" in metadata)) continue;
      const from = metadata.from;
      const to = metadata.to;
      if (typeof from !== "string" || typeof to !== "string") continue;
      const history = statusHistory.get(change.entityId) ?? [];
      if (history.length < 5) {
        history.push(`${from.replaceAll("_", " ")} → ${to.replaceAll("_", " ")} (${dateLabel(change.createdAt)})`);
        statusHistory.set(change.entityId, history);
      }
    }
    rows = leads.map((lead) => ({
      id: lead.id,
      primary: lead.customerLabel,
      secondary: [
        `Lead ID: ${lead.leadCode ?? lead.id} · ${lead.productNameSnapshot ?? lead.product.name} · Partner: ${lead.partner.name} · Employee: ${lead.assignedEmployee?.name ?? "Unassigned"}`,
        decryptStoredField(lead.customerName),
        ...(role === "PARTNER"
          ? []
          : [
              decryptStoredField(lead.customerPhoneEncrypted),
              decryptStoredField(lead.customerState),
              decryptStoredField(lead.customerDistrict),
              decryptStoredField(lead.customerPinCode),
            ]),
        `Recent status history: ${[...(statusHistory.get(lead.id) ?? [])].reverse().join(" · ") || "No changes recorded"}`,
      ].filter(Boolean).join(" · "),
      status: lead.status,
      date: lead.createdAt,
    }));
    total = count;
    employeeOptions = employees;
    if (role === "EMPLOYEE") {
      partnerOptions = assignedPartners;
      productOptions = leadProducts;
    }
  } else if (section === "followups") {
    const followUpPeriod = ["upcoming", "past"].includes(params.followUpPeriod ?? "")
      ? params.followUpPeriod
      : undefined;
    const now = new Date();
    const where = {
      ...getEmployeeFollowUpScope(actor.id),
      ...(followUpPeriod === "upcoming" ? { followUpAt: { gte: now } } : {}),
      ...(followUpPeriod === "past" ? { followUpAt: { lt: now } } : {}),
      ...(search ? { OR: [{ note: search }, { lead: { customerLabel: search } }, { lead: { product: { name: search } } }] } : {}),
    };
    const [followups, count, assignedLeads] = await Promise.all([
      prisma.followUp.findMany({
        where,
        include: { lead: { include: { product: { select: { name: true } } } } },
        orderBy: { followUpAt: order },
        skip,
        take,
      }),
      prisma.followUp.count({ where }),
      prisma.lead.findMany({
        where: {
          ...getEmployeeLeadScope(actor.id),
          status: { in: ["NEW", "ASSIGNED", "CONTACTED", "IN_PROGRESS"] },
        },
        select: { id: true, customerLabel: true, product: { select: { name: true } } },
        orderBy: { createdAt: "desc" },
      }),
    ]);
    rows = followups.map((item) => ({
      id: item.id,
      primary: item.lead.customerLabel,
      secondary: `${item.note} · ${item.lead.product.name}`,
      status: "RECORDED",
      date: item.followUpAt,
    }));
    total = count;
    leadOptions = assignedLeads;
  } else if (section === "referrals") {
    const where = {
      partnerUserId: actor.id,
      ...(search ? { lead: { OR: [{ customerLabel: search }, { product: { name: search } }] } } : {}),
    };
    const [referrals, count, products] = await Promise.all([
      prisma.referral.findMany({
        where,
        include: { lead: { include: { product: { select: { name: true } } } } },
        orderBy: { submittedAt: order },
        skip,
        take,
      }),
      prisma.referral.count({ where }),
      prisma.product.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    ]);
    rows = referrals.map((referral) => ({
      id: referral.id,
      primary: referral.lead.customerLabel,
      secondary: `${referral.lead.product.name} · Submitted ${dateLabel(referral.submittedAt)}`,
      status: referral.lead.status,
      date: referral.submittedAt,
    }));
    total = count;
    productOptions = products;
  } else if (section === "commissions") {
    const where = {
      ...(role === "PARTNER" ? { partnerUserId: actor.id } : {}),
      ...(status ? { status: status as "PENDING" | "APPROVED" | "REJECTED" | "PAID" } : {}),
      ...(search ? { OR: [{ partner: { name: search } }, { product: { name: search } }] } : {}),
    };
    const [commissions, count] = await Promise.all([
      prisma.commission.findMany({
        where,
        include: {
          partner: { select: { name: true } },
          product: { select: { name: true } },
          lead: { select: { customerLabel: true } },
        },
        orderBy: { createdAt: order },
        skip,
        take,
      }),
      prisma.commission.count({ where }),
    ]);
    rows = commissions.map((commission) => ({
      id: commission.id,
      primary: `${commission.partner.name} · ${commission.lead.customerLabel}`,
      secondary: `${commission.product.name} · Commission ₹${Number(commission.amount).toFixed(2)}`,
      status: commission.status,
      date: commission.createdAt,
    }));
    total = count;
  } else if (section === "payouts") {
    const where = {
      ...(role === "PARTNER" ? { partnerUserId: actor.id } : {}),
      ...(status ? { status: status as "PENDING" | "APPROVED" | "PARTIALLY_PAID" | "REJECTED" | "PAID" | "DEMO_COMPLETED" } : {}),
      ...(search ? { partner: { OR: [{ name: search }, { email: search }] } } : {}),
    };
    const [payouts, count] = await Promise.all([
      prisma.payoutRequest.findMany({
        where,
      include: {
        partner: { select: { name: true } },
        payments: {
          select: { amount: true, reference: true, createdAt: true },
          orderBy: { createdAt: "desc" },
        },
      },
        orderBy: { requestedAt: order },
        skip,
        take,
      }),
      prisma.payoutRequest.count({ where }),
    ]);
    rows = payouts.map((payout) => ({
      id: payout.id,
      primary: `${payout.partner.name} · ₹${Number(payout.amount).toFixed(2)}`,
      secondary: `${payout.demoNotice} · ${payout.method} · Paid ₹${Number(payout.paidAmount).toFixed(2)} of ₹${Number(payout.amount).toFixed(2)} · Requested ${dateLabel(payout.requestedAt)}${payout.payments.length ? ` · Payment history: ${payout.payments.map((payment) => `₹${payment.amount.toFixed(2)}${payment.reference ? ` (${payment.reference})` : ""} on ${dateLabel(payment.createdAt)}`).join(", ")}` : ""}`,
      status: payout.status,
      date: payout.requestedAt,
      payoutAmount: payout.amount.toFixed(2),
      paidAmount: payout.paidAmount.toFixed(2),
      payoutMethod: payout.method,
      payoutDetails: role === "ADMIN"
        ? payout.method === "UPI"
          ? `UPI ID: ${decryptField(payout.upiIdEncrypted) ?? "Not provided"}`
          : `Account holder: ${payout.accountHolderName ?? "Not provided"} · ${payout.bankName ?? "Bank"} · A/C: ${decryptField(payout.accountNumberEncrypted) ?? "Not provided"} · IFSC: ${payout.ifscCode ?? "Not provided"}`
        : undefined,
    }));
    total = count;
    if (role === "PARTNER") {
      [walletSummary, walletTransactions] = await Promise.all([
        getWalletSummary(prisma, actor.id),
        prisma.walletTransaction.findMany({
          where: { partnerUserId: actor.id },
          select: {
            id: true,
            type: true,
            amount: true,
            description: true,
            createdAt: true,
          },
          orderBy: { createdAt: "desc" },
          take: 10,
        }),
      ]);
    }
  } else if (section === "profile") {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: actor.id },
      select: {
        id: true,
        name: true,
        email: true,
        employeeProfile: true,
        partnerProfile: true,
        lastLoginAt: true,
      },
    });
    profile = {
      name: user.name,
      email: user.email,
      department: user.employeeProfile?.department,
      businessName: user.partnerProfile?.businessName,
      address: user.partnerProfile?.address,
      phone: user.partnerProfile?.phoneEncrypted
        ? decryptField(user.partnerProfile.phoneEncrypted) ?? ""
        : "",
      verificationStatus: user.partnerProfile?.verificationStatus,
      verificationReason: user.partnerProfile?.verificationReason,
      hasPan: Boolean(user.partnerProfile?.panEncrypted),
    };
  } else if (section === "team") {
    const assignments = await prisma.employeePartner.findMany({
      where: { partnerUserId: actor.id },
      include: {
        employee: {
          select: {
            name: true,
            email: true,
            status: true,
            employeeProfile: { select: { department: true } },
          },
        },
      },
      orderBy: { assignedAt: "desc" },
    });
    rows = assignments.map((assignment) => ({
      id: assignment.id,
      primary: assignment.employee.name,
      secondary: `${assignment.employee.employeeProfile?.department ?? "Employee"} · ${assignment.employee.email}`,
      status: assignment.employee.status,
      date: assignment.assignedAt,
    }));
    total = assignments.length;
  } else if (section === "notifications") {
    const where = {
      userId: actor.id,
      ...(status === "READ"
        ? { readAt: { not: null } }
        : status === "UNREAD"
          ? { readAt: null }
          : {}),
      ...(search
        ? { OR: [{ title: search }, { message: search }] }
        : {}),
    };
    const [notifications, count] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: { createdAt: order },
        skip,
        take,
      }),
      prisma.notification.count({ where }),
    ]);
    rows = notifications.map((notification) => ({
      id: notification.id,
      primary: notification.title,
      secondary: notification.message,
      status: notification.readAt ? "READ" : "UNREAD",
      notificationIsRead: Boolean(notification.readAt),
      date: notification.createdAt,
    }));
    total = count;
  } else if (section === "audit" && role === "ADMIN") {
    const where = {
      ...reportDateWhere,
      ...(search
        ? {
            OR: [
              { action: search },
              { entity: search },
              { entityId: search },
              { actor: { is: { name: search } } },
            ],
          }
        : {}),
    };
    const [events, count] = await Promise.all([
      prisma.auditLog.findMany({
        where,
        include: { actor: { select: { name: true } } },
        orderBy: { createdAt: order },
        skip,
        take,
      }),
      prisma.auditLog.count({ where }),
    ]);
    rows = events.map((event) => ({
      id: event.id,
      primary: `${event.action.replaceAll("_", " ")} · ${event.entity}`,
      secondary: `${event.actor?.name ?? "System"} · ${event.entityId} · ${auditMetadataLabel(event.metadata)}`,
      status: event.action,
      date: event.createdAt,
    }));
    total = count;
  } else if (section === "announcements" && role === "ADMIN") {
    [partnerOptions, productOptions, campaignOptions] = await Promise.all([
      prisma.user.findMany({
        where: { role: "PARTNER", status: "ACTIVE" },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
      prisma.product.findMany({
        where: { active: true },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
      prisma.campaign.findMany({
        where: { status: "ACTIVE" },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
    ]);
  } else if (section === "settings") {
    const where = search ? { key: search } : {};
    const [settings, count, supportSetting] = await Promise.all([
      prisma.platformSetting.findMany({ where, orderBy: { key: "asc" }, skip, take }),
      prisma.platformSetting.count({ where }),
      prisma.platformSetting.findUnique({
        where: { key: "support_email" },
        select: { value: true },
      }),
    ]);
    supportEmail = supportSetting?.value ?? "";
    rows = settings.map((setting) => ({
      id: setting.key,
      primary: setting.key,
      secondary: setting.value,
      status: "CONFIGURED",
      date: setting.updatedAt,
    }));
    total = count;
  } else if (section === "reports" || section === "performance") {
    const requestDateFilter = parsedReportRange.ok &&
      (parsedReportRange.from || parsedReportRange.toExclusive)
      ? {
          requestedAt: {
            ...(parsedReportRange.from ? { gte: parsedReportRange.from } : {}),
            ...(parsedReportRange.toExclusive ? { lt: parsedReportRange.toExclusive } : {}),
          },
        }
      : {};
    if (!parsedReportRange.ok) {
      reportMetrics = [];
    } else if (role === "ADMIN") {
      const [employees, activeEmployees, partners, verifiedPartners, leads, completedLeads, commissions, distributed, paid, openRequests, payableCredits, payablePayments, products, campaigns, productDetails, campaignDetails] = await Promise.all([
        prisma.user.count({ where: { role: "EMPLOYEE", ...reportDateWhere } }),
        prisma.user.count({ where: { role: "EMPLOYEE", status: "ACTIVE", ...reportDateWhere } }),
        prisma.user.count({ where: { role: "PARTNER", ...reportDateWhere } }),
        prisma.partnerProfile.count({
          where: {
            verificationStatus: "APPROVED",
            ...(parsedReportRange.from || parsedReportRange.toExclusive
              ? {
                  verificationReviewedAt: {
                    ...(parsedReportRange.from ? { gte: parsedReportRange.from } : {}),
                    ...(parsedReportRange.toExclusive ? { lt: parsedReportRange.toExclusive } : {}),
                  },
                }
              : {}),
          },
        }),
        prisma.lead.count({ where: reportDateWhere }),
        prisma.lead.count({ where: { ...reportDateWhere, status: { in: ["COMPLETED", "PAID"] } } }),
        prisma.commission.aggregate({ where: reportDateWhere, _sum: { amount: true }, _count: true }),
        prisma.walletTransaction.aggregate({ where: { ...reportDateWhere, type: "CREDIT" }, _sum: { amount: true } }),
        prisma.payoutPayment.aggregate({ where: { ...reportDateWhere }, _sum: { amount: true } }),
        prisma.payoutRequest.aggregate({
          where: {
            ...requestDateFilter,
            status: { in: ["PENDING", "APPROVED", "PARTIALLY_PAID"] },
          },
          _sum: { amount: true, paidAmount: true },
          _count: true,
        }),
        prisma.walletTransaction.aggregate({ where: { type: "CREDIT" }, _sum: { amount: true } }),
        prisma.payoutPayment.aggregate({ _sum: { amount: true } }),
        prisma.product.count({ where: { active: true } }),
        prisma.campaign.count({ where: { status: "ACTIVE" } }),
        prisma.product.findMany({
          orderBy: { name: "asc" },
          include: {
            _count: {
              select: {
                leads: { where: reportDateWhere },
                commissions: { where: reportDateWhere },
              },
            },
          },
          take: 8,
        }),
        prisma.campaign.findMany({
          orderBy: { createdAt: "desc" },
          include: {
            products: {
              include: {
                product: {
                  include: {
                    _count: {
                      select: {
                        leads: { where: reportDateWhere },
                        commissions: { where: reportDateWhere },
                      },
                    },
                  },
                },
              },
            },
          },
          take: 8,
        }),
      ]);
      const completedRate = leads ? ((completedLeads / leads) * 100).toFixed(1) : "0.0";
      const periodDistributed = distributed._sum.amount ?? new Prisma.Decimal(0);
      const periodPaid = paid._sum.amount ?? new Prisma.Decimal(0);
      const payable = (payableCredits._sum.amount ?? new Prisma.Decimal(0))
        .minus(payablePayments._sum.amount ?? new Prisma.Decimal(0));
      const requested = (openRequests._sum.amount ?? new Prisma.Decimal(0))
        .minus(openRequests._sum.paidAmount ?? new Prisma.Decimal(0));
      reportMetrics = [
        { label: "Employees", value: String(employees), note: `${activeEmployees} active in selected period` },
        { label: "Partners", value: String(partners), note: `${verifiedPartners} verified in selected period` },
        { label: "Leads", value: String(leads), note: `${completedLeads} completed · ${completedRate}% completion rate` },
        { label: "Active products", value: String(products), note: `${campaigns} active campaigns currently` },
        { label: "Distributed", value: `₹${periodDistributed.toFixed(2)}`, note: "Wallet credits in selected period" },
        { label: "Payable", value: `₹${payable.toFixed(2)}`, note: "All-time credits less recorded payments" },
        { label: "Payment requested", value: `₹${requested.toFixed(2)}`, note: `${openRequests._count} open requests created in selected period` },
        { label: "Paid", value: `₹${periodPaid.toFixed(2)}`, note: "Confirmed payments in selected period" },
        { label: "Commission records", value: String(commissions._count), note: `₹${Number(commissions._sum.amount ?? 0).toFixed(2)} recorded in selected period` },
      ];
      reportRows = [
        ...productDetails.map((product) => ({
          id: `product-${product.id}`,
          primary: product.name,
          secondary: `${product.category} · ${product._count.leads} leads · ${product._count.commissions} commissions in period`,
          status: product.active ? "ACTIVE" : "INACTIVE",
          date: product.updatedAt,
        })),
        ...campaignDetails.map((campaign) => ({
          id: `campaign-${campaign.id}`,
          primary: campaign.name,
          secondary: `${campaign.products.length} linked products · ${campaign.products.reduce((sum, item) => sum + item.product._count.leads, 0)} leads · ${campaign.products.reduce((sum, item) => sum + item.product._count.commissions, 0)} commissions in period · ${campaign.description || "No description"}`,
          status: campaign.status,
          date: campaign.updatedAt,
        })),
      ];
    } else if (role === "EMPLOYEE") {
      const [partners, leadGroups, followups, employee] = await Promise.all([
        prisma.employeePartner.count({ where: { employeeUserId: actor.id } }),
        prisma.lead.groupBy({
          by: ["status"],
          where: { ...getEmployeeLeadScope(actor.id), ...reportDateWhere },
          _count: { _all: true },
        }),
        prisma.followUp.count({
          where: { ...getEmployeeFollowUpScope(actor.id), ...reportDateWhere },
        }),
        prisma.user.findUnique({
          where: { id: actor.id },
          select: { lastLoginAt: true },
        }),
      ]);
      const leadCounts = new Map(leadGroups.map((item) => [item.status, item._count._all]));
      const totalLeads = [...leadCounts.values()].reduce((sum, count) => sum + count, 0);
      const approved = leadCounts.get("APPROVED") ?? 0;
      const paid = leadCounts.get("PAID") ?? 0;
      const rate = totalLeads ? (((approved + paid) / totalLeads) * 100).toFixed(1) : "0.0";
      reportMetrics = [
        { label: "Assigned partners", value: String(partners), note: "Current assignments" },
        { label: "Assigned leads", value: String(totalLeads), note: "Leads created in selected period" },
        { label: "Raw leads", value: String(leadCounts.get("RAW") ?? 0), note: "Selected period" },
        { label: "Pending leads", value: String(leadCounts.get("PENDING") ?? 0), note: "Selected period" },
        { label: "Approved leads", value: String(approved), note: "Selected period" },
        { label: "Rejected leads", value: String(leadCounts.get("REJECTED") ?? 0), note: "Selected period" },
        { label: "Action required", value: String(leadCounts.get("ACTION_REQUIRED") ?? 0), note: "Selected period" },
        { label: "Approval rate", value: `${rate}%`, note: "Approved or paid / leads in period" },
        { label: "Follow-ups", value: String(followups), note: "Recorded in selected period" },
        {
          label: "Last login",
          value: employee?.lastLoginAt ? dateLabel(employee.lastLoginAt) : "Never",
          note: "Most recent successful sign-in",
        },
      ];
    } else {
      const [referrals, leadGroups, approved, pending, credits, debits, payouts, wallet] = await Promise.all([
        prisma.referral.count({
          where: parsedReportRange.ok && (parsedReportRange.from || parsedReportRange.toExclusive)
            ? {
                partnerUserId: actor.id,
                submittedAt: {
                  ...(parsedReportRange.from ? { gte: parsedReportRange.from } : {}),
                  ...(parsedReportRange.toExclusive ? { lt: parsedReportRange.toExclusive } : {}),
                },
              }
            : { partnerUserId: actor.id },
        }),
        prisma.lead.groupBy({
          by: ["status"],
          where: { partnerUserId: actor.id, ...reportDateWhere },
          _count: { _all: true },
        }),
        prisma.commission.aggregate({
          where: { partnerUserId: actor.id, status: { in: ["APPROVED", "PAID"] }, ...reportDateWhere },
          _sum: { amount: true },
        }),
        prisma.commission.aggregate({
          where: { partnerUserId: actor.id, status: "PENDING", ...reportDateWhere },
          _sum: { amount: true },
        }),
        prisma.walletTransaction.aggregate({
          where: { partnerUserId: actor.id, type: "CREDIT", ...reportDateWhere },
          _sum: { amount: true },
        }),
        prisma.walletTransaction.aggregate({
          where: { partnerUserId: actor.id, type: "DEBIT", ...reportDateWhere },
          _sum: { amount: true },
        }),
        prisma.payoutRequest.aggregate({
          where: { partnerUserId: actor.id, ...requestDateFilter },
          _sum: { amount: true },
          _count: true,
        }),
        getWalletSummary(prisma, actor.id),
      ]);
      const leadCounts = new Map(leadGroups.map((item) => [item.status, item._count._all]));
      const totalLeads = [...leadCounts.values()].reduce((sum, count) => sum + count, 0);
      reportMetrics = [
        { label: "Referrals", value: String(referrals), note: "Submitted in selected period" },
        { label: "Leads", value: String(totalLeads), note: "Your leads created in selected period" },
        { label: "Approved leads", value: String(leadCounts.get("APPROVED") ?? 0), note: "Selected period" },
        { label: "Pending leads", value: String(leadCounts.get("PENDING") ?? 0), note: "Selected period" },
        { label: "Action required", value: String(leadCounts.get("ACTION_REQUIRED") ?? 0), note: "Selected period" },
        { label: "Commissions approved", value: `₹${Number(approved._sum.amount ?? 0).toFixed(2)}`, note: "Commission records created in period" },
        { label: "Commissions pending", value: `₹${Number(pending._sum.amount ?? 0).toFixed(2)}`, note: "Commission records created in period" },
        { label: "Credited", value: `₹${Number(credits._sum.amount ?? 0).toFixed(2)}`, note: "Ledger credits in selected period" },
        { label: "Withdrawn", value: `₹${Number(debits._sum.amount ?? 0).toFixed(2)}`, note: "Ledger debits in selected period" },
        { label: "Available balance", value: `₹${wallet.available.toFixed(2)}`, note: "Current balance after open reservations" },
        { label: "Open payout requests", value: String(payouts._count), note: `₹${Number(payouts._sum.amount ?? 0).toFixed(2)} requested in selected period` },
      ];
    }
  }

  if (section === "profile" && !profile) notFound();
  const canFilterStatus = validStatuses.length > 0;
  const canSort = section !== "settings";
  const showActions = role === "ADMIN"
    ? ["employees", "partners", "products", "campaigns", "leads", "commissions", "payouts"].includes(section)
    : role === "EMPLOYEE" && ["leads", "partners"].includes(section);

  return (
    <>
      <div className="page-breadcrumb"><Link href={`/${role.toLowerCase()}`}>Overview</Link> / {details.title}</div>
      <div className="page-heading">
        <div>
          <span className="eyebrow">{role.toLowerCase()} workspace</span>
          <h1>{details.title}</h1>
          <p>{details.description}</p>
        </div>
        <span className="demo-badge">DigiSathi workspace</span>
      </div>

      {params.notice ? <p className="notice-banner" role="status">{params.notice}</p> : null}
      {params.error ? <p className="notice-banner" data-kind="error" role="alert">{params.error}</p> : null}
      {(section === "reports" || (section === "audit" && role === "ADMIN")) && !parsedReportRange.ok ? (
        <p className="notice-banner" data-kind="error" role="alert">{parsedReportRange.message}</p>
      ) : null}
      {role === "ADMIN" && section === "audit" ? (
        <>
          <label className="field-label filter-field">From date<input className="form-control" defaultValue={params.from ?? ""} name="from" type="date" /></label>
          <label className="field-label filter-field">To date<input className="form-control" defaultValue={params.to ?? ""} name="to" type="date" /></label>
        </>
      ) : null}
      {section === "leads" && role === "EMPLOYEE" && !parsedReportRange.ok ? (
        <p className="notice-banner" data-kind="error" role="alert">{parsedReportRange.message}</p>
      ) : null}

      {section === "reports" ? (
        <>
          <form action={`/${role.toLowerCase()}/reports`} className="report-filters" method="get">
            <label className="field-label">From date<input className="form-control" defaultValue={params.from ?? ""} name="from" type="date" /></label>
            <label className="field-label">To date<input className="form-control" defaultValue={params.to ?? ""} name="to" type="date" /></label>
            <button className="small-button" type="submit">Apply date range</button>
            <Link className="small-button" href={`/${role.toLowerCase()}/reports`}>Clear dates</Link>
          </form>
          <div aria-label="Download CSV reports" className="report-export-row">
            {(role === "ADMIN"
              ? [["leads", "Leads"], ["commissions", "Commissions"], ["payouts", "Withdrawal requests"], ["payments", "Paid history"], ["performance", "Employee performance"], ["products", "Product performance"], ["campaigns", "Campaign performance"]]
              : role === "EMPLOYEE"
                ? [["leads", "Assigned leads"], ["commissions", "Assigned commissions"], ["performance", "My performance"]]
                : [["leads", "My leads"], ["commissions", "My commissions"], ["payouts", "My withdrawals"], ["payments", "My paid history"], ["performance", "My performance"]]
            ).map(([type, label]) => {
              const exportParams = new URLSearchParams({ type });
              if (params.from) exportParams.set("from", params.from);
              if (params.to) exportParams.set("to", params.to);
              return <a className="small-button" download href={`/api/reports/export?${exportParams.toString()}`} key={type}>Download {label} CSV</a>;
            })}
          </div>
        </>
      ) : null}

      {section === "reports" || section === "performance" ? (
        <section aria-label="Report metrics" className="metric-grid">
          {reportMetrics.map((metric) => (
            <article className="metric-card" key={metric.label}>
              <span className="metric-label">{metric.label}</span>
              <strong className="metric-value">{metric.value}</strong>
              <span className="metric-footnote">{metric.note}</span>
            </article>
          ))}
        </section>
      ) : null}
      {section === "reports" && role === "ADMIN" ? (
        <section className="content-card">
          <div className="card-heading"><div><h2>Product and campaign performance</h2><p>Lead and commission counts per product; linked products per campaign.</p></div></div>
          {reportRows.length ? (
            <div className="simple-list">
              {reportRows.map((row) => (
                <div className="list-row" key={row.id}>
                  <div className="list-main"><strong>{row.primary}</strong><span>{row.secondary}</span></div>
                  <StatusPill status={row.status} />
                </div>
              ))}
            </div>
          ) : <div className="empty-state">No product or campaign records are available in this database.</div>}
        </section>
      ) : null}

      {role === "ADMIN" && (section === "employees" || section === "partners") ? (
        <section className="content-card form-card">
          <div className="card-heading">
            <div><h2>Create {section === "employees" ? "employee" : "partner"} account</h2><p>Passwords are hashed on the server and never displayed again.</p></div>
          </div>
          <form action={section === "employees" ? createEmployee : createPartner}>
            <div className="form-grid two-columns">
              <Field label="Full name" name="name" required />
              <Field label="Email address" name="email" required type="email" />
              <Field label="Temporary password" name="password" required type="password" />
            </div>
            <p className="helper-text">Use a unique temporary password of 12–72 bytes and share it with the account holder securely.</p>
            <div className="form-actions"><FormSubmitButton>Create account</FormSubmitButton></div>
          </form>
        </section>
      ) : null}

      {role === "ADMIN" && section === "partners" ? (
        <section className="content-card form-card">
          <div className="card-heading"><div><h2>Assign partner coverage</h2><p>Assignments control which partner leads an employee can access.</p></div></div>
          <form action={assignPartner}>
            <div className="form-grid two-columns">
              <label className="field-label">Employee<select className="form-control" name="employeeUserId" required><option value="">Select employee</option>{employeeOptions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
              <label className="field-label">Partner<select className="form-control" name="partnerUserId" required><option value="">Select partner</option>{partnerOptions.length ? partnerOptions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>) : <option disabled>No active partners yet</option>}</select></label>
            </div>
            <div className="form-actions"><FormSubmitButton>Assign partner</FormSubmitButton></div>
          </form>
        </section>
      ) : null}

      {section === "products" && role === "ADMIN" ? (
        <section className="content-card form-card">
          <div className="card-heading"><div><h2>Add product to catalog</h2><p>Set the partner payout for each completed lead.</p></div></div>
          <form action={createProduct}>
            <div className="form-grid two-columns">
              <Field label="Product / company name" name="name" required />
              <label className="field-label">Category<select className="form-control" name="category" required><option value="">Select category</option>{productCategories.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
              <Field label="Commission amount (INR)" name="commissionAmount" required type="number" placeholder="0.00" />
              <label className="field-label">Commission type<select className="form-control" defaultValue="FIXED" name="commissionType"><option value="FIXED">Fixed amount</option><option value="PERCENTAGE">Percentage</option></select></label>
              <Field label="Description" name="description" placeholder="Optional description" />
              <Field label="Product image URL (HTTPS)" name="imageUrl" type="url" />
              <Field label="Payout explanation" name="payoutExplanation" />
              <label className="field-label span-all">Terms and conditions<textarea className="form-control" maxLength={10000} name="termsAndConditions" rows={4} /></label>
            </div>
            <div className="form-actions"><FormSubmitButton>Add product</FormSubmitButton></div>
          </form>
        </section>
      ) : null}

      {section === "campaigns" && role === "ADMIN" ? (
        <section className="content-card form-card">
          <div className="card-heading"><div><h2>Create campaign</h2><p>New campaigns start as drafts and are not provider offers.</p></div></div>
          <form action={createCampaign}>
            <div className="form-grid two-columns">
              <Field label="Campaign name" name="name" required />
              <Field label="Description" name="description" placeholder="Optional description" />
              <Field label="Starts on (optional)" name="startsAt" type="date" />
              <Field label="Ends on (optional)" name="endsAt" type="date" />
            </div>
            <fieldset className="product-checklist">
              <legend className="field-label">Products (optional)</legend>
              {productOptions.length ? productOptions.map((product) => (
                <label className="check-option" key={product.id}>
                  <input name="productIds" type="checkbox" value={product.id} />
                  {product.name}
                </label>
              )) : <p className="helper-text">Create an active product before associating products to a campaign.</p>}
            </fieldset>
            <div className="form-actions"><FormSubmitButton>Create draft campaign</FormSubmitButton></div>
          </form>
        </section>
      ) : null}

      {section === "referrals" ? (
        <section className="content-card form-card">
          <div className="card-heading"><div><h2>Submit a referral</h2><p>Use customer information only with their consent. Contact information is encrypted before storage; this demo does not connect to financial providers.</p></div></div>
          <form action={submitReferral}>
            <div className="form-grid two-columns">
              <label className="field-label">Live product<select className="form-control" name="productId" required><option value="">Select product</option>{productOptions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
              <Field label="Customer name" name="customerName" required />
              <Field label="Customer phone" name="customerPhone" required type="tel" />
              <Field label="State" name="customerState" required />
              <Field label="District" name="customerDistrict" required />
              <Field label="PIN code" name="customerPinCode" required inputMode="numeric" />
            </div>
            <label className="check-option">
              <input name="customerConsent" required type="checkbox" />
              I confirm the customer consented to this referral and contact.
            </label>
            <div className="form-actions"><FormSubmitButton>Submit referral</FormSubmitButton></div>
          </form>
        </section>
      ) : null}

      {section === "followups" ? (
        <section className="content-card form-card">
          <div className="card-heading"><div><h2>Record a follow-up</h2><p>Write concise notes without unnecessary customer identity or financial details. Times are interpreted as India Standard Time.</p></div></div>
          <form action={recordFollowUp}>
            <div className="form-grid two-columns">
              <label className="field-label">Assigned lead<select className="form-control" name="leadId" required><option value="">Select lead</option>{leadOptions.map((item) => <option key={item.id} value={item.id}>{item.customerLabel} · {item.product.name}</option>)}</select></label>
              <label className="field-label span-all">Notes<textarea className="form-control" maxLength={1000} minLength={3} name="note" required rows={3} /></label>
              <Field label="Follow-up date and time (IST)" name="followUpAt" type="datetime-local" />
            </div>
            <div className="form-actions"><FormSubmitButton>Save follow-up</FormSubmitButton></div>
          </form>
        </section>
      ) : null}

      {section === "payouts" && role === "PARTNER" && walletSummary ? (
        <section className="content-card">
          <div className="card-heading"><div><h2>Wallet ledger</h2><p>Balances are calculated from immutable wallet transactions and active withdrawal reservations.</p></div></div>
          <section aria-label="Wallet balances" className="metric-grid">
            {[
              { label: "Available balance", amount: walletSummary.available },
              { label: "Total credited", amount: walletSummary.credited },
              { label: "Total debited", amount: walletSummary.debited },
              { label: "Pending commissions", amount: walletSummary.pendingCommissions },
            ].map(({ label, amount }) => (
              <article className="metric-card" key={label}>
                <span className="metric-label">{label}</span>
                <strong className="metric-value">₹{amount.toFixed(2)}</strong>
                {label === "Available balance" ? <span className="metric-footnote">₹{walletSummary.reserved.toFixed(2)} reserved by open requests</span> : null}
              </article>
            ))}
          </section>
          <div className="card-heading"><div><h3>Recent transactions</h3></div></div>
          {walletTransactions.length ? (
            <div className="simple-list">
              {walletTransactions.map((transaction) => (
                <div className="list-row" key={transaction.id}>
                  <div className="list-main"><strong>{transaction.description}</strong><span>{dateLabel(transaction.createdAt)}</span></div>
                  <span className="status-pill">{transaction.type === "CREDIT" ? "+" : "−"}₹{transaction.amount.toFixed(2)}</span>
                </div>
              ))}
            </div>
          ) : <div className="empty-state">No wallet transactions yet.</div>}
        </section>
      ) : null}

      {section === "payouts" && role === "PARTNER" ? (
        <section className="content-card form-card">
          <div className="card-heading"><div><h2>Request a withdrawal</h2><p>Requests reserve your available balance. Admin records manual payment confirmation; DigiSathi does not transfer money.</p></div></div>
          <WithdrawalRequestForm idempotencyKey={randomBytes(16).toString("hex")} />
        </section>
      ) : null}

      {section === "profile" && profile ? (
        <section className="content-card form-card">
          <div className="card-heading"><div><h2>Profile details</h2><p>{role === "ADMIN" ? "Update your Admin account name and login email." : "Login email is managed by the platform and cannot be changed here."}</p></div></div>
          {role === "ADMIN" ? (
            <form action={updateAdminProfile}>
              <div className="form-grid two-columns">
                <Field defaultValue={profile.name} label="Name" name="name" required />
                <Field defaultValue={profile.email} label="Login email" name="email" required type="email" />
              </div>
              <div className="form-actions"><FormSubmitButton>Save profile</FormSubmitButton></div>
            </form>
          ) : (
            <>
              {role === "PARTNER" ? (
                <div className="verification-summary">
                  <StatusPill status={profile.verificationStatus ?? "NOT_SUBMITTED"} />
                  {profile.verificationReason ? <p className="helper-text">Review instructions: {profile.verificationReason}</p> : null}
                </div>
              ) : null}
              <form action={updateOwnProfile}>
                <div className="form-grid two-columns">
                  <Field defaultValue={profile.name} label="Name" name="name" required />
                  <label className="field-label">Email<input className="form-control" readOnly value={profile.email} /></label>
                  {role === "EMPLOYEE" ? <Field defaultValue={profile.department ?? ""} label="Department" name="department" /> : (
                    <>
                      <Field defaultValue={profile.businessName ?? ""} label="Business name" name="businessName" />
                      <label className="field-label span-all">Address<textarea className="form-control" defaultValue={profile.address ?? ""} maxLength={500} minLength={5} name="address" required rows={3} /></label>
                      <Field
                        defaultValue={profile.phone ?? ""}
                        inputMode="tel"
                        label="Phone number (include country code if needed)"
                        name="phone"
                        placeholder="+919876543210"
                        required
                        type="tel"
                      />
                      <label className="field-label">PAN number<input autoComplete="off" className="form-control" maxLength={10} minLength={10} name="panNumber" pattern="[A-Za-z]{5}[0-9]{4}[A-Za-z]" required={!profile.hasPan} /></label>
                      {profile.hasPan ? <p className="helper-text">A PAN is already securely stored. Leave blank to keep it unchanged.</p> : null}
                    </>
                  )}
                </div>
                <div className="form-actions"><FormSubmitButton>Save profile</FormSubmitButton></div>
              </form>
            </>
          )}
        </section>
      ) : null}

      {section === "settings" ? (
        <>
          <section className="content-card form-card">
            <div className="card-heading"><div><h2>Platform configuration</h2><p>Demo mode remains enabled and the platform currency is fixed to INR. Configure the support contact below.</p></div></div>
            <form action={savePlatformSetting}>
              <input name="key" type="hidden" value="support_email" />
              <div className="form-grid two-columns">
                <Field defaultValue={supportEmail} label="Support email" maxLength={254} name="value" required type="email" />
              </div>
              <div className="form-actions"><FormSubmitButton>Save support contact</FormSubmitButton></div>
            </form>
          </section>
          <section aria-label="Administrative policies" className="metric-grid settings-overview">
            <article className="content-card">
              <h2>Role permissions</h2>
              <p><strong>Admin:</strong> global platform access.</p>
              <p><strong>Employee:</strong> current assigned Partners, leads and follow-ups.</p>
              <p><strong>Partner:</strong> own profile, referrals, leads, ledger and withdrawal requests.</p>
              <p className="helper-text">Permissions are enforced server-side and are intentionally not editable from this screen.</p>
            </article>
            <article className="content-card">
              <h2>Payout rules</h2>
              <p>Requests must be greater than zero and cannot exceed available ledger balance after open reservations.</p>
              <p>Only Admin-confirmed actual payment amounts debit the wallet; partial payments are supported.</p>
              <p className="helper-text">Recording a payment does not transfer money. Payout limits are fixed in the reviewed workflow.</p>
            </article>
            <article className="content-card">
              <h2>Notifications</h2>
              <p>Notifications are in-app and scoped to their intended account. Admin announcements can target one or all active Partners.</p>
              <p className="helper-text">Email and push delivery are not configured; no notification preference is presented as active.</p>
            </article>
            <article className="content-card">
              <h2>Security</h2>
              <p>Authentication secret: {process.env.NEXTAUTH_SECRET && process.env.NEXTAUTH_SECRET !== "replace-with-a-random-secret" && Buffer.byteLength(process.env.NEXTAUTH_SECRET) >= 32 ? "configured" : "missing or invalid"}.</p>
              <p>Field encryption key: {process.env.FIELD_ENCRYPTION_KEY && /^[a-fA-F0-9]{64}$/.test(process.env.FIELD_ENCRYPTION_KEY) ? "configured" : "missing or invalid"}.</p>
              <p>Sessions expire after eight hours. Secret values are never displayed here.</p>
            </article>
          </section>
        </>
      ) : null}

      {section === "announcements" && role === "ADMIN" ? (
        <section className="content-card form-card">
          <div className="card-heading"><div><h2>Send a Partner announcement</h2><p>Messages are delivered only to active Partner accounts. Employee and Admin notifications remain separate.</p></div></div>
          <form action={sendAnnouncement}>
            <div className="form-grid two-columns">
              <label className="field-label">Audience
                <select className="form-control" name="audience" required>
                  <option value="ALL_PARTNERS">All active Partners</option>
                  <option value="ONE_PARTNER">One Partner</option>
                </select>
              </label>
              <label className="field-label">Announcement type
                <select className="form-control" name="announcementType" required>
                  <option value="PLATFORM">Platform update</option>
                  <option value="CAMPAIGN">Campaign announcement</option>
                  <option value="PRODUCT">Product announcement</option>
                </select>
              </label>
              <label className="field-label">Partner (for individual announcements)
                <select className="form-control" name="partnerUserId">
                  <option value="">Select a Partner</option>
                  {partnerOptions.map((partner) => <option key={partner.id} value={partner.id}>{partner.name}</option>)}
                </select>
              </label>
              <label className="field-label">Campaign (for campaign announcements)
                <select className="form-control" name="campaignId">
                  <option value="">Select an active campaign</option>
                  {campaignOptions.map((campaign) => <option key={campaign.id} value={campaign.id}>{campaign.name}</option>)}
                </select>
              </label>
              <label className="field-label">Product (for product announcements)
                <select className="form-control" name="productId">
                  <option value="">Select a live product</option>
                  {productOptions.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
                </select>
              </label>
              <Field label="Title" name="title" required />
              <label className="field-label span-all">Message
                <textarea className="form-control" maxLength={1000} minLength={5} name="message" required rows={5} />
              </label>
            </div>
            <div className="form-actions"><FormSubmitButton>Send announcement</FormSubmitButton></div>
          </form>
        </section>
      ) : null}

      {section === "reports" || section === "performance" || section === "profile" || section === "announcements" ? null : (
        <>
          <form action={`/${role.toLowerCase()}/${section}`} className="workspace-toolbar" method="get">
            <label className="field-label">
              Search
              <input className="form-control" defaultValue={q} maxLength={80} name="q" placeholder={`Search ${details.title.toLowerCase()}...`} />
            </label>
            {canFilterStatus ? <StatusFilter options={validStatuses} section={section} value={status} /> : null}
            {role === "EMPLOYEE" && section === "leads" ? (
              <>
                <label className="field-label filter-field">
                  Partner
                  <select className="form-control" defaultValue={params.partnerId ?? ""} name="partnerId">
                    <option value="">All assigned partners</option>
                    {partnerOptions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </label>
                <label className="field-label filter-field">
                  Product
                  <select className="form-control" defaultValue={params.productId ?? ""} name="productId">
                    <option value="">All products</option>
                    {productOptions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </label>
                <label className="field-label filter-field">From date<input className="form-control" defaultValue={params.from ?? ""} name="from" type="date" /></label>
                <label className="field-label filter-field">To date<input className="form-control" defaultValue={params.to ?? ""} name="to" type="date" /></label>
              </>
            ) : null}
            {role === "EMPLOYEE" && section === "followups" ? (
              <label className="field-label filter-field">
                Follow-up period
                <select className="form-control" defaultValue={params.followUpPeriod ?? ""} name="followUpPeriod">
                  <option value="">All follow-ups</option>
                  <option value="upcoming">Upcoming</option>
                  <option value="past">Past</option>
                </select>
              </label>
            ) : null}
            {role === "PARTNER" && section === "products" ? (
              <label className="field-label filter-field">
                Product category
                <select className="form-control" defaultValue={category ?? ""} name="category">
                  <option value="">All categories</option>
                  {productCategories.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </label>
            ) : null}
            {canSort ? (
              <label className="field-label filter-field">
                Sort
                <select className="form-control" defaultValue={params.sort === "oldest" ? "oldest" : "newest"} name="sort">
                  <option value="newest">Most recent</option>
                  <option value="oldest">Oldest</option>
                </select>
              </label>
            ) : null}
            <button className="small-button" type="submit">Apply filters</button>
          </form>
          <section aria-label={`${details.title} records`} className="content-card">
            <div className="card-heading">
              <div><h2>{details.title}</h2><p>{total} record{total === 1 ? "" : "s"} · values from the current database</p></div>
              <span className="demo-badge">Workspace records</span>
            </div>
            {rows.length && role === "PARTNER" && section === "products" ? (
              <div className="product-catalog-grid">
                {rows.map((row) => (
                  <article className="product-catalog-card" key={row.id}>
                    <div className="product-card-art">
                      {row.imageUrl ? (
                        <Image
                          alt=""
                          className="product-card-image"
                          height={220}
                          loading="lazy"
                          unoptimized
                          src={row.imageUrl}
                          width={420}
                        />
                      ) : (
                        <span aria-hidden="true">DS</span>
                      )}
                      <span className="product-category-chip">{row.category}</span>
                    </div>
                    <div className="product-card-content">
                      <div>
                        <h3>{row.primary}</h3>
                        <p>{row.description || "Explore this partner offer and review its terms before sharing."}</p>
                      </div>
                      <div className="product-payout">
                        <span>Partner payout</span>
                        <strong>
                          {row.commissionType === "PERCENTAGE"
                            ? `${row.commissionAmount ?? "0"}%`
                            : `₹${row.commissionAmount ?? "0.00"}`}
                        </strong>
                        {row.payoutExplanation ? <small>{row.payoutExplanation}</small> : null}
                      </div>
                      {row.termsAndConditions ? (
                        <details className="product-terms">
                          <summary>Terms and conditions</summary>
                          <p>{row.termsAndConditions}</p>
                        </details>
                      ) : null}
                      <ProductShareButton productId={row.id} productName={row.primary} />
                    </div>
                  </article>
                ))}
              </div>
            ) : rows.length ? (
              <div className="workspace-table-wrap">
                <table className="workspace-table">
                  <thead><tr><th>Record</th><th>Status</th><th>Created</th>{showActions ? <th>Actions</th> : null}</tr></thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.id}>
                        <td>
                          {section === "products" && row.imageUrl ? <Image alt="" className="product-thumbnail" height={46} loading="lazy" unoptimized src={row.imageUrl} width={46} /> : null}
                          <span className="table-primary">{row.primary}</span>
                          <span className="table-secondary">{row.secondary}</span>
                          {role === "ADMIN" && section === "payouts" && row.payoutDetails ? <span className="table-secondary payout-details">{row.payoutDetails}</span> : null}
                          {role === "PARTNER" && section === "products" ? <ProductShareButton productId={row.id} productName={row.primary} /> : null}
                        </td>
                        <td><StatusPill status={row.status} /></td>
                        <td>{dateLabel(row.date)}</td>
                        {showActions ? <td><RecordActions employeeOptions={employeeOptions} row={row} role={role} section={section} /> </td> : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <div className="empty-state">No matching database records. Adjust the filters or add a record using the form above.</div>}
            <div className="pagination">
              <span>Page {page} of {Math.max(1, Math.ceil(total / take))}</span>
              <div className="form-actions">
                {page > 1 ? <Link className="small-button" href={queryHref(`${role.toLowerCase()}/${section}`, page - 1, { q, status, sort: params.sort, category: params.category, from: params.from, to: params.to, partnerId: params.partnerId, productId: params.productId, followUpPeriod: params.followUpPeriod })}>Previous</Link> : null}
                {page * take < total ? <Link className="small-button" href={queryHref(`${role.toLowerCase()}/${section}`, page + 1, { q, status, sort: params.sort, category: params.category, from: params.from, to: params.to, partnerId: params.partnerId, productId: params.productId, followUpPeriod: params.followUpPeriod })}>Next</Link> : null}
              </div>
            </div>
          </section>
        </>
      )}
    </>
  );
}

function RecordActions({
  row,
  role,
  section,
  employeeOptions,
}: {
  row: TableRow;
  role: Role;
  section: string;
  employeeOptions: { id: string; name: string }[];
}) {
  if (section === "employees" || section === "partners") {
    return (
      <div className="table-actions">
        {role === "ADMIN" ? <form action={updateManagedUser} className="inline-edit-form">
          <input name="userId" type="hidden" value={row.id} />
          <input name="role" type="hidden" value={row.userRole} />
          <label className="field-label">Name<input className="form-control compact-control" defaultValue={row.userName} maxLength={100} name="name" required /></label>
          <label className="field-label">Email<input className="form-control compact-control" defaultValue={row.email} maxLength={254} name="email" required type="email" /></label>
          {row.userRole === "EMPLOYEE" ? (
            <label className="field-label">Department<input className="form-control compact-control" defaultValue={row.department} maxLength={120} name="department" /></label>
          ) : (
            <label className="field-label">Business name<input className="form-control compact-control" defaultValue={row.businessName} maxLength={120} name="businessName" /></label>
          )}
          <button className="small-button" type="submit">Save account</button>
        </form> : null}
        {role === "ADMIN" && row.userRole === "PARTNER" ? row.assignments?.map((assignment) => (
          <form action={unassignPartner} className="inline-form" key={assignment.employeeUserId}>
            <input name="partnerUserId" type="hidden" value={row.id} />
            <input name="employeeUserId" type="hidden" value={assignment.employeeUserId} />
            <span className="table-secondary">Assigned to {assignment.employeeName}</span>
            <ConfirmSubmitButton message="Remove this employee-partner assignment?">Unassign</ConfirmSubmitButton>
          </form>
        )) : null}
        {(role === "EMPLOYEE" || role === "ADMIN") && row.userRole === "PARTNER" ? (
          <div className="verification-review">
            <p className="helper-text">
              Profile verification: {formatStatus(row.partnerVerificationStatus ?? "NOT_SUBMITTED")}
              {row.partnerVerificationReason ? ` · ${row.partnerVerificationReason}` : ""}
              {row.partnerPhone ? ` · Phone: ${row.partnerPhone}` : ""}
              {row.partnerAddress ? ` · Address: ${row.partnerAddress}` : ""}
              {row.partnerPanMasked ? ` · PAN: ${row.partnerPanMasked}` : ""}
            </p>
            {role === "EMPLOYEE" && row.partnerVerificationStatus === "PENDING" ? (
              <form action={reviewPartnerProfile} className="inline-edit-form">
                <input name="partnerUserId" type="hidden" value={row.id} />
                <label className="field-label">Decision
                  <select className="form-control compact-control" name="decision" required>
                    <option value="APPROVED">Approve</option>
                    <option value="CORRECTIONS_REQUESTED">Request corrections</option>
                    <option value="REJECTED">Reject</option>
                  </select>
                </label>
                <label className="field-label">Reason (required unless approved)
                  <input className="form-control compact-control" maxLength={500} minLength={5} name="reason" />
                </label>
                <button className="small-button" type="submit">Save verification</button>
              </form>
            ) : null}
          </div>
        ) : null}
        {role === "ADMIN" ? <form action={toggleUserStatus}>
          <input name="userId" type="hidden" value={row.id} />
          <ConfirmSubmitButton message={row.status === "ACTIVE" ? "Deactivate this account? It will no longer be able to sign in." : "Reactivate this account?"}>
            {row.status === "ACTIVE" ? "Deactivate" : "Reactivate"}
          </ConfirmSubmitButton>
        </form> : null}
      </div>
    );
  }
  if (section === "products") {
    return (
      <div className="table-actions">
        <form action={updateProduct} className="inline-edit-form">
          <input name="productId" type="hidden" value={row.id} />
          <label className="field-label">Name<input className="form-control compact-control" defaultValue={row.primary} maxLength={100} name="name" required /></label>
          <label className="field-label">Category<select className="form-control compact-control" defaultValue={getProductCategory(row.category ?? "") ?? ""} name="category" required><option value="">Choose category</option>{productCategories.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
          <label className="field-label">Commission (INR)<input className="form-control compact-control" defaultValue={row.commissionAmount} min="0" name="commissionAmount" required step="0.01" type="number" /></label>
          <label className="field-label">Commission type<select className="form-control compact-control" defaultValue={row.commissionType ?? "FIXED"} name="commissionType"><option value="FIXED">Fixed amount</option><option value="PERCENTAGE">Percentage</option></select></label>
          <label className="field-label">Description<input className="form-control compact-control" defaultValue={row.description} maxLength={500} name="description" /></label>
          <label className="field-label">Image URL<input className="form-control compact-control" defaultValue={row.imageUrl ?? ""} maxLength={2048} name="imageUrl" type="url" /></label>
          <label className="field-label">Payout explanation<input className="form-control compact-control" defaultValue={row.payoutExplanation} maxLength={2000} name="payoutExplanation" /></label>
          <label className="field-label">Terms and conditions<textarea className="form-control compact-control" defaultValue={row.termsAndConditions} maxLength={10000} name="termsAndConditions" rows={3} /></label>
          <button className="small-button" type="submit">Save product</button>
        </form>
        <form action={toggleProduct}>
          <input name="productId" type="hidden" value={row.id} />
          <ConfirmSubmitButton message={row.status === "ACTIVE" ? "Deactivate this product?" : "Activate this product?"}>
            {row.status === "ACTIVE" ? "Deactivate" : "Activate"}
          </ConfirmSubmitButton>
        </form>
      </div>
    );
  }
  if (section === "campaigns") {
    return (
      <div className="table-actions">
        <form action={updateCampaign} className="inline-edit-form">
          <input name="campaignId" type="hidden" value={row.id} />
          <label className="field-label">Name<input className="form-control compact-control" defaultValue={row.primary} maxLength={100} name="name" required /></label>
          <label className="field-label">Description<input className="form-control compact-control" defaultValue={row.description} maxLength={500} name="description" /></label>
          <button className="small-button" type="submit">Save details</button>
        </form>
        <form action={setCampaignStatus} className="inline-form">
          <input name="campaignId" type="hidden" value={row.id} />
          <select aria-label="Campaign status" className="form-control compact-control" defaultValue={row.status} name="status">
            {["DRAFT", "ACTIVE", "PAUSED", "COMPLETED"].map((item) => <option key={item} value={item}>{formatStatus(item)}</option>)}
          </select>
          <button className="small-button" type="submit">Save status</button>
        </form>
      </div>
    );
  }
  if (section === "leads") {
    const openLeadStatuses = ["RAW", "NEW", "ASSIGNED", "CONTACTED", "IN_PROGRESS", "PENDING", "ACTION_REQUIRED"];
    return (
      <div className="table-actions">
        {role === "ADMIN" && openLeadStatuses.includes(row.status) ? (
          <form action={assignLead} className="inline-form">
            <input name="leadId" type="hidden" value={row.id} />
            <select aria-label="Assign employee" className="form-control compact-control" name="employeeUserId" required defaultValue="">
              <option value="">Assign employee</option>
              {employeeOptions.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
            </select>
            <button className="small-button" type="submit">Assign</button>
          </form>
        ) : null}
        {role === "EMPLOYEE" ? (
          openLeadStatuses.includes(row.status) ? (
          <form action={reviewEmployeeLead} className="inline-edit-form">
            <input name="leadId" type="hidden" value={row.id} />
            <label className="field-label">Review decision
              <select aria-label="Lead review decision" className="form-control compact-control" name="status" required>
                {row.status === "PENDING" ? (
                  <>
                    <option value="APPROVED">Approve</option>
                    <option value="REJECTED">Reject</option>
                    <option value="ACTION_REQUIRED">Action required</option>
                  </>
                ) : row.status === "ACTION_REQUIRED" ? (
                  <option value="PENDING">Return to pending review</option>
                ) : (
                  <option value="PENDING">Move to pending review</option>
                )}
              </select>
            </label>
            <label className="field-label">Commission amount (INR)
              <input className="form-control compact-control" max="1000000" min="0.01" name="amount" step="0.01" type="number" />
            </label>
            <label className="field-label">Reason / correction note
              <input className="form-control compact-control" maxLength={500} name="reason" />
            </label>
            <label className="check-option">
              <input name="skipBalance" type="checkbox" />
              Skip balance credit (Action Required only)
            </label>
            <button className="small-button" type="submit">Save review</button>
          </form>
          ) : null
        ) : role === "ADMIN" && openLeadStatuses.includes(row.status) ? (
          <form action={setLeadStatus} className="inline-form">
            <input name="leadId" type="hidden" value={row.id} />
            <select aria-label="Update non-final lead status" className="form-control compact-control" name="status" defaultValue="" required>
              <option value="" disabled>Update workflow</option>
              {["RAW", "PENDING", "CONTACTED", "IN_PROGRESS"].map((item) => <option key={item} value={item}>{formatStatus(item)}</option>)}
            </select>
            <button className="small-button" type="submit">Update</button>
          </form>
        ) : null}
      </div>
    );
  }
  if (section === "commissions" && row.status === "PENDING") {
    return (
      <form action={reviewCommission} className="inline-form">
        <input name="commissionId" type="hidden" value={row.id} />
        <select aria-label="Commission decision" className="form-control compact-control" name="status"><option value="APPROVED">Approve</option><option value="REJECTED">Reject</option></select>
        <button className="small-button" type="submit">Review</button>
      </form>
    );
  }
  if (section === "notifications" && !row.notificationIsRead) {
    return (
      <form action={markNotificationRead}>
        <input name="notificationId" type="hidden" value={row.id} />
        <button className="small-button" type="submit">Mark as read</button>
      </form>
    );
  }
  if (section === "payouts" && role === "ADMIN") {
    if (row.status === "PENDING") {
      return (
        <form action={reviewPayout} className="inline-form">
          <input name="payoutId" type="hidden" value={row.id} />
          <select aria-label="Withdrawal request decision" className="form-control compact-control" name="status">
            <option value="APPROVED">Approve for manual payment</option>
            <option value="REJECTED">Reject</option>
          </select>
          <button className="small-button" type="submit">Review</button>
        </form>
      );
    }
    if (row.status === "APPROVED" || row.status === "PARTIALLY_PAID") {
      const remaining = Number(row.payoutAmount ?? 0) - Number(row.paidAmount ?? 0);
      return (
        <div className="table-actions">
          <form action={confirmPayoutPayment} className="inline-edit-form">
            <input name="payoutId" type="hidden" value={row.id} />
            <input name="idempotencyKey" type="hidden" value={randomBytes(16).toString("hex")} />
            <label className="field-label">Actual amount paid (INR)
              <input className="form-control compact-control" max={remaining.toFixed(2)} min="0.01" name="amount" required step="0.01" type="number" />
            </label>
            <label className="field-label">Transaction reference
              <input className="form-control compact-control" maxLength={120} name="reference" />
            </label>
            <p className="helper-text">Confirm only after manual payment is complete. This action records the payment; it does not transfer funds.</p>
            <ConfirmSubmitButton message="Confirm this actual manual payment and debit the wallet?">Record payment</ConfirmSubmitButton>
          </form>
        </div>
      );
    }
    return <span className="table-secondary">No further actions</span>;
  }
  return null;
}
