import type { FormEvent } from "react";
import { ManualCodeForm } from "./manual-code-form";
import { ScanStatusBar } from "./scan-status-bar";
import type { LastScanSummary, ScanResult } from "./scanner-types";
import { ActionButton } from "./ui";

interface ScannerFooterProps {
  result: ScanResult | null;
  manualEntry: boolean;
  ticketCode: string;
  busy: boolean;
  isLive: boolean;
  lastScan: LastScanSummary | null;
  onTicketCodeChange: (value: string) => void;
  onManualEntry: () => void;
  onCancelManualEntry: () => void;
  onManualSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onScanNext: () => void;
}

export function ScannerFooter({
  result,
  manualEntry,
  ticketCode,
  busy,
  isLive,
  lastScan,
  onTicketCodeChange,
  onManualEntry,
  onCancelManualEntry,
  onManualSubmit,
  onScanNext,
}: ScannerFooterProps) {
  return (
    <footer className={`scanner-footer ${result ? "result-footer" : ""}`}>
      {result ? (
        <ActionButton variant="primary" onClick={onScanNext}>
          Scan next
        </ActionButton>
      ) : manualEntry ? (
        <ManualCodeForm
          value={ticketCode}
          busy={busy}
          onChange={onTicketCodeChange}
          onSubmit={onManualSubmit}
          onCancel={onCancelManualEntry}
        />
      ) : (
        <>
          <ActionButton variant="outline" disabled={busy} onClick={onManualEntry}>
            Enter code by hand
          </ActionButton>
          <ScanStatusBar busy={busy} isLive={isLive} lastScan={lastScan} />
        </>
      )}
    </footer>
  );
}
