import Link from "next/link";
import { notFound, unstable_rethrow } from "next/navigation";
import type { Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { logServerError } from "@/lib/server-error";
import { requireRole } from "@/lib/auth/permissions";
import {
  assignLead,
  assignPartner,
  createCampaign,
  createEmployee,
  createPartner,
  createProduct,
  recordFollowUp,
  requestPayout,
  reviewCommission,
  reviewPayout,
  savePlatformSetting,
  setCampaignStatus,
  setLeadStatus,
  submitReferral,
  toggleProduct,
  toggleUserStatus,
  unassignPartner,
  updateCampaign,
  updateManagedUser,
  updateOwnProfile,
  updateProduct,
} from "@/app/actions";
import { ConfirmSubmitButton } from "@/components/panels/confirm-submit-button";
import { FormSubmitButton } from "@/components/panels/form-submit-button";

type SearchParams = {
  q?: string;
  status?: string;
  sort?: string;
  page?: string;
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
  assignments?: { employeeUserId: string; employeeName: string }[];
  category?: string;
  description?: string;
  commissionAmount?: string;
};

const pageDetails: Record<string, { title: string; description: string }> = {
  employees: { title: "Employee management", description: "Manage employee access and partner assignments." },
  partners: { title: "Partner management", description: "Manage partner accounts and employee coverage." },
  products: { title: "Product management", description: "Maintain the demo catalog and per-product commission rules." },
  campaigns: { title: "Campaign management", description: "Create campaigns and control their availability." },
  leads: { title: "Lead management", description: "Review the referral pipeline and manage authorized lead actions." },
  followups: { title: "Follow-up management", description: "Log structured follow-up outcomes for leads assigned to you." },
  commissions: { title: "Commission management", description: "Review configured demo commission records." },
  payouts: { title: "Payout management", description: "Review demo requests; no payment is ever sent." },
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
  leads: ["NEW", "ASSIGNED", "CONTACTED", "IN_PROGRESS", "APPROVED", "REJECTED", "COMPLETED"],
  commissions: ["PENDING", "APPROVED", "REJECTED", "PAID"],
  payouts: ["PENDING", "APPROVED", "REJECTED", "DEMO_COMPLETED"],
};

const formatStatus = (status: string) =>
  status
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");

const dateLabel = (date: Date) =>
  new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(date);

function getWhereSearch(q: string) {
  return q ? { contains: q, mode: "insensitive" as const } : undefined;
}

function queryHref(
  section: string,
  page: number,
  search: Pick<SearchParams, "q" | "status" | "sort">,
) {
  const params = new URLSearchParams();
  if (search.q) params.set("q", search.q);
  if (search.status) params.set("status", search.status);
  if (search.sort) params.set("sort", search.sort);
  params.set("page", String(page));
  return `/` + section + `?${params.toString()}`;
}

function Field({
  label,
  name,
  required = false,
  type = "text",
  placeholder,
  defaultValue,
}: {
  label: string;
  name: string;
  required?: boolean;
  type?: string;
  placeholder?: string;
  defaultValue?: string;
}) {
  return (
    <label className="field-label">
      {label}
      <input
        className="form-control"
        defaultValue={defaultValue}
        maxLength={name === "description" ? 500 : 120}
        name={name}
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
  } | null = null;
  let employeeOptions: { id: string; name: string }[] = [];
  let partnerOptions: { id: string; name: string }[] = [];
  let productOptions: { id: string; name: string }[] = [];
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
      secondary: `${user.email} · ${user.employeeProfile?.department ?? "No department"} · ${user.employeeAssignments.length} partners`,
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
    rows = users.map((user) => ({
      id: user.id,
      primary: user.partnerProfile?.businessName || user.name,
      secondary: `${user.email} · Employee: ${user.partnerAssignments[0]?.employee.name ?? "Unassigned"}`,
      status: user.status,
      date: user.createdAt,
      userRole: "PARTNER",
      userName: user.name,
      email: user.email,
      businessName: user.partnerProfile?.businessName ?? "",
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
      ...(search ? { OR: [{ name: search }, { category: search }, { description: search }] } : {}),
    };
    const [products, count] = await Promise.all([
      prisma.product.findMany({ where, orderBy: { createdAt: order }, skip, take }),
      prisma.product.count({ where }),
    ]);
    rows = products.map((product) => ({
      id: product.id,
      primary: product.name,
      secondary: `${product.category} · Demo commission ₹${Number(product.commissionAmount).toFixed(2)} · ${product.description || "No description"}`,
      status: product.active ? "ACTIVE" : "INACTIVE",
      date: product.createdAt,
      category: product.category,
      description: product.description,
      commissionAmount: Number(product.commissionAmount).toFixed(2),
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
      ? { assignedEmployeeId: actor.id }
      : role === "PARTNER"
        ? { partnerUserId: actor.id }
        : {};
    const where = {
      ...scope,
      ...(status ? { status: status as "NEW" | "ASSIGNED" | "CONTACTED" | "IN_PROGRESS" | "APPROVED" | "REJECTED" | "COMPLETED" } : {}),
      ...(search ? { OR: [{ customerLabel: search }, { product: { name: search } }, { partner: { name: search } }] } : {}),
    };
    const [leads, count, employees] = await Promise.all([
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
    ]);
    rows = leads.map((lead) => ({
      id: lead.id,
      primary: lead.customerLabel,
      secondary: `${lead.product.name} · Partner: ${lead.partner.name} · Employee: ${lead.assignedEmployee?.name ?? "Unassigned"}`,
      status: lead.status,
      date: lead.createdAt,
    }));
    total = count;
    employeeOptions = employees;
  } else if (section === "followups") {
    const where = {
      employeeId: actor.id,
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
        where: { assignedEmployeeId: actor.id, status: { in: ["NEW", "ASSIGNED", "CONTACTED", "IN_PROGRESS"] } },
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
      secondary: `${commission.product.name} · Demo amount ₹${Number(commission.amount).toFixed(2)}`,
      status: commission.status,
      date: commission.createdAt,
    }));
    total = count;
  } else if (section === "payouts") {
    const where = {
      ...(role === "PARTNER" ? { partnerUserId: actor.id } : {}),
      ...(status ? { status: status as "PENDING" | "APPROVED" | "REJECTED" | "DEMO_COMPLETED" } : {}),
      ...(search ? { partner: { OR: [{ name: search }, { email: search }] } } : {}),
    };
    const [payouts, count] = await Promise.all([
      prisma.payoutRequest.findMany({
        where,
        include: { partner: { select: { name: true } } },
        orderBy: { requestedAt: order },
        skip,
        take,
      }),
      prisma.payoutRequest.count({ where }),
    ]);
    rows = payouts.map((payout) => ({
      id: payout.id,
      primary: `${payout.partner.name} · ₹${Number(payout.amount).toFixed(2)}`,
      secondary: `${payout.demoNotice} · Requested ${dateLabel(payout.requestedAt)}`,
      status: payout.status,
      date: payout.requestedAt,
    }));
    total = count;
  } else if (section === "profile") {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: actor.id },
      select: {
        id: true,
        name: true,
        email: true,
        employeeProfile: true,
        partnerProfile: true,
      },
    });
    profile = {
      name: user.name,
      email: user.email,
      department: user.employeeProfile?.department,
      businessName: user.partnerProfile?.businessName,
    };
  } else if (section === "settings") {
    const where = search ? { key: search } : {};
    const [settings, count] = await Promise.all([
      prisma.platformSetting.findMany({ where, orderBy: { key: "asc" }, skip, take }),
      prisma.platformSetting.count({ where }),
    ]);
    rows = settings.map((setting) => ({
      id: setting.key,
      primary: setting.key,
      secondary: setting.value,
      status: "CONFIGURED",
      date: setting.updatedAt,
    }));
    total = count;
  } else if (section === "reports" || section === "performance") {
    const isAdmin = role === "ADMIN";
    const assignedTo = isAdmin ? {} : { assignedEmployeeId: actor.id };
    const partnerScope = role === "PARTNER" ? { partnerUserId: actor.id } : {};
    if (section === "reports" && isAdmin) {
      const [employees, partners, leads, completedLeads, commissions, payouts, products, campaigns, productDetails, campaignDetails] = await Promise.all([
        prisma.user.count({ where: { role: "EMPLOYEE" } }),
        prisma.user.count({ where: { role: "PARTNER" } }),
        prisma.lead.count(),
        prisma.lead.count({ where: { status: "COMPLETED" } }),
        prisma.commission.aggregate({ _sum: { amount: true }, _count: true }),
        prisma.payoutRequest.aggregate({ _sum: { amount: true }, _count: true }),
        prisma.product.count({ where: { active: true } }),
        prisma.campaign.count({ where: { status: "ACTIVE" } }),
        prisma.product.findMany({
          orderBy: { name: "asc" },
          include: { _count: { select: { leads: true, commissions: true } } },
          take: 8,
        }),
        prisma.campaign.findMany({
          orderBy: { createdAt: "desc" },
          include: { _count: { select: { products: true } } },
          take: 8,
        }),
      ]);
      const conversionRate = leads ? ((completedLeads / leads) * 100).toFixed(1) : "0.0";
      reportMetrics = [
        { label: "Employees", value: String(employees), note: "Database accounts" },
        { label: "Partners", value: String(partners), note: "Database accounts" },
        { label: "Leads", value: String(leads), note: `${completedLeads} completed · ${conversionRate}% completion rate` },
        { label: "Active products", value: String(products), note: `${campaigns} active campaigns` },
        { label: "Commission records", value: String(commissions._count), note: `₹${Number(commissions._sum.amount ?? 0).toFixed(2)} configured total` },
        { label: "Payout requests", value: String(payouts._count), note: `₹${Number(payouts._sum.amount ?? 0).toFixed(2)} requested · demo only` },
      ];
      reportRows = [
        ...productDetails.map((product) => ({
          id: `product-${product.id}`,
          primary: product.name,
          secondary: `${product.category} · ${product._count.leads} leads · ${product._count.commissions} commissions`,
          status: product.active ? "ACTIVE" : "INACTIVE",
          date: product.updatedAt,
        })),
        ...campaignDetails.map((campaign) => ({
          id: `campaign-${campaign.id}`,
          primary: campaign.name,
          secondary: `${campaign._count.products} linked products · ${campaign.description || "No description"}`,
          status: campaign.status,
          date: campaign.updatedAt,
        })),
      ];
    } else if (section === "performance") {
      const [partners, leads, followups, completed] = await Promise.all([
        prisma.employeePartner.count({ where: { employeeUserId: actor.id } }),
        prisma.lead.count({ where: assignedTo }),
        prisma.followUp.count({ where: { employeeId: actor.id } }),
        prisma.lead.count({ where: { ...assignedTo, status: "COMPLETED" } }),
      ]);
      reportMetrics = [
        { label: "Assigned partners", value: String(partners), note: "Current assignments" },
        { label: "Assigned leads", value: String(leads), note: "Current and historical leads" },
        { label: "Follow-ups", value: String(followups), note: "Recorded by you" },
        { label: "Completed leads", value: String(completed), note: "Database status" },
      ];
    } else if (role === "PARTNER") {
      const [referrals, leads, approved, pending, payouts] = await Promise.all([
        prisma.referral.count({ where: partnerScope }),
        prisma.lead.count({ where: partnerScope }),
        prisma.commission.aggregate({ where: { ...partnerScope, status: "APPROVED" }, _sum: { amount: true } }),
        prisma.commission.aggregate({ where: { ...partnerScope, status: "PENDING" }, _sum: { amount: true } }),
        prisma.payoutRequest.aggregate({ where: partnerScope, _sum: { amount: true }, _count: true }),
      ]);
      reportMetrics = [
        { label: "Referrals", value: String(referrals), note: "Submitted by you" },
        { label: "Leads", value: String(leads), note: "Your records" },
        { label: "Approved commissions", value: `₹${Number(approved._sum.amount ?? 0).toFixed(2)}`, note: "Demo balance" },
        { label: "Pending commissions", value: `₹${Number(pending._sum.amount ?? 0).toFixed(2)}`, note: "Awaiting review" },
        { label: "Payout requests", value: String(payouts._count), note: `₹${Number(payouts._sum.amount ?? 0).toFixed(2)} · demo only` },
      ];
    }
  }

  if (section === "profile" && !profile) notFound();
  const canFilterStatus = validStatuses.length > 0;
  const canSort = section !== "settings";
  const showActions = role === "ADMIN"
    ? ["employees", "partners", "products", "campaigns", "leads", "commissions", "payouts"].includes(section)
    : role === "EMPLOYEE" && section === "leads";

  return (
    <>
      <div className="page-breadcrumb"><Link href={`/${role.toLowerCase()}`}>Overview</Link> / {details.title}</div>
      <div className="page-heading">
        <div>
          <span className="eyebrow">{role.toLowerCase()} workspace</span>
          <h1>{details.title}</h1>
          <p>{details.description}</p>
        </div>
        <span className="demo-badge">Database records · demo only</span>
      </div>

      {params.notice ? <p className="notice-banner" role="status">{params.notice}</p> : null}
      {params.error ? <p className="notice-banner" data-kind="error" role="alert">{params.error}</p> : null}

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
          <div className="card-heading"><div><h2>Add approved demo product</h2><p>Commission amount is a fixed demo amount per completed lead.</p></div></div>
          <form action={createProduct}>
            <div className="form-grid two-columns">
              <Field label="Product name" name="name" required />
              <Field label="Category" name="category" required />
              <Field label="Commission amount (INR)" name="commissionAmount" required type="number" placeholder="0.00" />
              <Field label="Description" name="description" placeholder="Optional demo description" />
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
          <div className="card-heading"><div><h2>Submit a referral</h2><p>Only a pseudonymous label is saved. Do not enter real names, IDs, financial data, or contact details.</p></div></div>
          <form action={submitReferral}>
            <label className="field-label">Available product<select className="form-control" name="productId" required><option value="">Select product</option>{productOptions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <div className="form-actions"><FormSubmitButton>Submit referral</FormSubmitButton></div>
          </form>
        </section>
      ) : null}

      {section === "followups" ? (
        <section className="content-card form-card">
          <div className="card-heading"><div><h2>Record a follow-up</h2><p>Choose a structured outcome; do not enter customer identity or financial details.</p></div></div>
          <form action={recordFollowUp}>
            <div className="form-grid two-columns">
              <label className="field-label">Assigned lead<select className="form-control" name="leadId" required><option value="">Select lead</option>{leadOptions.map((item) => <option key={item.id} value={item.id}>{item.customerLabel} · {item.product.name}</option>)}</select></label>
              <label className="field-label">Outcome<select className="form-control" name="outcome" required><option value="">Select outcome</option><option>No answer</option><option>Callback requested</option><option>Information shared</option><option>Needs review</option></select></label>
            </div>
            <div className="form-actions"><FormSubmitButton>Save follow-up</FormSubmitButton></div>
          </form>
        </section>
      ) : null}

      {section === "payouts" && role === "PARTNER" ? (
        <section className="content-card form-card">
          <div className="card-heading"><div><h2>Request a demo payout</h2><p>DEMO ONLY. Requests are recorded for review; no funds are sent or transferred.</p></div></div>
          <form action={requestPayout}>
            <Field label="Amount (INR)" name="amount" required type="number" placeholder="0.00" />
            <div className="form-actions"><FormSubmitButton>Submit demo request</FormSubmitButton></div>
          </form>
        </section>
      ) : null}

      {section === "profile" && profile ? (
        <section className="content-card form-card">
          <div className="card-heading"><div><h2>Profile details</h2><p>Login email is managed by the platform and cannot be changed here.</p></div></div>
          <form action={updateOwnProfile}>
            <div className="form-grid two-columns">
              <Field defaultValue={profile.name} label="Name" name="name" required />
              <label className="field-label">Email<input className="form-control" readOnly value={profile.email} /></label>
              {role === "EMPLOYEE" ? <Field defaultValue={profile.department ?? ""} label="Department" name="department" /> : <Field defaultValue={profile.businessName ?? ""} label="Business name" name="businessName" />}
            </div>
            <div className="form-actions"><FormSubmitButton>Save profile</FormSubmitButton></div>
          </form>
        </section>
      ) : null}

      {section === "settings" ? (
        <section className="content-card form-card">
          <div className="card-heading"><div><h2>Update a setting</h2><p>Only demo mode, currency label, and support contact can be edited.</p></div></div>
          <form action={savePlatformSetting}>
            <div className="form-grid two-columns">
              <label className="field-label">Setting<select className="form-control" name="key"><option value="demo_mode">demo_mode</option><option value="commission_currency">commission_currency</option><option value="support_email">support_email</option></select></label>
              <Field label="Value" name="value" required />
            </div>
            <div className="form-actions"><FormSubmitButton>Save setting</FormSubmitButton></div>
          </form>
        </section>
      ) : null}

      {section === "reports" || section === "performance" || section === "profile" ? null : (
        <>
          <form action={`/${role.toLowerCase()}/${section}`} className="workspace-toolbar" method="get">
            <label className="field-label">
              Search
              <input className="form-control" defaultValue={q} maxLength={80} name="q" placeholder={`Search ${details.title.toLowerCase()}...`} />
            </label>
            {canFilterStatus ? <StatusFilter options={validStatuses} section={section} value={status} /> : null}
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
              <span className="demo-badge">Demo environment</span>
            </div>
            {rows.length ? (
              <div className="workspace-table-wrap">
                <table className="workspace-table">
                  <thead><tr><th>Record</th><th>Status</th><th>Created</th>{showActions ? <th>Actions</th> : null}</tr></thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.id}>
                        <td><span className="table-primary">{row.primary}</span><span className="table-secondary">{row.secondary}</span></td>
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
                {page > 1 ? <Link className="small-button" href={queryHref(`${role.toLowerCase()}/${section}`, page - 1, { q, status, sort: params.sort })}>Previous</Link> : null}
                {page * take < total ? <Link className="small-button" href={queryHref(`${role.toLowerCase()}/${section}`, page + 1, { q, status, sort: params.sort })}>Next</Link> : null}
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
        <form action={updateManagedUser} className="inline-edit-form">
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
        </form>
        {row.userRole === "PARTNER" ? row.assignments?.map((assignment) => (
          <form action={unassignPartner} className="inline-form" key={assignment.employeeUserId}>
            <input name="partnerUserId" type="hidden" value={row.id} />
            <input name="employeeUserId" type="hidden" value={assignment.employeeUserId} />
            <span className="table-secondary">Assigned to {assignment.employeeName}</span>
            <ConfirmSubmitButton message="Remove this employee-partner assignment?">Unassign</ConfirmSubmitButton>
          </form>
        )) : null}
        <form action={toggleUserStatus}>
          <input name="userId" type="hidden" value={row.id} />
          <ConfirmSubmitButton message={row.status === "ACTIVE" ? "Deactivate this account? It will no longer be able to sign in." : "Reactivate this account?"}>
            {row.status === "ACTIVE" ? "Deactivate" : "Reactivate"}
          </ConfirmSubmitButton>
        </form>
      </div>
    );
  }
  if (section === "products") {
    return (
      <div className="table-actions">
        <form action={updateProduct} className="inline-edit-form">
          <input name="productId" type="hidden" value={row.id} />
          <label className="field-label">Name<input className="form-control compact-control" defaultValue={row.primary} maxLength={100} name="name" required /></label>
          <label className="field-label">Category<input className="form-control compact-control" defaultValue={row.category} maxLength={80} name="category" required /></label>
          <label className="field-label">Commission (INR)<input className="form-control compact-control" defaultValue={row.commissionAmount} min="0" name="commissionAmount" required step="0.01" type="number" /></label>
          <label className="field-label">Description<input className="form-control compact-control" defaultValue={row.description} maxLength={500} name="description" /></label>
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
    return (
      <div className="table-actions">
        {role === "ADMIN" ? (
          <form action={assignLead} className="inline-form">
            <input name="leadId" type="hidden" value={row.id} />
            <select aria-label="Assign employee" className="form-control compact-control" name="employeeUserId" required defaultValue="">
              <option value="">Assign employee</option>
              {employeeOptions.map((employee) => <option key={employee.id} value={employee.id}>{employee.name}</option>)}
            </select>
            <button className="small-button" type="submit">Assign</button>
          </form>
        ) : null}
        <form action={setLeadStatus} className="inline-form">
          <input name="leadId" type="hidden" value={row.id} />
          <select aria-label="Update lead status" className="form-control compact-control" name="status" defaultValue="">
            <option value="" disabled>Update status</option>
            {(role === "ADMIN" ? ["NEW", "ASSIGNED", "CONTACTED", "IN_PROGRESS", "APPROVED", "REJECTED", "COMPLETED"] : ["CONTACTED", "IN_PROGRESS"]).map((item) => <option key={item} value={item}>{formatStatus(item)}</option>)}
          </select>
          <button className="small-button" type="submit">Update</button>
        </form>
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
  if (section === "payouts" && role === "ADMIN") {
    const options = row.status === "PENDING"
      ? [{ value: "APPROVED", label: "Approve demo request" }, { value: "REJECTED", label: "Reject" }]
      : row.status === "APPROVED"
        ? [{ value: "DEMO_COMPLETED", label: "Mark demo complete" }, { value: "REJECTED", label: "Reject" }]
        : [];
    return options.length ? (
      <form action={reviewPayout} className="inline-form">
        <input name="payoutId" type="hidden" value={row.id} />
        <select aria-label="Demo payout decision" className="form-control compact-control" name="status">{options.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select>
        <button className="small-button" type="submit">Review</button>
      </form>
    ) : <span className="table-secondary">No further actions</span>;
  }
  return null;
}
