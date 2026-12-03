import type { ReactNode } from "react";

export type DemoMetric = {
  label: string;
  value: string;
  note: string;
};

export type DemoRow = {
  title: string;
  detail: string;
  status: string;
};

type DemoSectionProps = {
  id: string;
  title: string;
  description: string;
  rows: DemoRow[];
};

type DemoDashboardProps = {
  title: string;
  description: string;
  metrics: DemoMetric[];
  sectionTitle: string;
  sectionDescription: string;
  rows: DemoRow[];
  asideTitle: string;
  asideDescription: string;
  asideContent: ReactNode;
};

function DemoRows({ rows }: { rows: DemoRow[] }) {
  return rows.length ? (
    <div className="simple-list">
      {rows.map((row) => (
        <div className="list-row" key={row.title}>
          <div className="list-main">
            <strong>{row.title}</strong>
            <span>{row.detail}</span>
          </div>
          <span className="status-pill" data-status={row.status}>
            {row.status}
          </span>
        </div>
      ))}
    </div>
  ) : (
    <div className="empty-state">There are no demo records to show.</div>
  );
}

export function DemoSection({
  id,
  title,
  description,
  rows,
}: DemoSectionProps) {
  return (
    <section
      aria-labelledby={`${id}-title`}
      className="workspace-section"
      id={id}
    >
      <div className="page-heading section-heading">
        <div>
          <span className="eyebrow">Demo records</span>
          <h2 id={`${id}-title`}>{title}</h2>
          <p>{description}</p>
        </div>
        <span className="demo-badge">Illustrative only</span>
      </div>
      <div className="content-card">
        <DemoRows rows={rows} />
      </div>
    </section>
  );
}

export function DemoDashboard({
  title,
  description,
  metrics,
  sectionTitle,
  sectionDescription,
  rows,
  asideTitle,
  asideDescription,
  asideContent,
}: DemoDashboardProps) {
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">Workspace overview</span>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        <span className="demo-badge">Demo data · illustrative only</span>
      </div>

      <section aria-label="Illustrative demo metrics" className="metric-grid">
        {metrics.map((metric) => (
          <article className="metric-card" key={metric.label}>
            <span className="metric-label">{metric.label}</span>
            <strong className="metric-value">{metric.value}</strong>
            <span className="metric-footnote">{metric.note}</span>
          </article>
        ))}
      </section>

      <div className="content-grid">
        <section aria-labelledby="activity-title" className="content-card">
          <div className="card-heading">
            <div>
              <h2 id="activity-title">{sectionTitle}</h2>
              <p>{sectionDescription}</p>
            </div>
            <span className="demo-badge">Sample</span>
          </div>
          <DemoRows rows={rows} />
        </section>

        <aside className="content-card">
          <div className="card-heading">
            <div>
              <h2>{asideTitle}</h2>
              <p>{asideDescription}</p>
            </div>
          </div>
          {asideContent}
        </aside>
      </div>
    </>
  );
}
