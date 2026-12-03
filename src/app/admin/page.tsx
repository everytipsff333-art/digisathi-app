import { DemoDashboard } from "@/components/panels/demo-dashboard";
import { adminDemo } from "@/features/demo/demo-data";

export default function AdminDashboard() {
  return (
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
  );
}
