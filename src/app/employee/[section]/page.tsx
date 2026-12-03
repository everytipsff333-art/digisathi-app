import { notFound } from "next/navigation";
import { WorkspacePage } from "@/components/panels/workspace-page";

const employeeSections = [
  "partners",
  "leads",
  "followups",
  "performance",
  "profile",
];

export default async function EmployeeSectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<{
    q?: string;
    status?: string;
    sort?: string;
    page?: string;
    notice?: string;
    error?: string;
  }>;
}) {
  const { section } = await params;
  if (!employeeSections.includes(section)) notFound();
  return <WorkspacePage role="EMPLOYEE" section={section} searchParams={searchParams} />;
}
