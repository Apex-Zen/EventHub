import { AppError } from "@/lib/server/errors";
import { createServerSupabaseClient } from "@/lib/supabase/server";

type ServerSupabaseClient = Awaited<
  ReturnType<typeof createServerSupabaseClient>
>;

export type AppRoleName =
  | "client"
  | "vendor"
  | "event_manager"
  | "office_staff"
  | "gate_staff"
  | "public_attendee";

export interface SessionUser {
  user_id: string;
  auth_user_id: string;
  email: string;
  full_name: string;
  phone: string | null;
  profile_image: string | null;
  account_status: string;
  roles: string[];
  client_id: string | null;
  vendor_id: string | null;
  staff_id: string | null;
  job_title: string | null;
}

/**
 * Extracts the authenticated EventHub user from the SSR Supabase session.
 * Returns null for unauthenticated requests (e.g., private event guests or
 * unauthenticated public ticket buyers).
 */
export async function getSessionUser(
  requestClient?: ServerSupabaseClient,
): Promise<SessionUser | null> {
  const supabase = requestClient ?? (await createServerSupabaseClient());
  const {
    data: { user: authUser },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !authUser) {
    return null;
  }

  const { data: appUser, error: userError } = await supabase
    .from("users")
    .select(
      "user_id, auth_user_id, email, full_name, phone, profile_image, account_status",
    )
    .eq("auth_user_id", authUser.id)
    .maybeSingle();

  if (userError) throw new AppError("Unable to load account.");
  if (!appUser || !appUser.auth_user_id) {
    return null;
  }

  const [roleLinksRes, clientRes, vendorRes, staffRes] = await Promise.all([
    supabase
      .from("user_roles")
      .select("roles(role_name)")
      .eq("user_id", appUser.user_id),
    supabase
      .from("clients")
      .select("client_id")
      .eq("user_id", appUser.user_id)
      .maybeSingle(),
    supabase
      .from("vendors")
      .select("vendor_id")
      .eq("user_id", appUser.user_id)
      .maybeSingle(),
    supabase
      .from("staff_profiles")
      .select("staff_id, job_title")
      .eq("user_id", appUser.user_id)
      .maybeSingle(),
  ]);

  if (
    [roleLinksRes, clientRes, vendorRes, staffRes].some(
      (result) => result.error,
    )
  ) {
    throw new AppError("Unable to load account permissions.");
  }
  const roles: string[] = [];
  if (Array.isArray(roleLinksRes.data)) {
    for (const link of roleLinksRes.data as Array<{
      roles?: { role_name?: string } | Array<{ role_name?: string }> | null;
    }>) {
      if (Array.isArray(link.roles)) {
        for (const r of link.roles) {
          if (r?.role_name) roles.push(r.role_name);
        }
      } else if (link.roles?.role_name) {
        roles.push(link.roles.role_name);
      }
    }
  }

  return {
    user_id: appUser.user_id,
    auth_user_id: appUser.auth_user_id,
    email: appUser.email,
    full_name: appUser.full_name,
    phone: appUser.phone,
    profile_image: appUser.profile_image,
    account_status: appUser.account_status,
    roles,
    client_id: clientRes.data?.client_id ?? null,
    vendor_id: vendorRes.data?.vendor_id ?? null,
    staff_id: staffRes.data?.staff_id ?? null,
    job_title: staffRes.data?.job_title ?? null,
  };
}

export async function requireAuth(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) {
    throw new AppError("Authentication required.", 401, "UNAUTHENTICATED");
  }
  if (
    user.account_status === "suspended" ||
    user.account_status === "deactivated"
  ) {
    throw new AppError("Account is not active.", 403, "ACCOUNT_INACTIVE");
  }
  return user;
}

export function requireRole(user: SessionUser, role: AppRoleName): void {
  if (!user.roles.includes(role)) {
    throw new AppError(
      "You do not have permission to access this resource.",
      403,
      "FORBIDDEN",
    );
  }
}

export function requireActiveRole(user: SessionUser, role: AppRoleName): void {
  if (user.account_status !== "active") {
    throw new AppError("Account is not active.", 403, "ACCOUNT_INACTIVE");
  }
  requireRole(user, role);
}

export function requireAnyRole(user: SessionUser, roles: AppRoleName[]): void {
  if (!roles.some((role) => user.roles.includes(role))) {
    throw new AppError(
      "You do not have permission to access this resource.",
      403,
      "FORBIDDEN",
    );
  }
}

export function requireOwnership(
  ownerUserId: string,
  sessionUser: SessionUser,
  allowEventManager = true,
): void {
  if (sessionUser.user_id === ownerUserId) return;
  if (allowEventManager && sessionUser.roles.includes("event_manager")) return;
  throw new AppError(
    "You do not have permission to access this resource.",
    403,
    "FORBIDDEN",
  );
}
