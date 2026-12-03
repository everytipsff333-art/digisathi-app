import { DemoDashboard } from "@/components/panels/demo-dashboard";
import { partnerDemo } from "@/features/demo/demo-data";

export default function PartnerDashboard() {
  return (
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
  );
}
