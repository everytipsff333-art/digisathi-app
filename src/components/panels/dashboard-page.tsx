import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Prisma, type Role } from "@prisma/client";
import { requireRole } from "@/lib/auth/permissions";
import { prisma } from "@/lib/prisma";
import { logServerError } from "@/lib/server-error";
import {
  getEmployeeFollowUpScope,
  getEmployeeLeadScope,
} from "@/lib/employee-scope";

type Metric = { label: string; value: string; note: string };

const currency = (amount: unknown) =>
  `₹${Number(amount ?? 0).toFixed(2)}`;

export async function DashboardPage({ role }: { role: Role }) {
  try {
    return await renderDashboardPage({ role });
  } catch (error) {
    unstable_rethrow(error);
    logServerError(`dashboard:${role.toLowerCase()}`, error);
    throw error;
  }
}

async function renderDashboardPage({ role }: { role: Role }) {
  const user = await requireRole([role]);
  let title = "Workspace overview";
  const description = "A live view of activity in your DigiSathi workspace.";
  let metrics: Metric[] = [];
  let activity: { id: string; title: string; detail: string; status: string }[] = [];
  let shortcuts: { label: string; href: string }[] = [];
  let pipeline: { label: string; value: number }[] = [];

  if (role === "ADMIN") {
    const [
      employees,
      activeEmployees,
      partners,
      verifiedPartners,
      leads,
      pendingLeads,
      approvedLeads,
      rejectedLeads,
      actionRequiredLeads,
      campaigns,
      distributed,
      paid,
      paymentRequests,
      recent,
    ] =
      await Promise.all([
        prisma.user.count({ where: { role: "EMPLOYEE" } }),
        prisma.user.count({ where: { role: "EMPLOYEE", status: "ACTIVE" } }),
        prisma.user.count({ where: { role: "PARTNER" } }),
        prisma.partnerProfile.count({ where: { verificationStatus: "APPROVED" } }),
        prisma.lead.count(),
        prisma.lead.count({ where: { status: "PENDING" } }),
        prisma.lead.count({ where: { status: "APPROVED" } }),
        prisma.lead.count({ where: { status: "REJECTED" } }),
        prisma.lead.count({ where: { status: "ACTION_REQUIRED" } }),
        prisma.campaign.count({ where: { status: "ACTIVE" } }),
        prisma.walletTransaction.aggregate({
          where: { type: "CREDIT" },
          _sum: { amount: true },
        }),
        prisma.payoutPayment.aggregate({ _sum: { amount: true } }),
        prisma.payoutRequest.aggregate({
          where: { status: { in: ["PENDING", "APPROVED", "PARTIALLY_PAID"] } },
          _sum: { amount: true, paidAmount: true },
          _count: true,
        }),
        prisma.auditLog.findMany({
          take: 5,
          orderBy: { createdAt: "desc" },
          include: { actor: { select: { name: true } } },
        }),
      ]);
    title = "Admin dashboard";
    const amountDistributed = distributed._sum.amount ?? new Prisma.Decimal(0);
    const amountPaid = paid._sum.amount ?? new Prisma.Decimal(0);
    const amountRequested = (paymentRequests._sum.amount ?? new Prisma.Decimal(0))
      .minus(paymentRequests._sum.paidAmount ?? new Prisma.Decimal(0));
    const amountPayable = amountDistributed.minus(amountPaid);
    metrics = [
      { label: "Employees", value: String(employees), note: `${activeEmployees} active` },
      { label: "Partners", value: String(partners), note: `${verifiedPartners} verified` },
      { label: "Leads", value: String(leads), note: `${pendingLeads} pending · ${approvedLeads} approved · ${rejectedLeads} rejected · ${actionRequiredLeads} action required` },
      { label: "Active campaigns", value: String(campaigns), note: "Database campaigns" },
      { label: "Distributed", value: currency(amountDistributed), note: "Wallet credit ledger" },
      { label: "Payable", value: currency(amountPayable), note: "Distributed less actual payments" },
      { label: "Payment requested", value: currency(amountRequested), note: `${paymentRequests._count} open requests` },
      { label: "Paid", value: currency(amountPaid), note: "Confirmed payment records" },
    ];
    pipeline = [
      { label: "Pending review", value: pendingLeads },
      { label: "Approved", value: approvedLeads },
      { label: "Action required", value: actionRequiredLeads },
      { label: "Rejected", value: rejectedLeads },
    ];
    activity = recent.map((event) => ({
      id: event.id,
      title: `${event.action.replaceAll("_", " ")} · ${event.entity}`,
      detail: `${event.actor?.name ?? "System"} · ${new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(event.createdAt)}`,
      status: event.action,
    }));
    shortcuts = [
      { label: "Review lead pipeline", href: "/admin/leads" },
      { label: "Manage partners", href: "/admin/partners" },
      { label: "Review commissions", href: "/admin/commissions" },
      { label: "Review payout requests", href: "/admin/payouts" },
    ];
  } else if (role === "EMPLOYEE") {
    const now = new Date();
    const employeeLeadScope = getEmployeeLeadScope(user.id);
    const [partners, leads, raw, pending, approved, rejected, actionRequired, followUps, completed, assignedLeads, employee] = await Promise.all([
      prisma.employeePartner.count({ where: { employeeUserId: user.id } }),
      prisma.lead.count({ where: employeeLeadScope }),
      prisma.lead.count({ where: { ...employeeLeadScope, status: "RAW" } }),
      prisma.lead.count({ where: { ...employeeLeadScope, status: "PENDING" } }),
      prisma.lead.count({ where: { ...employeeLeadScope, status: "APPROVED" } }),
      prisma.lead.count({ where: { ...employeeLeadScope, status: "REJECTED" } }),
      prisma.lead.count({ where: { ...employeeLeadScope, status: "ACTION_REQUIRED" } }),
      prisma.followUp.count({
        where: { ...getEmployeeFollowUpScope(user.id), followUpAt: { gte: now } },
      }),
      prisma.lead.count({
        where: { ...employeeLeadScope, status: { in: ["COMPLETED", "PAID"] } },
      }),
      prisma.lead.findMany({
        where: employeeLeadScope,
        take: 5,
        orderBy: { updatedAt: "desc" },
        include: {
          product: { select: { name: true } },
          partner: { select: { name: true } },
        },
      }),
      prisma.user.findUnique({
        where: { id: user.id },
        select: { lastLoginAt: true },
      }),
    ]);
    title = "Employee dashboard";
    metrics = [
      { label: "Assigned partners", value: String(partners), note: "Current assignments" },
      { label: "Assigned leads", value: String(leads), note: "Only leads assigned to you" },
      { label: "Raw leads", value: String(raw), note: "Awaiting initial review" },
      { label: "Pending leads", value: String(pending), note: "Ready for review" },
      { label: "Approved leads", value: String(approved), note: "Credit recorded atomically" },
      { label: "Rejected leads", value: String(rejected), note: "Closed with a reason" },
      { label: "Action required", value: String(actionRequired), note: "Waiting on Partner corrections" },
      { label: "Follow-ups", value: String(followUps), note: "Scheduled from today onward" },
      { label: "Completed leads", value: String(completed), note: "Paid or legacy completed status" },
      {
        label: "Last login",
        value: employee?.lastLoginAt
          ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(employee.lastLoginAt)
          : "Never",
        note: "Most recent successful sign-in",
      },
    ];
    pipeline = [
      { label: "Raw", value: raw },
      { label: "Pending", value: pending },
      { label: "Approved", value: approved },
      { label: "Action required", value: actionRequired },
      { label: "Rejected", value: rejected },
    ];
    activity = assignedLeads.map((lead) => ({
      id: lead.id,
      title: lead.customerLabel,
      detail: `${lead.product.name} · Partner ${lead.partner.name}`,
      status: lead.status,
    }));
    shortcuts = [
      { label: "View assigned partners", href: "/employee/partners" },
      { label: "Manage assigned leads", href: "/employee/leads" },
      { label: "Record a follow-up", href: "/employee/followups" },
      { label: "View performance", href: "/employee/performance" },
    ];
  } else {
    const [
      referrals,
      leads,
      approvedCommissions,
      pendingCommissions,
      payouts,
      recent,
      approvedLeads,
      pendingLeads,
    ] = await Promise.all([
      prisma.referral.count({ where: { partnerUserId: user.id } }),
      prisma.lead.count({ where: { partnerUserId: user.id } }),
      prisma.commission.aggregate({
        where: { partnerUserId: user.id, status: "APPROVED" },
        _sum: { amount: true },
      }),
      prisma.commission.aggregate({
        where: { partnerUserId: user.id, status: "PENDING" },
        _sum: { amount: true },
      }),
      prisma.payoutRequest.count({ where: { partnerUserId: user.id } }),
      prisma.lead.findMany({
        where: { partnerUserId: user.id },
        take: 5,
        orderBy: { updatedAt: "desc" },
        include: { product: { select: { name: true } } },
      }),
      prisma.lead.count({
        where: { partnerUserId: user.id, status: { in: ["APPROVED", "PAID"] } },
      }),
      prisma.lead.count({ where: { partnerUserId: user.id, status: "PENDING" } }),
    ]);
    title = "Partner dashboard";
    metrics = [
      { label: "Referrals", value: String(referrals), note: "Submitted by you" },
      { label: "My leads", value: String(leads), note: "Only your records" },
      { label: "Approved commissions", value: currency(approvedCommissions._sum.amount), note: "Approved commission records" },
      { label: "Pending commissions", value: currency(pendingCommissions._sum.amount), note: "Awaiting review" },
      { label: "Payout requests", value: String(payouts), note: "Reviewed manually" },
    ];
    pipeline = [
      { label: "Approved", value: approvedLeads },
      { label: "Pending", value: pendingLeads },
      { label: "In progress", value: Math.max(0, leads - approvedLeads - pendingLeads) },
    ];
    activity = recent.map((lead) => ({
      id: lead.id,
      title: lead.customerLabel,
      detail: `${lead.product.name} · Updated ${new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(lead.updatedAt)}`,
      status: lead.status,
    }));
    shortcuts = [
      { label: "Submit a referral", href: "/partner/referrals" },
      { label: "Browse products", href: "/partner/products" },
      { label: "View commissions", href: "/partner/commissions" },
      { label: "Request a withdrawal", href: "/partner/payouts" },
    ];
  }

  return (
    <div className={`dashboard-view dashboard-${role.toLowerCase()}`}>
      <div className="page-heading">
        <div>
          <span className="eyebrow">{role.toLowerCase()} workspace</span>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        <span className="demo-badge">Live workspace data</span>
      </div>
      <section aria-label="Database-driven statistics" className="metric-grid">
        {metrics.map((metric) => (
          <article className="metric-card" key={metric.label}>
            <span className="metric-label">{metric.label}</span>
            <strong className="metric-value">{metric.value}</strong>
            <span className="metric-footnote">{metric.note}</span>
          </article>
        ))}
      </section>
      <div className="content-grid">
        <section aria-labelledby="recent-activity" className="content-card">
          <div className="card-heading">
            <div><h2 id="recent-activity">Recent activity</h2><p>Records from the current database, not illustrative figures.</p></div>
            <span className="demo-badge">Database</span>
          </div>
          {activity.length ? (
            <div className="simple-list">
              {activity.map((item) => (
                <div className="list-row" key={item.id}>
                  <div className="list-main"><strong>{item.title}</strong><span>{item.detail}</span></div>
                  <span className="status-pill">{item.status.replaceAll("_", " ")}</span>
                </div>
              ))}
            </div>
          ) : <div className="empty-state">No matching records yet. Start by using one of the workspace actions.</div>}
        </section>
        <aside className="content-card">
          <div className="card-heading"><div><h2>Quick actions</h2><p>Go directly to a workspace task.</p></div></div>
          <div className="quick-links">
            {shortcuts.map((shortcut) => <Link className="quick-link" href={shortcut.href} key={shortcut.href}>{shortcut.label}<span aria-hidden="true">→</span></Link>)}
          </div>
          {role === "PARTNER" ? <p className="helper-text">Withdrawal requests are reviewed manually. Payments are not initiated by DigiSathi.</p> : null}
        </aside>
      </div>
      <section aria-labelledby="pipeline-title" className="content-card pipeline-card">
        <div className="card-heading">
          <div>
            <h2 id="pipeline-title">Lead pipeline</h2>
            <p>Current lead status distribution</p>
          </div>
          <Link className="small-button" href={`/${role.toLowerCase()}/leads`}>Open leads</Link>
        </div>
        <div className="pipeline-bars">
          {pipeline.map((item) => {
            const maximum = Math.max(1, ...pipeline.map((entry) => entry.value));
            const percentage = Math.round((item.value / maximum) * 100);
            return (
              <div className="pipeline-row" key={item.label}>
                <span>{item.label}</span>
                <progress aria-label={`${item.label}: ${item.value}`} max="100" value={percentage} />
                <strong>{item.value}</strong>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
