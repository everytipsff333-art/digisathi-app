"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Role } from "@/lib/auth/roles";
import {
  mobilePanelNavigation,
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
              aria-current={
                pathname === item.href || pathname.startsWith(`${item.href}/`)
                  ? "page"
                  : undefined
              }
              className="nav-link"
              href={item.href}
              key={item.href}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      </aside>
      <nav aria-label={`${title} mobile navigation`} className="mobile-panel-nav">
        {mobilePanelNavigation[role].map((item) => (
          <Link
            aria-current={
              pathname === item.href || pathname.startsWith(`${item.href}/`)
                ? "page"
                : undefined
            }
            href={item.href}
            key={item.href}
          >
            <span aria-hidden="true">{item.symbol}</span>
            <span>{item.label}</span>
          </Link>
        ))}
        <details className="mobile-nav-more">
          <summary>
            <span aria-hidden="true">···</span>
            <span>More</span>
          </summary>
          <div className="mobile-nav-more-menu">
            {panelNavigation[role]
              .filter(
                (item) =>
                  !mobilePanelNavigation[role].some(
                    (mobileItem) => mobileItem.href === item.href,
                  ),
              )
              .map((item) => (
                <Link
                  aria-current={
                    pathname === item.href || pathname.startsWith(`${item.href}/`)
                      ? "page"
                      : undefined
                  }
                  href={item.href}
                  key={item.href}
                >
                  <span>{item.label}</span>
                </Link>
              ))}
          </div>
        </details>
      </nav>
    </>
  );
}
