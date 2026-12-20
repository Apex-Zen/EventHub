export interface DeviceStatusBarProps {
  clock: string;
  label?: string;
}

/**
 * Compact top status bar showing current local time and signal/battery glyphs.
 */
export function DeviceStatusBar({ clock, label = "Device status" }: DeviceStatusBarProps) {
  return (
    <div className="status-bar" aria-label={label}>
      <span>{clock || "—"}</span>
      <span className="status-icons" aria-hidden="true">
        <i />
        <i />
      </span>
    </div>
  );
}
