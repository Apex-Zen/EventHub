import type { EventRecord, EventStats } from "@/components/gate-staff/scanner-types";
import { DeviceStatusBar, StatGrid } from "@/components/shared/ui";
import type { StatItem } from "@/components/shared/ui";

interface ScannerHeaderProps {
  clock: string;
  eventId: string;
  event: EventRecord | null;
  stats: EventStats | null;
  eventError: string | null;
}

export function ScannerHeader({
  clock,
  eventId,
  event,
  stats,
  eventError,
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
        <p className="scanner-eyebrow">EVENTHUB GATE STAFF</p>
        <h1>Gate scanner</h1>
        <p className="scanner-event-name">{event ? event.name : "Connecting to event…"}</p>
        <p className="scanner-event-meta">
          {event ? `${event.date} · ${event.gate}` : `/scan?event=${encodeURIComponent(eventId)}`}
        </p>
      </div>

      <StatGrid items={statItems} ariaLabel="Live event check-in statistics" />
      {eventError && (
        <p className="scanner-connection-note" role="status">
          Live event data unavailable · manual demo codes are ready
        </p>
      )}
    </header>
  );
}
