export default function Loading() {
  return (
    <main aria-busy="true" className="workspace-loading">
      <span className="sr-only" role="status">Loading your DigiSathi workspace...</span>
      <div aria-hidden="true" className="skeleton-heading">
        <span className="skeleton-block skeleton-kicker" />
        <span className="skeleton-block skeleton-title" />
        <span className="skeleton-block skeleton-copy" />
      </div>
      <div aria-hidden="true" className="skeleton-metrics">
        {Array.from({ length: 4 }, (_, index) => (
          <div className="skeleton-card" key={index}>
            <span className="skeleton-block skeleton-label" />
            <span className="skeleton-block skeleton-value" />
          </div>
        ))}
      </div>
      <div aria-hidden="true" className="skeleton-content">
        <span className="skeleton-block skeleton-title" />
        <span className="skeleton-block skeleton-copy" />
        <span className="skeleton-block skeleton-copy" />
        <span className="skeleton-block skeleton-copy short" />
      </div>
    </main>
  );
}
