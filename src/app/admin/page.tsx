import {
  DemoDashboard,
  DemoSection,
} from "@/components/panels/demo-dashboard";
import { adminDemo, adminSections } from "@/features/demo/demo-data";

export default function AdminDashboard() {
  return (
    <>
      <section
        aria-label="Admin overview"
        className="workspace-section"
        id="overview"
      >
        <DemoDashboard
          asideTitle="Product categories"
          asideDescription="Sample categories only; availability requires review."
          asideContent={
            <div className="simple-list">
              {[
                "Credit cards",
                "Personal loans",
                "Insurance",
                "Demat accounts",
                "Bank accounts",
                "Other approved products",
              ].map((product) => (
                <div className="list-row" key={product}>
                  <div className="list-main">
                    <strong>{product}</strong>
                    <span>Demo catalog entry</span>
                  </div>
                  <span className="status-pill">Not connected</span>
                </div>
              ))}
            </div>
          }
          description="An overview of platform activity using sample records."
          metrics={adminDemo.metrics}
          rows={adminDemo.rows}
          sectionDescription="Fictional items for the interface preview."
          sectionTitle="Recent activity"
          title="Admin dashboard"
        />
      </section>
      <DemoSection
        description={adminSections.employees.description}
        id="employees"
        rows={adminSections.employees.rows}
        title="Employees"
      />
      <DemoSection
        description={adminSections.partners.description}
        id="partners"
        rows={adminSections.partners.rows}
        title="Partners"
      />
      <DemoSection
        description={adminSections.products.description}
        id="products"
        rows={adminSections.products.rows}
        title="Products"
      />
      <DemoSection
        description={adminSections.campaigns.description}
        id="campaigns"
        rows={adminSections.campaigns.rows}
        title="Campaigns"
      />
      <DemoSection
        description={adminSections.reports.description}
        id="reports"
        rows={adminSections.reports.rows}
        title="Reports"
      />
    </>
  );
}
