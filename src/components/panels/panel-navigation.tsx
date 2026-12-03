"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Role } from "@/lib/auth/roles";

const navigation: Record<Role, { label: string; href: string }[]> = {
  ADMIN: [
    { label: "Overview", href: "/admin" },
    { label: "Employees", href: "/admin/employees" },
    { label: "Partners", href: "/admin/partners" },
    { label: "Products", href: "/admin/products" },
    { label: "Campaigns", href: "/admin/campaigns" },
    { label: "Leads", href: "/admin/leads" },
    { label: "Commissions", href: "/admin/commissions" },
    { label: "Payouts", href: "/admin/payouts" },
    { label: "Reports", href: "/admin/reports" },
    { label: "Settings", href: "/admin/settings" },
  ],
  EMPLOYEE: [
    { label: "Overview", href: "/employee" },
    { label: "Assigned partners", href: "/employee/partners" },
    { label: "Lead management", href: "/employee/leads" },
    { label: "Follow-ups", href: "/employee/followups" },
    { label: "Performance", href: "/employee/performance" },
    { label: "My profile", href: "/employee/profile" },
  ],
  PARTNER: [
    { label: "Overview", href: "/partner" },
    { label: "My profile", href: "/partner/profile" },
    { label: "Products", href: "/partner/products" },
    { label: "Campaigns", href: "/partner/campaigns" },
    { label: "Referrals", href: "/partner/referrals" },
    { label: "My leads", href: "/partner/leads" },
    { label: "Commissions", href: "/partner/commissions" },
    { label: "Payout history", href: "/partner/payouts" },
  ],
};

export function PanelNavigation({ role }: { role: Role }) {
  const pathname = usePathname();
  const title = role.charAt(0) + role.slice(1).toLowerCase();

  return (
    <aside className="workspace-sidebar">
      <div className="sidebar-heading">
        <span className="eyebrow">{title} workspace</span>
        <strong>Workspace</strong>
      </div>
      <nav aria-label={`${title} navigation`} className="panel-nav">
        {navigation[role].map((item) => (
          <Link
            aria-current={pathname === item.href ? "page" : undefined}
            className="nav-link"
            href={item.href}
            key={item.href}
          >
            {item.label}
          </Link>
        ))}
      </nav>
      <div className="sidebar-demo-note">Demo environment · no money moves</div>
    </aside>
  );
}
