import type { RefObject } from "react";
import { getResultTone } from "@/lib/scanner";
import { CameraErrorBanner } from "@/components/gate-staff/camera-error-banner";
import { ScanFrame } from "@/components/gate-staff/scan-frame";
import type { CameraState, ScanResult } from "@/components/gate-staff/scanner-types";
import { TicketResult } from "@/components/gate-staff/ticket-result";

interface ScannerCameraProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  cameraState: CameraState;
  cameraMessage: string;
  result: ScanResult | null;
  onRetry: () => void;
}

const CAMERA_INSTRUCTIONS: Record<CameraState, string> = {
  live: "Point the camera at the ticket QR code",
  starting: "Starting camera…",
  error: "Camera is unavailable",
};

export function ScannerCamera({
  videoRef,
  cameraState,
  cameraMessage,
  result,
  onRetry,
}: ScannerCameraProps) {
  const resultTone = result ? getResultTone(result) : "";

  return (
    <section
      className={`camera-view ${result ? `camera-result ${resultTone}` : ""}`}
      aria-label="Ticket QR scanner"
    >
      {result ? (
        <TicketResult result={result} />
      ) : (
        <>
          <video
            ref={videoRef}
            className={`scanner-video ${cameraState === "error" ? "is-hidden" : ""}`}
            muted
            playsInline
            aria-label="Live camera preview"
          />
          <div className="camera-shade" />
          <ScanFrame />
          <p className="camera-instruction">{CAMERA_INSTRUCTIONS[cameraState]}</p>
          {cameraState === "error" && (
            <CameraErrorBanner message={cameraMessage} onRetry={onRetry} />
          )}
        </>
      )}
    </section>
  );
}
