"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Role } from "@/lib/auth/roles";
import {
  employeeBottomNavigation,
  panelNavigation,
} from "@/lib/panel-routes";

export function PanelNavigation({ role }: { role: Role }) {
  const pathname = usePathname();
  const title = role.charAt(0) + role.slice(1).toLowerCase();

  return (
    <>
      <aside className="workspace-sidebar">
        <div className="sidebar-heading">
          <span className="eyebrow">{title} workspace</span>
          <strong>Workspace</strong>
        </div>
        <nav aria-label={`${title} navigation`} className="panel-nav">
          {panelNavigation[role].map((item) => (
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
      {role === "EMPLOYEE" ? (
        <nav aria-label="Employee bottom navigation" className="employee-bottom-nav">
          {employeeBottomNavigation.map((item) => (
            <Link
              aria-current={pathname === item.href ? "page" : undefined}
              href={item.href}
              key={item.href}
            >
              <span aria-hidden="true">{item.symbol}</span>
              <span>{item.label}</span>
            </Link>
          ))}
        </nav>
      ) : null}
    </>
  );
}
