import { createServerSupabaseClient } from "@/lib/supabase/server";
import { bootstrapAuthenticatedUser } from "@/lib/server/bootstrap-user";

export async function POST(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin) return Response.json({ error: "Request origin is not allowed." }, { status: 403 });
  if (!request.headers.get("content-type")?.includes("application/json")) return Response.json({ error: "Expected JSON." }, { status: 415 });
  try {
    const body = await request.json();
    const { email, password, fullName, phone, role } = body as Record<string, unknown>;
    if (typeof email !== "string" || typeof password !== "string" || typeof fullName !== "string" || typeof phone !== "string" || (role !== "Client" && role !== "Vendor")) {
      return Response.json({ error: "Valid account details are required." }, { status: 400 });
    }
    if (password.length < 8 || fullName.trim().length < 1 || phone.trim().length < 1) return Response.json({ error: "Complete all required fields." }, { status: 400 });
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.auth.signUp({ email: email.trim().toLowerCase(), password, options: { emailRedirectTo: `${new URL(request.url).origin}/auth/callback`, data: { full_name: fullName.trim(), phone: phone.trim(), app_role: role === "Vendor" ? "vendor" : "client" } } });
    if (error) return Response.json({ error: error.message }, { status: 400 });
    const user = data.session && data.user ? await bootstrapAuthenticatedUser(data.user, { role, fullName, phone }) : null;
    return Response.json({ user, confirmationRequired: !data.session }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (cause) {
    return Response.json({ error: cause instanceof Error ? cause.message : "Could not create your account." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
}
