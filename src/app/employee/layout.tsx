import type { ReactNode } from "react";
import { PanelShell } from "@/components/panels/panel-shell";
import { requireRole } from "@/lib/auth/permissions";

export default async function EmployeeLayout({
  children,
}: {
  children: ReactNode;
}) {
  const user = await requireRole(["EMPLOYEE"]);

  return (
    <PanelShell
      currentPath="/employee"
      role={user.role}
      userName={user.name}
    >
      {children}
    </PanelShell>
  );
}
