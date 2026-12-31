import { openGuestStore } from "@/lib/server/guest-store.mjs";
import { invitation } from "@/lib/guest-demo";
import type { GuestState } from "@/lib/guest";

import { invitationState } from "@/lib/server/guest-api";
import { AppError } from "@/lib/server/errors";

export async function guestState(
  code: string,
  answer?: "yes" | "no",
): Promise<GuestState | null> {
  const demo = process.env.NODE_ENV === "development" && code === "7KQ2M";
  if (!demo && !/^[A-Za-z0-9_-]{32}$/.test(code)) return null;
  if (
    !demo &&
    !(
      process.env.NODE_ENV === "development" &&
      process.env.EVENTHUB_GUEST_STORE === "sqlite"
    )
  ) {
    try {
      return await invitationState(code, answer);
    } catch (error) {
      if (error instanceof AppError && error.status === 404) return null;
      throw error;
    }
  }
  const store = openGuestStore(demo ? ".guest-data/demo" : undefined);
  try {
    if (demo) store.issue(invitation, code);
    const result =
      answer === undefined ? store.read(code) : store.respond(code, answer);
    if (!result) return null;
    const { title, guest, venue, town, gate, startsAt, closesAt } =
      result.details;
    return {
      ...result,
      details: { title, guest, venue, town, gate, startsAt, closesAt },
    };
  } finally {
    store.close();
  }
}
