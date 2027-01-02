import type { ReactNode } from "react";

export interface AppShellProps {
  children: ReactNode;
  className?: string;
}

/**
 * Responsive mobile-first shell for EventHub gate interfaces.
 */
export function AppShell({ children, className = "" }: AppShellProps) {
  const classes = ["scanner-app", className].filter(Boolean).join(" ");
  return <main className={classes}>{children}</main>;
}
