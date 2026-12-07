import Link from "next/link";
import type { ReactNode } from "react";
import type { Role } from "@/lib/auth/roles";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { PanelNavigation } from "@/components/panels/panel-navigation";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

type PanelShellProps = {
  children: ReactNode;
  role: Role;
  userName: string | null;
};

export async function PanelShell({ children, role, userName }: PanelShellProps) {
  const title = role.charAt(0) + role.slice(1).toLowerCase();
  const supportSetting = await prisma.platformSetting.findUnique({
    where: { key: "support_email" },
    select: { value: true },
  });
  const supportEmail = z.string().email().safeParse(supportSetting?.value);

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
        <div
          className={
            role === "EMPLOYEE"
              ? "workspace-main employee-workspace-main"
              : "workspace-main"
          }
        >
          <main className="panel-content">{children}</main>
          <footer className="site-footer">
            DigiSathi demo workspace · No live provider, commission, or payment
            connections
            {supportEmail.success ? (
              <> · <a href={`mailto:${supportEmail.data}`}>Contact support</a></>
            ) : null}
          </footer>
        </div>
      </div>
    </div>
  );
}
