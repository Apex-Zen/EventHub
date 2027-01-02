import { requireAuth, requireRole } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk } from "@/lib/server/response";
import { requireUuid } from "@/lib/server/validation";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export function invalid(): never {
  throw new AppError("Invalid diary request.", 400, "VALIDATION_ERROR");
}

export function calendarDate(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      value.startsWith("0000") || !Number.isFinite(Date.parse(value)) ||
      new Date(value).toISOString().slice(0, 10) !== value) invalid();
  return value;
}

export async function diaryOwner(request: Request) {
  const user = await requireAuth();
  requireRole(user, "vendor");
  if (user.account_status !== "active") throw new AppError("Account is not active.", 403, "ACCOUNT_INACTIVE");
  if (!user.vendor_id) throw new AppError("Vendor profile not found.", 404, "NOT_FOUND");
  const vendorId = requireUuid(user.vendor_id, "vendor_id");
  const expected = request.headers.get("X-Expected-Vendor-Id");
  if (request.method !== "GET" && request.headers.get("origin") !== new URL(request.url).origin) {
    throw new AppError("Request origin is not allowed.", 403, "FORBIDDEN");
  }
  if ((request.method !== "GET" || expected !== null) && expected !== vendorId) {
    throw new AppError("Vendor session changed. Reload your diary.", 409, "CONFLICT");
  }
  return vendorId;
}

export function diaryError(code?: string): never {
  if (code === "42501") throw new AppError("Diary access denied.", 403, "FORBIDDEN");
  if (code === "22023") invalid();
  if (code === "PT409") throw new AppError("Slot unavailable or already changed.", 409, "CONFLICT");
  throw new AppError("Could not confirm diary availability.", 500, "INTERNAL_ERROR");
}

type Change = { p_date: string } & (
  { p_day: boolean; p_night: boolean; p_reason: string | null } | { p_slot: string }
);

export async function changeSlots(vendorId: string, args: Change) {
  const client = await createServerSupabaseClient();
  const rpc = "p_slot" in args ? "vendor_unblock_slot" : "vendor_block_slots";
  const { data, error } = await client.rpc(rpc, args).single();
  if (error) diaryError(error.code);
  if (!data || typeof data !== "object" || !("vendor_id" in data) || data.vendor_id !== vendorId ||
      !("available_date" in data) || data.available_date !== args.p_date) diaryError();
  const { availability_id, available_date, availability_status, day_blocked, night_blocked, block_reason } =
    data as Record<string, unknown>;
  return apiOk({ availability: { availability_id, available_date, availability_status, day_blocked, night_blocked, block_reason } });
}
