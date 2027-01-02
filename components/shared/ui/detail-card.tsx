import type { ReactNode } from "react";
import type { DetailItem } from "@/components/gate-staff/scanner-types";

export function DetailRow({ label, value }: DetailItem) {
  return (
    <div className="detail-row">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

export interface DetailListProps {
  items: DetailItem[];
  className?: string;
}

/**
 * Key-value card used to display structured ticket and check-in metadata.
 */
export function DetailList({ items, className = "" }: DetailListProps) {
  const classes = ["result-details", className].filter(Boolean).join(" ");
  return (
    <div className={classes}>
      {items.map((item) => (
        <DetailRow key={item.label} label={item.label} value={item.value} />
      ))}
    </div>
  );
}

export interface MessageCardProps {
  children: ReactNode;
  className?: string;
}

/**
 * High-contrast card for short explanatory notices inside result views.
 */
export function MessageCard({ children, className = "" }: MessageCardProps) {
  const classes = ["result-message", className].filter(Boolean).join(" ");
  return <div className={classes}>{children}</div>;
}
