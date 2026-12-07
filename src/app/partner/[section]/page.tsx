import { notFound } from "next/navigation";
import { WorkspacePage } from "@/components/panels/workspace-page";
import { panelSections } from "@/lib/panel-routes";

export default async function PartnerSectionPage({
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
  if (!panelSections.PARTNER.includes(section)) notFound();
  return <WorkspacePage role="PARTNER" section={section} searchParams={searchParams} />;
}
