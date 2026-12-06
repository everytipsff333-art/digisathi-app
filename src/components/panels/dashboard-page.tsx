import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import type { Role } from "@prisma/client";
import { requireRole } from "@/lib/auth/permissions";
import { prisma } from "@/lib/prisma";
import { logServerError } from "@/lib/server-error";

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
  const description = "Current activity from records saved in the DigiSathi demo database.";
  let metrics: Metric[] = [];
  let activity: { id: string; title: string; detail: string; status: string }[] = [];
  let shortcuts: { label: string; href: string }[] = [];

  if (role === "ADMIN") {
    const [employees, partners, leads, completed, campaigns, commissions, payouts, recent] =
      await Promise.all([
        prisma.user.count({ where: { role: "EMPLOYEE", status: "ACTIVE" } }),
        prisma.user.count({ where: { role: "PARTNER", status: "ACTIVE" } }),
        prisma.lead.count(),
        prisma.lead.count({ where: { status: "COMPLETED" } }),
        prisma.campaign.count({ where: { status: "ACTIVE" } }),
        prisma.commission.aggregate({ _sum: { amount: true }, _count: true }),
        prisma.payoutRequest.aggregate({ _sum: { amount: true }, _count: true }),
        prisma.lead.findMany({
          take: 5,
          orderBy: { updatedAt: "desc" },
          include: {
            partner: { select: { name: true } },
            product: { select: { name: true } },
          },
        }),
      ]);
    title = "Admin dashboard";
    metrics = [
      { label: "Active employees", value: String(employees), note: "Database accounts" },
      { label: "Active partners", value: String(partners), note: "Database accounts" },
      { label: "Leads", value: String(leads), note: `${completed} completed` },
      { label: "Active campaigns", value: String(campaigns), note: "Database campaigns" },
      { label: "Commissions", value: String(commissions._count), note: `${currency(commissions._sum.amount)} configured · demo` },
      { label: "Payout requests", value: String(payouts._count), note: `${currency(payouts._sum.amount)} requested · demo only` },
    ];
    activity = recent.map((lead) => ({
      id: lead.id,
      title: lead.customerLabel,
      detail: `${lead.product.name} · Partner ${lead.partner.name}`,
      status: lead.status,
    }));
    shortcuts = [
      { label: "Review lead pipeline", href: "/admin/leads" },
      { label: "Manage partners", href: "/admin/partners" },
      { label: "Review commissions", href: "/admin/commissions" },
      { label: "Review demo payouts", href: "/admin/payouts" },
    ];
  } else if (role === "EMPLOYEE") {
    const [partners, leads, followUps, completed, assignedLeads] = await Promise.all([
      prisma.employeePartner.count({ where: { employeeUserId: user.id } }),
      prisma.lead.count({ where: { assignedEmployeeId: user.id } }),
      prisma.followUp.count({ where: { employeeId: user.id } }),
      prisma.lead.count({ where: { assignedEmployeeId: user.id, status: "COMPLETED" } }),
      prisma.lead.findMany({
        where: { assignedEmployeeId: user.id },
        take: 5,
        orderBy: { updatedAt: "desc" },
        include: {
          product: { select: { name: true } },
          partner: { select: { name: true } },
        },
      }),
    ]);
    title = "Employee dashboard";
    metrics = [
      { label: "Assigned partners", value: String(partners), note: "Current assignments" },
      { label: "Assigned leads", value: String(leads), note: "Only leads assigned to you" },
      { label: "Follow-ups", value: String(followUps), note: "Recorded by you" },
      { label: "Completed leads", value: String(completed), note: "Your assigned work" },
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
    const [referrals, leads, approved, pending, payouts, recent] = await Promise.all([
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
    ]);
    title = "Partner dashboard";
    metrics = [
      { label: "Referrals", value: String(referrals), note: "Submitted by you" },
      { label: "My leads", value: String(leads), note: "Only your records" },
      { label: "Approved commissions", value: currency(approved._sum.amount), note: "Demo-only balance" },
      { label: "Pending commissions", value: currency(pending._sum.amount), note: "Awaiting review" },
      { label: "Payout requests", value: String(payouts), note: "DEMO · no money moves" },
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
      { label: "Request demo payout", href: "/partner/payouts" },
    ];
  }

  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">{role.toLowerCase()} workspace</span>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        <span className="demo-badge">Demo platform · no real financial services</span>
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
          {role === "PARTNER" ? <p className="helper-text">DEMO ONLY: commission and payout records are illustrative platform transactions. No funds are transferred.</p> : null}
        </aside>
      </div>
    </>
  );
}
