const CORNER_POSITIONS = [
  "top-left",
  "top-right",
  "bottom-left",
  "bottom-right",
] as const;

/**
 * Corner-bracket QR viewfinder reticle with a centered scan line.
 */
export function ScanFrame() {
  return (
    <div className="scan-frame" aria-hidden="true">
      {CORNER_POSITIONS.map((position) => (
        <span key={position} className={`corner ${position}`} />
      ))}
      <span className="scan-line" />
    </div>
  );
}
