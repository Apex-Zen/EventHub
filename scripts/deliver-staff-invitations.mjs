// Run periodically on a trusted worker. The gateway must deduplicate Idempotency-Key.
import { createClient } from "@supabase/supabase-js";

const env = process.env;
const endpoint = new URL(env.STAFF_DELIVERY_URL);
if (endpoint.protocol !== "https:" || !env.STAFF_DELIVERY_SECRET) {
  throw new Error("Configure an HTTPS invitation gateway and bearer secret.");
}
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL ?? env.SUPABASE_URL,
  env.SUPABASE_SERVICE_ROLE_KEY ?? env.SUPABASE_SECRET_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } });

const { data, error } = await db.from("invitations")
  .select("invitation_id,event_id,invitation_token,message_template,delivery_channel,event_guests!inner(event_id,guest_phone),events!inner(event_status,event_visibility)")
  .eq("invitation_status", "draft").in("delivery_channel", ["sms", "whatsapp"])
  .eq("events.event_visibility", "private")
  .in("events.event_status", ["planning", "confirmed", "in_progress"])
  .order("invitation_id").limit(100);
if (error) throw new Error("Could not load invitation drafts.");

for (const row of data) {
  const guest = row.event_guests;
  if (guest.event_id !== row.event_id || !guest.guest_phone) continue;
  try {
    const response = await fetch(endpoint, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: "Bearer " + env.STAFF_DELIVERY_SECRET,
        "Content-Type": "application/json", "Idempotency-Key": row.invitation_id,
      },
      body: JSON.stringify({
        channel: row.delivery_channel, to: guest.guest_phone,
        template: row.message_template, invitation_token: row.invitation_token,
        event_id: row.event_id,
      }),
    });
    if (!response.ok) throw new Error("Gateway rejected invitation.");
    const update = await db.from("invitations")
      .update({ invitation_status: "sent", sent_at: new Date().toISOString() })
      .eq("invitation_id", row.invitation_id).eq("invitation_status", "draft");
    if (update.error) throw new Error("Could not record delivery.");
  } catch {
    console.error("Invitation delivery needs retry", row.invitation_id);
    process.exitCode = 1;
  }
}
