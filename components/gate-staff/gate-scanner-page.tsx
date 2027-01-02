"use client";

import { useGateScanner } from "@/hooks/use-gate-scanner";
import { DEFAULT_EVENT_ID } from "@/lib/scanner";
import { ScannerCamera } from "@/components/gate-staff/scanner-camera";
import { ScannerFooter } from "@/components/gate-staff/scanner-footer";
import { ScannerHeader } from "@/components/gate-staff/scanner-header";
import { AppShell } from "@/components/shared/ui";

export interface GateScannerPageProps {
  defaultEventId?: string;
}

/**
 * Complete gate ticket scanner workspace composed from reusable UI and domain components.
 */
export function GateScannerPage({ defaultEventId = DEFAULT_EVENT_ID }: GateScannerPageProps) {
  const scanner = useGateScanner(defaultEventId);

  return (
    <AppShell>
      <ScannerHeader
        clock={scanner.clock}
        eventId={scanner.eventId}
        event={scanner.event}
        stats={scanner.stats}
        eventError={scanner.eventError}
      />
      <ScannerCamera
        videoRef={scanner.videoRef}
        cameraState={scanner.cameraState}
        cameraMessage={scanner.cameraMessage}
        result={scanner.result}
        onRetry={() => void scanner.startCamera()}
      />
      <ScannerFooter
        result={scanner.result}
        manualEntry={scanner.manualEntry}
        ticketCode={scanner.ticketCode}
        busy={scanner.busy}
        isLive={scanner.isLive}
        lastScan={scanner.lastScan}
        onTicketCodeChange={scanner.setTicketCode}
        onManualEntry={scanner.openManualEntry}
        onCancelManualEntry={scanner.cancelManualEntry}
        onManualSubmit={scanner.handleManualSubmit}
        onScanNext={scanner.scanNext}
      />
    </AppShell>
  );
}
