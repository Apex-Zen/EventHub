export const EVENT_DETAILS = {
  title: "Galle Face Jazz Night",
  date: "Saturday 14 November 2026",
  shortDate: "Sat 14 Nov 2026",
  time: "7.00 pm to 11.00 pm",
  gateTime: "Gates 6.00 pm",
  location: "Galle Face Green, Colombo 03",
  image: "/events/galle-face-jazz-night.webp",
} as const;

export const TICKET_TIERS = [
  { id: "general", name: "General admission", shortName: "General", price: 2500, available: 130 },
  { id: "vip", name: "VIP front area", shortName: "VIP front area", price: 6000, available: 50 },
  { id: "student", name: "Student", shortName: "Student", price: 1500, available: 8 },
] as const;

export type TicketId = (typeof TICKET_TIERS)[number]["id"];
export type TicketQuantities = Record<TicketId, number>;

export interface AttendeeDetails {
  firstName: string;
  lastName: string;
  email: string;
  mobile: string;
}

export interface PurchasedTicket {
  id: string;
  code: string;
  tierId: TicketId;
  number: number;
}

export interface PaymentReceipt {
  receiptNumber: string;
  amount: number;
  card: string;
  paidAt: string;
}

export interface PublicOrder {
  quantities: TicketQuantities;
  total: number;
  attendee?: AttendeeDetails;
  tickets?: PurchasedTicket[];
  receipt?: PaymentReceipt;
}

export const PUBLIC_ORDER_STORAGE_KEY = "eventhub-public-order";
const PUBLIC_ORDER_CHANGE_EVENT = "eventhub:public-order-change";
const SERVER_ORDER_SNAPSHOT = "__eventhub-server-order__";

export function emptyTicketQuantities(): TicketQuantities {
  return { general: 0, vip: 0, student: 0 };
}

export function countTickets(quantities: TicketQuantities) {
  return TICKET_TIERS.reduce((total, tier) => total + quantities[tier.id], 0);
}

export function calculateTicketTotal(quantities: TicketQuantities) {
  return TICKET_TIERS.reduce((total, tier) => total + quantities[tier.id] * tier.price, 0);
}

export function formatLkr(amount: number) {
  return `LKR ${new Intl.NumberFormat("en-US").format(amount)}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isTicketQuantities(value: unknown): value is TicketQuantities {
  if (!isRecord(value)) return false;
  return TICKET_TIERS.every((tier) => {
    const quantity = value[tier.id];
    return (
      typeof quantity === "number" &&
      Number.isInteger(quantity) &&
      quantity >= 0 &&
      quantity <= tier.available
    );
  });
}

function isAttendeeDetails(value: unknown): value is AttendeeDetails {
  return (
    isRecord(value) &&
    typeof value.firstName === "string" &&
    typeof value.lastName === "string" &&
    typeof value.email === "string" &&
    typeof value.mobile === "string"
  );
}

function isTicketId(value: unknown): value is TicketId {
  return TICKET_TIERS.some((tier) => tier.id === value);
}

function isPurchasedTicket(value: unknown): value is PurchasedTicket {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.code === "string" &&
    isTicketId(value.tierId) &&
    typeof value.number === "number" &&
    Number.isInteger(value.number)
  );
}

function isPaymentReceipt(value: unknown): value is PaymentReceipt {
  return (
    isRecord(value) &&
    typeof value.receiptNumber === "string" &&
    typeof value.amount === "number" &&
    typeof value.card === "string" &&
    typeof value.paidAt === "string"
  );
}

function isPublicOrder(value: unknown): value is PublicOrder {
  if (
    !isRecord(value) ||
    !isTicketQuantities(value.quantities) ||
    value.total !== calculateTicketTotal(value.quantities)
  ) {
    return false;
  }

  if (value.attendee !== undefined && !isAttendeeDetails(value.attendee)) return false;
  if (value.tickets !== undefined) {
    if (
      !Array.isArray(value.tickets) ||
      !value.tickets.every(isPurchasedTicket) ||
      value.tickets.length !== countTickets(value.quantities)
    ) {
      return false;
    }
  }
  if (value.receipt !== undefined && !isPaymentReceipt(value.receipt)) return false;
  return true;
}

function parsePublicOrder(stored: string | null): PublicOrder | null {
  if (!stored) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(stored);
  } catch {
    return null;
  }

  return isPublicOrder(parsed) ? parsed : null;
}

export function readPublicOrder(): PublicOrder | null {
  const stored = window.sessionStorage.getItem(PUBLIC_ORDER_STORAGE_KEY);
  const order = parsePublicOrder(stored);
  if (stored && !order) window.sessionStorage.removeItem(PUBLIC_ORDER_STORAGE_KEY);
  return order;
}

function subscribeToPublicOrder(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(PUBLIC_ORDER_CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(PUBLIC_ORDER_CHANGE_EVENT, onChange);
  };
}

function getPublicOrderSnapshot() {
  return window.sessionStorage.getItem(PUBLIC_ORDER_STORAGE_KEY) ?? "";
}

function getServerOrderSnapshot() {
  return SERVER_ORDER_SNAPSHOT;
}

export function usePublicOrder() {
  const snapshot = useSyncExternalStore(
    subscribeToPublicOrder,
    getPublicOrderSnapshot,
    getServerOrderSnapshot,
  );
  const isLoaded = snapshot !== SERVER_ORDER_SNAPSHOT;
  const order = useMemo(() => (isLoaded ? parsePublicOrder(snapshot) : null), [isLoaded, snapshot]);
  return { isLoaded, order };
}

export function writePublicOrder(order: PublicOrder) {
  window.sessionStorage.setItem(PUBLIC_ORDER_STORAGE_KEY, JSON.stringify(order));
  window.dispatchEvent(new Event(PUBLIC_ORDER_CHANGE_EVENT));
}

function createRandomToken(length: number) {
  const bytes = new Uint8Array(length);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => (byte % 36).toString(36).toUpperCase()).join("");
}

export function createPaidOrder(
  quantities: TicketQuantities,
  attendee: AttendeeDetails,
): PublicOrder {
  const total = calculateTicketTotal(quantities);
  const tickets = TICKET_TIERS.flatMap((tier) =>
    Array.from({ length: quantities[tier.id] }, (_, index) => {
      const token = createRandomToken(6);
      return {
        id: `ticket-${createRandomToken(20).toLowerCase()}`,
        code: `EH-T-${token.slice(0, 4)}-${token.slice(4)}`,
        tierId: tier.id,
        number: TICKET_TIERS.slice(0, TICKET_TIERS.indexOf(tier)).reduce(
          (previousCount, previousTier) => previousCount + quantities[previousTier.id],
          0,
        ) + index + 1,
      };
    }),
  );
  const paidAt = new Date().toISOString();
  const receiptNumber = `EH-R-${new Date(paidAt).getFullYear()}-${createRandomToken(5)}`;

  return {
    quantities,
    total,
    attendee,
    tickets,
    receipt: {
      receiptNumber,
      amount: total,
      card: "Mastercard ending 0811",
      paidAt,
    },
  };
}
import { useMemo, useSyncExternalStore } from "react";

