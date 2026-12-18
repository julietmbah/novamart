type AdminSkeletonProps = { variant?: "dashboard" | "module" };

const metricCards = Array.from({ length: 4 }, (_, index) => index);
const moduleCards = Array.from({ length: 6 }, (_, index) => index);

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
            <div className="nmc-skeleton nmad-skeleton-banner" />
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
            <div className="nmad-panels">
              <div className="nmad-panel">
                <div className="nmc-skeleton nmad-skeleton-section-title" />
                <div className="nmad-module-grid">
                  {moduleCards.map(index => <div key={index} className="nmc-skeleton nmad-skeleton-module" />)}
                </div>
              </div>
              <div className="nmad-panel nmad-skeleton-access">
                <div className="nmc-skeleton nmad-skeleton-section-title" />
                {Array.from({ length: 3 }, (_, index) => (
                  <div key={index} className="nmad-skeleton-detail">
                    <div className="nmc-skeleton nmad-skeleton-small" />
                    <div className="nmc-skeleton nmad-skeleton-line" />
                  </div>
                ))}
              </div>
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
