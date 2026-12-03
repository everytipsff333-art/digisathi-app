import { notFound } from "next/navigation";
import { WorkspacePage } from "@/components/panels/workspace-page";

const adminSections = [
  "employees",
  "partners",
  "products",
  "campaigns",
  "leads",
  "commissions",
  "payouts",
  "reports",
  "settings",
];

export default async function AdminSectionPage({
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
  if (!adminSections.includes(section)) notFound();
  return <WorkspacePage role="ADMIN" section={section} searchParams={searchParams} />;
}
