import { apiOk, handleApiError } from "@/lib/server/response";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { calendarDate, diaryError, diaryOwner, invalid } from "./shared";

export async function GET(request: Request) {
  try {
    const vendorId = await diaryOwner(request);
    const params = new URL(request.url).searchParams;
    const month = params.get("month");
    if (!month || params.size !== 1) invalid();
    const start = calendarDate(month + "-01");
    const next = new Date(start);
    next.setUTCMonth(next.getUTCMonth() + 1);
    const end = next.getUTCFullYear() === 10000 ? "10000-01-01" : next.toISOString().slice(0, 10);
    const client = await createServerSupabaseClient();
    const { data, error } = await client.from("vendor_availability")
      .select("availability_id, available_date, availability_status, day_blocked, night_blocked, block_reason")
      .eq("vendor_id", vendorId).gte("available_date", start).lt("available_date", end)
      .order("available_date", { ascending: true });
    if (error || !data) diaryError(error?.code);
    const response = apiOk({ availability: data });
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
