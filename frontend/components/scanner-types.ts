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

export interface TicketRecord {
  code: string;
  eventId: string;
  type: string;
  quantity: number;
  buyer: string;
  status: "paid" | "pending" | "refunded" | "used";
  checkedInAt: string | null;
  checkedInBy: string | null;
  eventName: string;
  eventDate: string;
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
  demoMode: boolean;
  ticket: TicketRecord | null;
}

export interface ScanError {
  outcome: "error";
  title: string;
  message: string;
}

export interface LastScanSummary {
  time: string;
  outcome: "allowed" | "rejected";
}

export type ScanResult = ScanReply | ScanError;

export type ResultTone = "allowed" | "pending" | "rejected" | "error";

export type CameraState = "starting" | "live" | "error";

export interface EventSnapshot {
  event: EventRecord;
}

export interface DetailItem {
  label: string;
  value: string;
}
