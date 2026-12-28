import "server-only";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export type BootstrapRole = "client" | "vendor";
export type BootstrapInput = { role?: unknown; fullName?: unknown; phone?: unknown };
export type AuthenticatedSupabaseUser = {
  id: string;
  email?: string;
  email_confirmed_at?: string | null;
  user_metadata?: Record<string, unknown>;
};

function signupRole(value: unknown): BootstrapRole | null {
  if (value === "client" || value === "Client") return "client";
  if (value === "vendor" || value === "Vendor") return "vendor";
  return null;
}

export async function bootstrapAuthenticatedUser(
  authUser: AuthenticatedSupabaseUser,
  input: BootstrapInput = {},
  admin = createAdminSupabaseClient(),
) {
  const email = authUser.email?.trim().toLowerCase();
  if (!email) throw new Error("Your Supabase account does not have an email address.");

  const { data: existing, error: existingError } = await admin.from("users")
    .select("user_id, email, full_name, account_status")
    .eq("auth_user_id", authUser.id).maybeSingle();
  if (existingError) throw new Error("Could not load your EventHub profile.");

  let userId = existing?.user_id;
  if (!userId) {
    const { data: emailProfile, error: emailLookupError } = await admin.from("users")
      .select("user_id, auth_user_id").eq("email", email).maybeSingle();
    if (emailLookupError) throw new Error("Could not match your EventHub profile.");
    if (emailProfile) {
      if (emailProfile.auth_user_id && emailProfile.auth_user_id !== authUser.id) throw new Error("This email is already linked to another EventHub login.");
      if (!authUser.email_confirmed_at) throw new Error("Confirm your Supabase email before linking your existing EventHub profile.");
      const { data: linked, error } = await admin.from("users").update({ auth_user_id: authUser.id })
        .eq("user_id", emailProfile.user_id).is("auth_user_id", null)
        .select("user_id").maybeSingle();
      if (error || !linked) throw new Error("Could not securely link your existing EventHub profile.");
      userId = linked.user_id;
    }
  }

  if (!userId) {
    const meta = authUser.user_metadata ?? {};
    const roleValue = signupRole(input.role ?? meta.app_role);
    if (!roleValue) throw new Error("No supported signup role is attached to this account.");
    const fullName = typeof input.fullName === "string" ? input.fullName.trim() : typeof meta.full_name === "string" ? meta.full_name.trim() : "";
    const phone = typeof input.phone === "string" ? input.phone.trim() : typeof meta.phone === "string" ? meta.phone.trim() : null;
    if (!fullName) throw new Error("Your account profile is missing a name.");
    const { data: profile, error: insertError } = await admin.from("users").insert({
      auth_user_id: authUser.id, email, full_name: fullName, phone,
    }).select("user_id, email, full_name, account_status").single();
    if (insertError || !profile) throw new Error("Could not create your EventHub profile.");
    userId = profile.user_id;
  }

  const [{ data: profile, error: profileError }, { data: roleLinks, error: roleLinksError }] = await Promise.all([
    admin.from("users").select("user_id, email, full_name, account_status").eq("auth_user_id", authUser.id).single(),
    admin.from("user_roles").select("roles(role_name)").eq("user_id", userId),
  ]);
  if (profileError || !profile || roleLinksError) throw new Error("Could not verify your EventHub account access.");
  if (profile.account_status === "suspended" || profile.account_status === "deactivated") throw new Error("Your EventHub account is not active.");
  const roles = (roleLinks ?? []).flatMap((link: { roles?: { role_name?: string } | { role_name?: string }[] | null }) => {
    if (Array.isArray(link.roles)) return link.roles.flatMap((role) => role?.role_name ? [role.role_name] : []);
    return link.roles?.role_name ? [link.roles.role_name] : [];
  });
  if (roles.length === 0) {
    const metadata = authUser.user_metadata ?? {};
    const roleValue = signupRole(input.role ?? metadata.app_role);
    if (!roleValue) throw new Error("No supported account role is assigned to this user.");
    const { data: roleRow, error: roleError } = await admin.from("roles").select("role_id").eq("role_name", roleValue).single();
    if (roleError || !roleRow) throw new Error("The selected account role is not configured.");
    const { error: linkError } = await admin.from("user_roles").upsert(
      { user_id: userId, role_id: roleRow.role_id },
      { onConflict: "user_id,role_id", ignoreDuplicates: true },
    );
    if (linkError) throw new Error("Could not assign your account role.");
    roles.push(roleValue);
  }
  if (roles.includes("client")) {
    const { error } = await admin.from("clients").upsert({ user_id: userId }, { onConflict: "user_id", ignoreDuplicates: true });
    if (error) throw new Error("Could not prepare your client profile.");
  }
  const role = roles.includes("event_manager") ? "event_manager" : roles.includes("vendor") ? "vendor" : roles.includes("client") ? "client" : roles[0];
  if (!role) throw new Error("Your EventHub account has no assigned role.");
  return { role, full_name: profile.full_name, email: profile.email };
}
