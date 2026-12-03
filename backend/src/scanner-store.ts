import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export interface EventStats {
  letIn: number;
  rejected: number;
  ticketsSold: number;
}

export interface EventRecord {
  id: string;
  name: string;
  date: string;
  gate: string;
  stats: EventStats;
}

export type TicketStatus = "paid" | "pending" | "refunded" | "used";

export interface StoredTicket {
  code: string;
  eventId: string;
  type: string;
  quantity: number;
  buyer: string;
  status: TicketStatus;
  checkedInAt: string | null;
  checkedInBy: string | null;
}

export interface EnrichedTicket extends StoredTicket {
  eventName: string;
  eventDate: string;
}

export interface DemoStoreData {
  format: string;
  version: number;
  events: EventRecord[];
  tickets: StoredTicket[];
}

export type ScanReason =
  | "valid"
  | "not_recognized"
  | "wrong_event"
  | "already_used"
  | "payment_pending"
  | "refunded";

export interface ScanReply {
  outcome: "allowed" | "rejected";
  reason: ScanReason;
  event: EventRecord;
  demoMode: true;
  ticket: EnrichedTicket | null;
}

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const DATA_PATH = path.resolve(currentDir, "../data/demo-tickets.json");

function cloneStore(data: DemoStoreData): DemoStoreData {
  return structuredClone(data);
}

function readStoreFromDisk(): DemoStoreData {
  const raw = fs.readFileSync(DATA_PATH, "utf-8");
  return JSON.parse(raw) as DemoStoreData;
}

function writeStoreToDisk(data: DemoStoreData): void {
  fs.writeFileSync(DATA_PATH, `${JSON.stringify(data, null, 2)}\n`, "utf-8");
}

export class DemoScannerStore {
  private readonly initialSeed: DemoStoreData;
  private data: DemoStoreData;

  constructor() {
    this.initialSeed = readStoreFromDisk();
    this.data = cloneStore(this.initialSeed);
  }

  getEvent(eventId: string): EventRecord | null {
    const normalizedId = eventId.trim().toUpperCase();
    const found = this.data.events.find((event) => event.id.toUpperCase() === normalizedId);
    return found ? structuredClone(found) : null;
  }

  listEvents(): EventRecord[] {
    return structuredClone(this.data.events);
  }

  reset(): DemoStoreData {
    this.data = cloneStore(this.initialSeed);
    for (const event of this.data.events) {
      event.stats = {
        letIn: 0,
        rejected: 0,
        ticketsSold: 0,
      };
    }
    writeStoreToDisk(this.data);
    return cloneStore(this.data);
  }

  scan(eventId: string, rawCode: string): ScanReply | null {
    const normalizedEventId = eventId.trim().toUpperCase();
    const event = this.data.events.find((item) => item.id.toUpperCase() === normalizedEventId);
    if (!event) return null;

    const normalizedCode = rawCode.trim().toUpperCase();
    const ticket = this.data.tickets.find(
      (item) => item.code.trim().toUpperCase() === normalizedCode,
    );

    if (!ticket) {
      event.stats.rejected += 1;
      writeStoreToDisk(this.data);
      return {
        outcome: "rejected",
        reason: "not_recognized",
        event: structuredClone(event),
        demoMode: true,
        ticket: null,
      };
    }

    const ticketEvent = this.data.events.find(
      (item) => item.id.toUpperCase() === ticket.eventId.toUpperCase(),
    );

    const buildTicket = (): EnrichedTicket => ({
      ...structuredClone(ticket),
      eventName: ticketEvent?.name ?? ticket.eventId,
      eventDate: ticketEvent?.date ?? "",
    });

    const rejectedStatusReasons: Partial<Record<TicketStatus, ScanReason>> = {
      used: "already_used",
      pending: "payment_pending",
      refunded: "refunded",
    };

    const rejectionReason =
      ticket.eventId.toUpperCase() !== event.id.toUpperCase()
        ? "wrong_event"
        : rejectedStatusReasons[ticket.status];

    if (rejectionReason) {
      event.stats.rejected += 1;
      writeStoreToDisk(this.data);
      return {
        outcome: "rejected",
        reason: rejectionReason,
        event: structuredClone(event),
        demoMode: true,
        ticket: buildTicket(),
      };
    }

    ticket.status = "used";
    ticket.checkedInAt = new Date().toISOString();
    ticket.checkedInBy = event.gate;
    event.stats.letIn += ticket.quantity || 1;
    writeStoreToDisk(this.data);

    return {
      outcome: "allowed",
      reason: "valid",
      event: structuredClone(event),
      demoMode: true,
      ticket: buildTicket(),
    };
  }
}
