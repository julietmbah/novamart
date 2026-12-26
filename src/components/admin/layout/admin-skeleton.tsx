type AdminSkeletonProps = { variant?: "dashboard" | "module" };

const metricCards = Array.from({ length: 4 }, (_, index) => index);
const chartRows = Array.from({ length: 5 }, (_, index) => index);

/** Page-only loading placeholders: no sidebar, header, identity or actionable links. */
export default function AdminSkeleton({ variant = "dashboard" }: AdminSkeletonProps) {
  return (
    <>
      <p role="status" className="nm-sr-only">Loading administrator content</p>
      <div className="nmad-skeleton" aria-hidden="true">
        <div className="nmad-skeleton-heading">
          <div className="nmc-skeleton nmad-skeleton-title" />
          <div className="nmc-skeleton nmad-skeleton-subtitle" />
        </div>
        {variant === "dashboard" ? (
          <>
            <div className="nmc-skeleton nmad-skeleton-analytics-notice" />
            <div className="nmad-section">
              <div className="nmc-skeleton nmad-skeleton-section-title" />
              <div className="nmad-metrics">
                {metricCards.map(index => (
                  <div className="nmad-metric nmad-skeleton-metric" key={index}>
                    <div className="nmad-metric-head">
                      <div className="nmc-skeleton nmad-skeleton-line" />
                      <div className="nmc-skeleton nmad-skeleton-icon" />
                    </div>
                    <div className="nmc-skeleton nmad-skeleton-value" />
                    <div className="nmc-skeleton nmad-skeleton-small" />
                  </div>
                ))}
              </div>
            </div>
            <div className="nmad-analytics-grid nmad-skeleton-analytics-grid">
              {[0, 1].map(index => (
                <div className="nmad-panel" key={index}>
                  <div className="nmc-skeleton nmad-skeleton-section-title" />
                  <div className="nmad-skeleton-chart">
                    {chartRows.map(row => <div className="nmc-skeleton nmad-skeleton-chart-line" key={row} />)}
                  </div>
                </div>
              ))}
            </div>
            <div className="nmad-panel nmad-skeleton-inventory">
              <div className="nmc-skeleton nmad-skeleton-section-title" />
              {chartRows.slice(0, 3).map(row => <div className="nmc-skeleton nmad-skeleton-module" key={row} />)}
            </div>
          </>
        ) : (
          <div className="nmad-panel nmad-module-placeholder nmad-skeleton-module-panel">
            <div className="nmc-skeleton nmad-placeholder-icon" />
            <div className="nmc-skeleton nmad-skeleton-title" />
            <div className="nmc-skeleton nmad-skeleton-subtitle" />
            <div className="nmc-skeleton nmad-skeleton-button" />
          </div>
        )}
      </div>
    </>
  );
}
