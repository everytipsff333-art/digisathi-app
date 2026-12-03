import Link from "next/link";
import type { ReactNode } from "react";
import type { Role } from "@/lib/auth/roles";
import { SignOutButton } from "@/components/auth/sign-out-button";

const panelDetails: Record<
  Role,
  { title: string; nav: { label: string; href: string }[] }
> = {
  ADMIN: {
    title: "Admin",
    nav: [
      { label: "Overview", href: "/admin#overview" },
      { label: "Employees", href: "/admin#employees" },
      { label: "Partners", href: "/admin#partners" },
      { label: "Products", href: "/admin#products" },
      { label: "Campaigns", href: "/admin#campaigns" },
      { label: "Reports", href: "/admin#reports" },
    ],
  },
  EMPLOYEE: {
    title: "Employee",
    nav: [
      { label: "Overview", href: "/employee#overview" },
      { label: "Partners", href: "/employee#partners" },
      { label: "Leads", href: "/employee#leads" },
      { label: "Performance", href: "/employee#performance" },
    ],
  },
  PARTNER: {
    title: "Partner",
    nav: [
      { label: "Overview", href: "/partner#overview" },
      { label: "My referrals", href: "/partner#referrals" },
      { label: "Campaigns", href: "/partner#campaigns" },
      { label: "Commissions", href: "/partner#commissions" },
      { label: "Payouts", href: "/partner#payouts" },
    ],
  },
};

type PanelShellProps = {
  children: ReactNode;
  currentPath: string;
  role: Role;
  userName: string | null;
};

export function PanelShell({
  children,
  currentPath,
  role,
  userName,
}: PanelShellProps) {
  const panel = panelDetails[role];

  return (
    <div className="panel-page">
      <header className="topbar">
        <Link aria-label="DigiSathi home" className="brand-lockup" href="/">
          <span className="brand-mark" aria-hidden="true">
            DS
          </span>
          <span>
            <span className="brand-name">DigiSathi</span>
            <span className="brand-caption">{panel.title} workspace</span>
          </span>
        </Link>
        <div className="user-tools">
          <div className="user-copy">
            <strong>{userName ?? "Demo user"}</strong>
            <span>Demo account</span>
          </div>
          <SignOutButton />
        </div>
      </header>
      <nav aria-label={`${panel.title} navigation`} className="panel-nav">
        {panel.nav.map((item) => (
          <Link
            aria-current={
              item.href === currentPath ||
              item.href === `${currentPath}#overview`
                ? "page"
                : undefined
            }
            className="nav-link"
            href={item.href}
            key={item.label}
          >
            {item.label}
          </Link>
        ))}
      </nav>
      <main className="panel-content">{children}</main>
      <footer className="site-footer">
        DigiSathi demo workspace · No live provider, commission, or payment
        connections
      </footer>
    </div>
  );
}
