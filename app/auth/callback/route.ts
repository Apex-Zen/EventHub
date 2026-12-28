import { NextResponse } from "next/server";
import { bootstrapAuthenticatedUser } from "@/lib/server/bootstrap-user";
import { createServerSupabaseClient } from "@/lib/supabase/server";

function dashboard(role: string) {
  if (role === "event_manager") return "/admin/dashboard";
  if (role === "vendor") return "/vendor/dashboard";
  return "/client/dashboard";
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  if (code) {
    const supabase = await createServerSupabaseClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        try {
          const profile = await bootstrapAuthenticatedUser(user);
          return NextResponse.redirect(new URL(dashboard(profile.role), url.origin));
        } catch {
          return NextResponse.redirect(new URL("/login?error=profile", url.origin));
        }
      }
    }
  }
  return NextResponse.redirect(new URL("/login?error=auth", url.origin));
}
