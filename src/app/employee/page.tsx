import {
  DemoDashboard,
  DemoSection,
} from "@/components/panels/demo-dashboard";
import { employeeDemo, employeeSections } from "@/features/demo/demo-data";

export default function EmployeeDashboard() {
  return (
    <>
      <section
        aria-label="Employee overview"
        className="workspace-section"
        id="overview"
      >
        <DemoDashboard
          asideTitle="Next steps"
          asideDescription="Demo guidance; real workflows are not active."
          asideContent={
            <div className="notice-card">
              <strong>Help a partner get started</strong>
              <p>
                Sample employee workspace. Registration assistance, document
                collection, and provider checks are not enabled in this phase.
              </p>
            </div>
          }
          description="A sample view of partner support and lead follow-up."
          metrics={employeeDemo.metrics}
          rows={employeeDemo.rows}
          sectionDescription="Fictional records for layout and role testing."
          sectionTitle="Partner and lead activity"
          title="Employee dashboard"
        />
      </section>
      <DemoSection
        description={employeeSections.partners.description}
        id="partners"
        rows={employeeSections.partners.rows}
        title="Partners"
      />
      <DemoSection
        description={employeeSections.leads.description}
        id="leads"
        rows={employeeSections.leads.rows}
        title="Leads"
      />
      <DemoSection
        description={employeeSections.performance.description}
        id="performance"
        rows={employeeSections.performance.rows}
        title="Performance"
      />
    </>
  );
}
