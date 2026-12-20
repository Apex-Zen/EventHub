export interface StatItem {
  label: string;
  value?: number | string;
}

export function StatCard({ label, value }: StatItem) {
  return (
    <div className="stat-card">
      <span>{label}</span>
      <strong>{value ?? "—"}</strong>
    </div>
  );
}

export interface StatGridProps {
  items: StatItem[];
  ariaLabel?: string;
}

/**
 * Three-column summary metric grid for event or gate counters.
 */
export function StatGrid({ items, ariaLabel = "Live statistics" }: StatGridProps) {
  return (
    <div className="stats" aria-label={ariaLabel}>
      {items.map((item) => (
        <StatCard key={item.label} label={item.label} value={item.value} />
      ))}
    </div>
  );
}
