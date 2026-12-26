import { handleApiError } from "@/lib/server/response";
import { calendarDate, changeSlots, diaryOwner, invalid } from "../../shared";

export async function DELETE(request: Request, context: { params: Promise<{ date: string }> }) {
  try {
    const vendorId = await diaryOwner(request);
    const params = new URL(request.url).searchParams;
    const slot = params.get("slot");
    if (request.body || params.size !== 1 || (slot !== "Day" && slot !== "Night")) invalid();
    return await changeSlots(vendorId, { p_date: calendarDate((await context.params).date), p_slot: slot });
  } catch (error) {
    return handleApiError(error);
  }
}
