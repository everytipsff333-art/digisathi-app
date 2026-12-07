
import Link from "next/link";
import { requireRole } from "@/lib/auth/permissions";
import { prisma } from "@/lib/prisma";
import { getWalletSummary } from "@/lib/wallet";
import { partnerBottomNavigation } from "@/lib/panel-routes";

const categories = [
  { name: "Personal Loan", icon: "💳" },
  { name: "Bank Accounts", icon: "🏦" },
  { name: "Insurance", icon: "🛡️" },
  { name: "Credit Cards", icon: "💎" },
  { name: "Demat Accounts", icon: "📈" },
  { name: "Investment", icon: "📊" },
  { name: "Mutual Fund", icon: "🌱" },
];

const money = (value: unknown) =>
  `₹${Number(value ?? 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

export default async function PartnerDashboard() {
  const user = await requireRole(["PARTNER"]);

  const [
    profile,
    wallet,
    leads,
    totalLeads,
    approvedLeads,
    pendingLeads,
    products,
    unreadNotifications,
    referrals,
  ] =
    await Promise.all([
      prisma.partnerProfile.findUnique({
        where: { userId: user.id },
      }),
      getWalletSummary(prisma, user.id),
      prisma.lead.findMany({
        where: { partnerUserId: user.id },
        orderBy: { createdAt: "desc" },
        take: 5,
        include: { product: { select: { name: true } } },
      }),
      prisma.lead.count({ where: { partnerUserId: user.id } }),
      prisma.lead.count({
        where: { partnerUserId: user.id, status: { in: ["APPROVED", "PAID"] } },
      }),
      prisma.lead.count({ where: { partnerUserId: user.id, status: "PENDING" } }),
      prisma.product.findMany({
        where: { active: true },
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          category: true,
          description: true,
          commissionAmount: true,
        },
      }),
      prisma.notification.count({
        where: { userId: user.id, readAt: null },
      }),
      prisma.referral.count({ where: { partnerUserId: user.id } }),
    ]);

  const firstName = user.name?.trim().split(" ")[0] || "Partner";

  return (
    <div className="partner-home">
      <header className="partner-welcome">
        <div>
          <span className="partner-eyebrow">DIGISATHI PARTNER</span>
          <h1>Welcome, {firstName}!</h1>
          <p>Your business journey starts here. Track referrals, leads, and earnings in one place.</p>
        </div>
        <Link
          href="/partner/profile"
          className="partner-profile-button"
          aria-label="Open profile"
        >
          {user.name?.charAt(0)?.toUpperCase() || "P"}
        </Link>
      </header>
      <p className="partner-verification">
        Profile verification: <strong>{profile?.verificationStatus?.replaceAll("_", " ") ?? "NOT SUBMITTED"}</strong>
        {profile?.verificationReason ? ` · ${profile.verificationReason}` : ""}
      </p>

      <section className="partner-wallet">
        <div className="wallet-top">
          <div>
            <span className="wallet-label">AVAILABLE EARNINGS</span>
            <h2>{money(wallet.available)}</h2>
          </div>
          <span className="wallet-symbol">₹</span>
        </div>
        <div className="wallet-bottom">
          <div>
            <span>Pending commission</span>
            <strong>{money(wallet.pendingCommissions)}</strong>
          </div>
          <div>
            <span>Total credited</span>
            <strong>{money(wallet.credited)}</strong>
          </div>
          <div>
            <span>Total withdrawn</span>
            <strong>{money(wallet.debited)}</strong>
          </div>
          <Link href="/partner/payouts" className="wallet-withdraw">
            Withdraw balance →
          </Link>
        </div>
        <p className="wallet-note">
          Balance is based on wallet credits and debits, less open withdrawal
          reservations. Payments are recorded manually by an Admin.
        </p>
      </section>

      <section aria-label="Referral performance" className="metric-grid">
        {[
          { label: "Total referrals", value: referrals },
          { label: "Total leads", value: totalLeads },
          { label: "Approved leads", value: approvedLeads },
          { label: "Pending leads", value: pendingLeads },
        ].map((metric) => (
          <article className="metric-card" key={metric.label}>
            <span className="metric-label">{metric.label}</span>
            <strong className="metric-value">{metric.value}</strong>
          </article>
        ))}
      </section>

      <div className="partner-shortcuts">
        <Link href="/partner/profile" className="partner-shortcut">
          <span>👤</span>
          <strong>My Profile</strong>
          <small>Update your details</small>
        </Link>
        <Link href="/partner/leads" className="partner-shortcut">
          <span>📋</span>
          <strong>My Leads</strong>
          <small>Track your customers</small>
        </Link>
        <Link href="/partner/commissions" className="partner-shortcut">
          <span>💰</span>
          <strong>Commissions</strong>
          <small>View your earnings</small>
        </Link>
        <Link href="/partner/payouts" className="partner-shortcut">
          <span>🏧</span>
          <strong>Withdrawals</strong>
          <small>Payment history</small>
        </Link>
      </div>

      <section className="partner-section">
        <div className="partner-section-heading">
          <div>
            <span className="partner-eyebrow">GROW YOUR BUSINESS</span>
            <h2>EARN NOW</h2>
            <p>Choose a category to explore available products.</p>
          </div>
        </div>

        <div className="partner-category-grid">
          {categories.map((category) => {
            const count = products.filter(
              (product) =>
                product.category.toLowerCase() ===
                category.name.toLowerCase(),
            ).length;

            return (
              <Link
                href={`/partner/products?category=${encodeURIComponent(category.name)}`}
                className="partner-category"
                key={category.name}
              >
                <span className="category-icon">{category.icon}</span>
                <strong>{category.name}</strong>
                <small>{count} available</small>
                <span className="category-arrow">→</span>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="partner-section">
        <div className="partner-section-heading">
          <div>
            <span className="partner-eyebrow">CUSTOMER ACTIVITY</span>
            <h2>Recent Leads</h2>
            <p>Latest customer referrals shared by you.</p>
          </div>
          <Link href="/partner/leads" className="partner-view-all">
            View all →
          </Link>
        </div>

        {leads.length > 0 ? (
          <div className="partner-lead-list">
            {leads.map((lead) => (
              <article className="partner-lead-row" key={lead.id}>
                <div>
                  <strong>{lead.customerLabel}</strong>
                  <span>{lead.product.name}</span>
                  <small>Lead ID: {lead.id}</small>
                </div>
                <span
                  className="partner-status"
                  data-status={lead.status.toLowerCase()}
                >
                  {lead.status.replaceAll("_", " ")}
                </span>
              </article>
            ))}
          </div>
        ) : (
          <div className="partner-empty">
            <span>📨</span>
            <strong>No leads yet</strong>
            <p>Your customer referrals will appear here.</p>
          </div>
        )}
      </section>

      <section className="partner-bottom-nav">
        {partnerBottomNavigation.map((item) => (
          <Link href={item.href} key={item.href}>
            {item.symbol}<span>{item.label}</span>
          </Link>
        ))}
      </section>

      <Link className="partner-footer" href="/partner/notifications">
        DigiSathi · Partner Workspace
        {unreadNotifications > 0 ? ` · ${unreadNotifications} unread notifications` : " · Notifications"}
      </Link>
    </div>
  );
}
