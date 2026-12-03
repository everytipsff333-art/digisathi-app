import { notFound } from "next/navigation";
import { WorkspacePage } from "@/components/panels/workspace-page";

const partnerSections = [
  "profile",
  "products",
  "campaigns",
  "referrals",
  "leads",
  "commissions",
  "payouts",
];

export default async function PartnerSectionPage({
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
  if (!partnerSections.includes(section)) notFound();
  return <WorkspacePage role="PARTNER" section={section} searchParams={searchParams} />;
}
