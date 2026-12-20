import type { LastScanSummary } from "@/components/gate-staff/scanner-types";
import { ClockHistoryIcon } from "@/components/shared/ui";

export interface ScanStatusBarProps {
  busy: boolean;
  isLive: boolean;
  lastScan: LastScanSummary | null;
}

/**
 * Live status line indicating active verification, last scan result, or SSE connection state.
 */
export function ScanStatusBar({ busy, isLive, lastScan }: ScanStatusBarProps) {
  const statusText = busy
    ? "Checking ticket…"
    : lastScan
      ? `Last scan ${lastScan.time}  ·  ${
          lastScan.outcome === "allowed" ? "Allowed in" : "Rejected"
        }`
      : isLive
        ? "Live updates  ·  EventHub"
        : "Ready to scan";

  return (
    <p className="scan-status" aria-live="polite">
      <ClockHistoryIcon />
      <span>{statusText}</span>
    </p>
  );
}
