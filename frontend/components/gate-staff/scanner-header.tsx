import type { EventRecord, EventStats } from "@/components/gate-staff/scanner-types";
import { DeviceStatusBar, StatGrid } from "@/components/shared/ui";
import type { StatItem } from "@/components/shared/ui";

interface ScannerHeaderProps {
  clock: string;
  eventId: string;
  event: EventRecord | null;
  stats: EventStats | null;
}

export function ScannerHeader({
  clock,
  eventId,
  event,
  stats,
}: ScannerHeaderProps) {
  const statItems: StatItem[] = [
    { label: "Let in", value: stats?.letIn },
    { label: "Rejected", value: stats?.rejected },
    { label: "Tickets sold", value: stats?.ticketsSold },
  ];

  return (
    <header className="scanner-header">
      <DeviceStatusBar clock={clock} />

      <div className="event-heading">
        <h1>Gate scanner</h1>
        <p>{event ? `${event.name}  ·  ${event.gate}` : "Connecting to event…"}</p>
        <p className="scan-url">{`/scan?event=${encodeURIComponent(eventId)}&token=...`}</p>
      </div>

      <StatGrid items={statItems} ariaLabel="Live event check-in statistics" />
    </header>
  );
}
