import type { ReactNode } from "react";

export function StaffPageHeader({
  title,
  description,
  className = "",
  action,
}: {
  title: string;
  description?: string;
  className?: string;
  action?: ReactNode;
}) {
  return (
    <header className={className}>
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action}
    </header>
  );
}

export function StaffStatusBadge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "success" | "warning" | "error" | "info" | "neutral";
}) {
  return <span className={`staff-status-badge ${tone}`}>{children}</span>;
}

export function StaffButton({
  children,
  className = "",
  variant = "primary",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "outline" | "text";
}) {
  return (
    <button
      {...props}
      className={`staff-button ${variant}${className ? ` ${className}` : ""}`}
    >
      {children}
    </button>
  );
}

export function StaffCard({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <section className={`staff-card${className ? ` ${className}` : ""}`}>{children}</section>;
}
