import type { ReactNode } from "react";
import { PanelShell } from "@/components/panels/panel-shell";
import { requireRole } from "@/lib/auth/permissions";

export default async function PartnerLayout({
  children,
}: {
  children: ReactNode;
}) {
  const user = await requireRole(["PARTNER"]);

  return (
    <PanelShell
      currentPath="/partner"
      role={user.role}
      userName={user.name}
    >
      {children}
    </PanelShell>
  );
}
