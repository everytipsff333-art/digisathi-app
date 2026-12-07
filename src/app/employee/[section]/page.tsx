import { notFound } from "next/navigation";
import { WorkspacePage } from "@/components/panels/workspace-page";
import { panelSections } from "@/lib/panel-routes";

export default async function EmployeeSectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<{
    q?: string;
    category?: string;
    status?: string;
    sort?: string;
    page?: string;
    from?: string;
    to?: string;
    notice?: string;
    error?: string;
  }>;
}) {
  const { section } = await params;
  if (!panelSections.EMPLOYEE.includes(section)) notFound();
  return <WorkspacePage role="EMPLOYEE" section={section} searchParams={searchParams} />;
}
