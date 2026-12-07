import type { Role } from "@/lib/auth/roles";

export const panelSections: Record<Role, readonly string[]> = {
  ADMIN: [
    "employees",
    "partners",
    "profile",
    "products",
    "campaigns",
    "announcements",
    "notifications",
    "leads",
    "commissions",
    "payouts",
    "audit",
    "reports",
    "settings",
  ],
  EMPLOYEE: [
    "partners",
    "leads",
    "followups",
    "performance",
    "reports",
    "profile",
    "notifications",
  ],
  PARTNER: [
    "profile",
    "team",
    "notifications",
    "products",
    "campaigns",
    "referrals",
    "leads",
    "commissions",
    "payouts",
    "reports",
  ],
};

export const panelNavigation: Record<
  Role,
  readonly { label: string; href: string }[]
> = {
  ADMIN: [
    { label: "Overview", href: "/admin" },
    { label: "Employees", href: "/admin/employees" },
    { label: "Partners", href: "/admin/partners" },
    { label: "My profile", href: "/admin/profile" },
    { label: "Products", href: "/admin/products" },
    { label: "Campaigns", href: "/admin/campaigns" },
    { label: "Announcements", href: "/admin/announcements" },
    { label: "Notifications", href: "/admin/notifications" },
    { label: "Leads", href: "/admin/leads" },
    { label: "Commissions", href: "/admin/commissions" },
    { label: "Payouts", href: "/admin/payouts" },
    { label: "Audit log", href: "/admin/audit" },
    { label: "Reports", href: "/admin/reports" },
    { label: "Settings", href: "/admin/settings" },
  ],
  EMPLOYEE: [
    { label: "Overview", href: "/employee" },
    { label: "Assigned partners", href: "/employee/partners" },
    { label: "Lead management", href: "/employee/leads" },
    { label: "Follow-ups", href: "/employee/followups" },
    { label: "Performance", href: "/employee/performance" },
    { label: "Reports", href: "/employee/reports" },
    { label: "My profile", href: "/employee/profile" },
    { label: "Notifications", href: "/employee/notifications" },
  ],
  PARTNER: [
    { label: "Overview", href: "/partner" },
    { label: "My profile", href: "/partner/profile" },
    { label: "My Team", href: "/partner/team" },
    { label: "Notifications", href: "/partner/notifications" },
    { label: "Products", href: "/partner/products" },
    { label: "Campaigns", href: "/partner/campaigns" },
    { label: "Referrals", href: "/partner/referrals" },
    { label: "My leads", href: "/partner/leads" },
    { label: "Commissions", href: "/partner/commissions" },
    { label: "Payout history", href: "/partner/payouts" },
    { label: "Reports", href: "/partner/reports" },
  ],
};

export const partnerBottomNavigation = [
  { label: "Home", href: "/partner", symbol: "⌂" },
  { label: "Leads", href: "/partner/leads", symbol: "▤" },
  { label: "Referral", href: "/partner/referrals", symbol: "↗" },
  { label: "My Team", href: "/partner/team", symbol: "♧" },
] as const;

export const employeeBottomNavigation = [
  { label: "Home", href: "/employee", symbol: "⌂" },
  { label: "Partners", href: "/employee/partners", symbol: "♧" },
  { label: "Leads", href: "/employee/leads", symbol: "▤" },
  { label: "Follow-ups", href: "/employee/followups", symbol: "◷" },
  { label: "Profile", href: "/employee/profile", symbol: "◉" },
] as const;
