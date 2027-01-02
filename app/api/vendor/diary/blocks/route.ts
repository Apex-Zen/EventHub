import { MAX_REASON_LENGTH } from "@/lib/vendor-limits";
import { AppError } from "@/lib/server/errors";
import { handleApiError } from "@/lib/server/response";
import { parseJsonBody } from "@/lib/server/validation";
import { calendarDate, changeSlots, diaryOwner, invalid } from "../shared";

export async function POST(request: Request) {
  try {
    const vendorId = await diaryOwner(request);
    if (new URL(request.url).search) invalid();
    if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
      throw new AppError("Expected JSON.", 415, "BAD_REQUEST");
    }
    const body = await parseJsonBody(request);
    const { date, slots, reason } = body;
    if (Object.keys(body).some(key => !["date", "slots", "reason"].includes(key)) ||
        !Array.isArray(slots) || !slots.length || slots.length > 2 ||
        slots.some(slot => slot !== "Day" && slot !== "Night") || new Set(slots).size !== slots.length ||
        (reason != null && typeof reason !== "string")) invalid();
    const trimmed = reason?.trim() || null;
    if (trimmed && Array.from(trimmed).length > MAX_REASON_LENGTH) invalid();
    // Submit both slots in one RPC so a conflict rolls back the whole block.
    return await changeSlots(vendorId, {
      p_date: calendarDate(date), p_day: slots.includes("Day"), p_night: slots.includes("Night"), p_reason: trimmed,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
