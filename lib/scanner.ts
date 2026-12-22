import type {
  DetailItem,
  EventRecord,
  EventSnapshot,
  ResultTone,
  ScanReply,
  ScanResult,
  TicketRecord,
} from "@/components/gate-staff/scanner-types";

const CODE_KEYS = ["ticket", "ticketCode", "code", "token"] as const;

export const DEFAULT_EVENT_ID =
  process.env.NEXT_PUBLIC_EVENTHUB_DEFAULT_EVENT_ID?.trim().toUpperCase() ?? "GFJN";

export function getApiBase(): string {
  const configuredApiUrl = process.env.NEXT_PUBLIC_EVENTHUB_API_URL?.replace(/\/$/, "");
  if (configuredApiUrl) return configuredApiUrl;

  if (typeof window !== "undefined") {
    return window.location.protocol === "https:"
      ? window.location.origin
      : `${window.location.protocol}//${window.location.hostname}:5000`;
  }

  return "http://localhost:5000";
}

export function resolveEventIdFromLocation(fallbackEventId = DEFAULT_EVENT_ID): string {
  if (typeof window === "undefined") return fallbackEventId;
  const requestedEvent = new URLSearchParams(window.location.search)
    .get("event")
    ?.trim()
    .toUpperCase();
  return requestedEvent || fallbackEventId;
}

export function resolveScannerTokenFromLocation(): string {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get("token")?.trim() ?? "";
}

export function createFallbackEvent(eventId: string): EventRecord {
  const isDefaultEvent = eventId.toUpperCase() === "GFJN";

  return {
    id: eventId,
    name: isDefaultEvent ? "Galle Face Jazz Night" : `Event ${eventId}`,
    date: isDefaultEvent ? "14 Nov 2026" : "Event date unavailable",
    gate: "Main gate",
    stats: {
      letIn: 0,
      rejected: 0,
      ticketsSold: isDefaultEvent ? 500 : 0,
    },
  };
}

export function formatShortTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

/**
 * Extracts a ticket code from plain text, a QR URL query parameter, or a JSON payload.
 */
export function extractTicketCode(rawValue: string): string {
  const value = rawValue.trim();
  if (!value) return "";

  try {
    const url = new URL(value);
    for (const key of CODE_KEYS) {
      const param = url.searchParams.get(key);
      if (param) return param.trim();
    }
  } catch {
    // QR codes may contain plain text rather than a URL.
  }

  try {
    const payload: unknown = JSON.parse(value);
    if (payload && typeof payload === "object") {
      const record = payload as Record<string, unknown>;
      for (const key of CODE_KEYS) {
        if (typeof record[key] === "string") return record[key].trim();
      }
    }
  } catch {
    // Plain-text ticket codes are valid payloads.
  }

  return value;
}

export function getResultTone(result: ScanResult): ResultTone {
  if (result.outcome === "error") return "error";
  if (result.outcome === "rejected" && result.reason === "payment_pending") return "pending";
  return result.outcome;
}

export interface ResultPresentation {
  tone: ResultTone;
  allowed: boolean;
  label: string;
  title: string;
  details: DetailItem[] | null;
  message: string | null;
  guidance: string | null;
}

export function getResultPresentation(result: ScanResult): ResultPresentation {
  const tone = getResultTone(result);
  const allowed = result.outcome === "allowed";

  if (result.outcome === "error") {
    return {
      tone,
      allowed: false,
      label: "SCAN UNAVAILABLE",
      title: result.title,
      details: null,
      message: result.message,
      guidance: null,
    };
  }

  const label = allowed
    ? "ALLOWED IN"
    : tone === "pending"
      ? "PAYMENT PENDING"
      : "REJECTED";

  const ticket = result.ticket;

  const titleByReason: Record<ScanReply["reason"], string> = {
    valid: `${ticket?.type ?? "Ticket"}  ·  ${ticket?.quantity ?? 1} ${
      ticket?.quantity === 1 ? "person" : "people"
    }`,
    not_recognized: "Code not recognised",
    wrong_event: "Wrong event",
    already_used: "Ticket already used",
    payment_pending: "Payment incomplete",
    refunded: "Ticket refunded",
  };

  const guidanceByReason: Record<ScanReply["reason"], string> = {
    valid: "Enjoy the event.",
    already_used: "A code works once.",
    wrong_event: "Do not let the person in. Point them to the correct venue and date.",
    not_recognized: "Do not let the person in. Ask them to show the ticket email.",
    payment_pending: "Do not let the person in. Ask them to contact the ticket organizer.",
    refunded: "Do not let the person in. Ask them to contact the ticket organizer.",
  };

  let details: DetailItem[] | null = null;
  let message: string | null = null;

  if (!ticket) {
    if (result.reason === "not_recognized") {
      message = `This QR is not a ticket for ${result.event.name}.`;
    }
  } else if (result.reason === "valid") {
    details = [
      { label: "Ticket", value: ticket.code },
      { label: "Bought by", value: ticket.buyer },
      { label: "Marked used at", value: formatShortTime(ticket.checkedInAt) },
    ];
  } else if (result.reason === "already_used") {
    details = [
      { label: "Ticket", value: `${ticket.code}  ·  ${ticket.type}` },
      {
        label: "First scanned",
        value: ticket.checkedInBy
          ? `${formatShortTime(ticket.checkedInAt)}, ${ticket.checkedInBy}`
          : formatShortTime(ticket.checkedInAt),
      },
      { label: "Scanned by", value: ticket.checkedInBy ?? "Another gate" },
    ];
  } else if (result.reason === "wrong_event") {
    details = [
      { label: "Ticket", value: ticket.code },
      { label: "Ticket event", value: ticket.eventName },
      { label: "Date", value: ticket.eventDate },
    ];
  } else if (result.reason === "payment_pending") {
    message = `Payment for ticket ${ticket.code} has not been completed.`;
  } else if (result.reason === "refunded") {
    message = `Ticket ${ticket.code} has been refunded and is no longer valid.`;
  }

  return {
    tone,
    allowed,
    label,
    title: titleByReason[result.reason],
    details,
    message,
    guidance: guidanceByReason[result.reason],
  };
}

