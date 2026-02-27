import "./Skeleton.css";

export function Skeleton({ width, height, borderRadius, className = "" }) {
  return (
    <div
      className={`skeleton ${className}`}
      style={{ width, height, borderRadius }}
    />
  );
}

export function SkeletonText({ lines = 3, className = "" }) {
  return (
    <div className={`skeleton-text ${className}`}>
      {Array.from({ length: lines }).map((_, i) => (
        <div
          key={i}
          className="skeleton"
          style={{
            height: "12px",
            width: i === lines - 1 ? "60%" : "100%",
            marginBottom: "8px",
          }}
        />
      ))}
    </div>
  );
}

export function SkeletonCard({ className = "" }) {
  return (
    <div className={`skeleton-card ${className}`}>
      <Skeleton height="14px" width="60%" />
      <Skeleton height="10px" width="80%" />
      <Skeleton height="10px" width="40%" />
    </div>
  );
}

export function SkeletonBoard() {
  const columns = [3, 2, 3];
  return (
    <div className="skeleton-board">
      {columns.map((cardCount, i) => (
        <div key={i} className="skeleton-thread">
          <Skeleton height="20px" width="120px" borderRadius="var(--radius-sm)" />
          <div className="skeleton-cards-row">
            {Array.from({ length: cardCount }).map((_, j) => (
              <SkeletonCard key={j} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function SkeletonStats({ count = 4 }) {
  return (
    <div className="skeleton-stats">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="skeleton-stat-card">
          <Skeleton height="28px" width="48px" />
          <Skeleton height="12px" width="64px" />
        </div>
      ))}
    </div>
  );
}

export function SkeletonMessages() {
  return (
    <div className="skeleton-messages">
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className={`skeleton-message ${i % 2 === 0 ? "skeleton-msg-ai" : ""}`}>
          <Skeleton height="12px" width={i % 2 === 0 ? "70%" : "50%"} />
          <Skeleton height="12px" width={i % 2 === 0 ? "55%" : "35%"} />
        </div>
      ))}
    </div>
  );
}
