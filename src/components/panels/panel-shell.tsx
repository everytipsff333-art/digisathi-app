import Link from "next/link";
import type { ReactNode } from "react";
import type { Role } from "@/lib/auth/roles";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { PanelNavigation } from "@/components/panels/panel-navigation";

type PanelShellProps = {
  children: ReactNode;
  role: Role;
  userName: string | null;
};

export function PanelShell({ children, role, userName }: PanelShellProps) {
  const title = role.charAt(0) + role.slice(1).toLowerCase();

  return (
    <div className="panel-page">
      <header className="topbar">
        <Link aria-label="DigiSathi home" className="brand-lockup" href="/">
          <span className="brand-mark" aria-hidden="true">
            DS
          </span>
          <span>
            <span className="brand-name">DigiSathi</span>
            <span className="brand-caption">{title} workspace</span>
          </span>
        </Link>
        <div className="user-tools">
          <div className="user-copy">
            <strong>{userName ?? "Demo user"}</strong>
            <span>Signed in as {title}</span>
          </div>
          <SignOutButton />
        </div>
      </header>
      <div className="workspace-frame">
        <PanelNavigation role={role} />
        <div className="workspace-main">
          <main className="panel-content">{children}</main>
          <footer className="site-footer">
            DigiSathi demo workspace · No live provider, commission, or payment
            connections
          </footer>
        </div>
      </div>
    </div>
  );
}
