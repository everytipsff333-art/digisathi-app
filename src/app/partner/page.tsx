import {
  DemoDashboard,
  DemoSection,
} from "@/components/panels/demo-dashboard";
import { partnerDemo, partnerSections } from "@/features/demo/demo-data";

export default function PartnerDashboard() {
  return (
    <>
      <section
        aria-label="Partner overview"
        className="workspace-section"
        id="overview"
      >
        <DemoDashboard
          asideTitle="Demo account status"
          asideDescription="No real applications or payouts are available."
          asideContent={
            <div className="notice-card">
              <strong>Sample commissions only</strong>
              <p>
                Commission rates have not been set. Payout requests are shown as
                interface placeholders and do not move money.
              </p>
            </div>
          }
          description="A sample view of referral progress and campaign activity."
          metrics={partnerDemo.metrics}
          rows={partnerDemo.rows}
          sectionDescription="Fictional customer names and statuses."
          sectionTitle="Recent referrals"
          title="Partner dashboard"
        />
      </section>
      <DemoSection
        description={partnerSections.referrals.description}
        id="referrals"
        rows={partnerSections.referrals.rows}
        title="My referrals"
      />
      <DemoSection
        description={partnerSections.campaigns.description}
        id="campaigns"
        rows={partnerSections.campaigns.rows}
        title="Campaigns"
      />
      <DemoSection
        description={partnerSections.commissions.description}
        id="commissions"
        rows={partnerSections.commissions.rows}
        title="Commissions"
      />
      <DemoSection
        description={partnerSections.payouts.description}
        id="payouts"
        rows={partnerSections.payouts.rows}
        title="Payouts"
      />
    </>
  );
}