export function createDemoScanReply(event: EventRecord, rawCode: string): ScanReply | null {
  const code = extractTicketCode(rawCode).toUpperCase().replace(/[^A-Z0-9]/g, "");
  const reasonByCode: Record<string, ScanReply["reason"]> = {
    DEMOVALID: "valid",
    DEMOINVALID: "not_recognized",
    DEMOUSED: "already_used",
    DEMOWRONGEVENT: "wrong_event",
  };
  const reason = reasonByCode[code];
  if (!reason) return null;

  const checkedAt = new Date();
  const checkedInAt =
    reason === "already_used"
      ? new Date(checkedAt.getTime() - 30 * 60 * 1000).toISOString()
      : checkedAt.toISOString();
  const allowed = reason === "valid";
  const updatedEvent: EventRecord = {
    ...event,
    stats: {
      ...event.stats,
      letIn: event.stats.letIn + (allowed ? 1 : 0),
      rejected: event.stats.rejected + (allowed ? 0 : 1),
    },
  };

  let ticket: TicketRecord | null = null;
  if (reason === "valid") {
    ticket = {
      code: "EH-T-DEMO-VALID-01",
      eventId: event.id,
      type: "VIP",
      quantity: 1,
      buyer: "Nadeesha Perera",
      status: "paid",
      checkedInAt,
      checkedInBy: "Main gate",
      eventName: event.name,
      eventDate: event.date,
    };
  } else if (reason === "already_used") {
    ticket = {
      code: "EH-T-DEMO-USED-02",
      eventId: event.id,
      type: "General",
      quantity: 1,
      buyer: "Kasun Fernando",
      status: "used",
      checkedInAt,
      checkedInBy: "Gate 2",
      eventName: event.name,
      eventDate: event.date,
    };
  } else if (reason === "wrong_event") {
    ticket = {
      code: "EH-T-DEMO-WRONG-03",
      eventId: "KFSF",
      type: "General",
      quantity: 1,
      buyer: "Sanjay Perera",
      status: "paid",
      checkedInAt: null,
      checkedInBy: null,
      eventName: "Kandy Food Street Fair",
      eventDate: "22 Nov 2026",
    };
  }

  return {
    outcome: allowed ? "allowed" : "rejected",
    reason,
    event: updatedEvent,
    demoMode: true,
    ticket,
  };
}

export function getCameraErrorMessage(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError" || error.name === "SecurityError") {
      return "Camera permission was denied. Allow camera access for this page, then try again.";
    }
    if (error.name === "NotFoundError" || error.name === "DevicesNotFoundError") {
      return "No camera was found on this device.";
    }
    if (error.name === "NotReadableError" || error.name === "TrackStartError") {
      return "The camera is busy or unavailable in another app.";
    }
    return (
      error.message ||
      "Camera access failed. Allow camera access or enter the code by hand."
    );
  }

  return error instanceof Error
    ? error.message
    : "Camera access failed. Allow camera access or enter the code by hand.";
}

export async function fetchEventSnapshot(
  eventId: string,
  token = "",
): Promise<EventSnapshot> {
  const response = await fetch(
    `${getApiBase()}/api/scanner/events/${encodeURIComponent(eventId)}`,
    {
      cache: "no-store",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    },
  );
  const payload = (await response.json()) as EventSnapshot | { error?: string };
  if (!response.ok || !("event" in payload)) {
    throw new Error(
      "error" in payload && payload.error ? payload.error : "Event is unavailable.",
    );
  }
  return payload;
}

export async function submitTicketScan(
  eventId: string,
  code: string,
  token = "",
): Promise<ScanReply> {
  const headers: HeadersInit = {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
  const response = await fetch(`${getApiBase()}/api/scanner/scan`, {
    method: "POST",
    headers,
    body: JSON.stringify({ eventId, code }),
  });
  const payload = (await response.json()) as ScanReply | { error?: string };
  if (!response.ok || !("outcome" in payload)) {
    throw new Error(
      "error" in payload && payload.error
        ? payload.error
        : "The scanner could not check this ticket.",
    );
  }
  return payload;
}
