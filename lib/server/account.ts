import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { requireAuth, getSessionUser, type SessionUser } from "./auth";
import { AppError } from "./errors";
import { apiOk, handleApiError } from "./response";
import {
  parseJsonBody,
  requireEmail,
  requireNonEmptyString,
} from "./validation";
import { enroll } from "./enrollment";

type Body = Record<string, unknown>;
type Client = Awaited<ReturnType<typeof createServerSupabaseClient>>;
const site = () =>
  new URL(process.env.APP_ORIGIN || "http://localhost:3000").origin;

export function endpoint(
  handler: (client: Client, body: Body) => Promise<Response>,
) {
  return async (request: Request) => {
    try {
      let body: Body = {};
      if (request.method !== "GET") {
        const origin = request.headers.get("origin");
        if (origin && origin !== site())
          throw new AppError("Invalid origin.", 403, "FORBIDDEN");
        if (
          request.headers.get("content-type")?.split(";")[0]?.trim() !==
          "application/json"
        )
          throw new AppError("Expected JSON.", 415, "INVALID_JSON");
        if (Number(request.headers.get("content-length")) > 7_100_000)
          throw new AppError("Request too large.", 413, "VALIDATION_ERROR");
        body = await parseJsonBody(request);
      }
      const result = await handler(await createServerSupabaseClient(), body);
      result.headers.set("Cache-Control", "private, no-store");
      return result;
    } catch (error) {
      return handleApiError(error);
    }
  };
}

function password(body: Body, creating = true) {
  const value = body.password;
  if (
    typeof value !== "string" ||
    !value ||
    value.length > 256 ||
    (creating &&
      (value.length < 8 ||
        !/[A-Z]/.test(value) ||
        !/[a-z]/.test(value) ||
        !/\d/.test(value) ||
        (body.confirmPassword !== undefined && body.confirmPassword !== value)))
  )
    throw new AppError(
      "Check password and confirmation. Use 8–256 characters with uppercase, lowercase and a digit.",
      400,
      "VALIDATION_ERROR",
    );
  return value;
}

function code(body: Body) {
  const token = requireNonEmptyString(body.code, "code", 10);
  if (!/^\d{6,10}$/.test(token))
    throw new AppError("Invalid email code.", 400, "VALIDATION_ERROR");
  return token;
}

function check(error: { status?: number } | null, message: string) {
  if (!error) return;
  if (error.status === 429)
    throw new AppError(
      "Too many attempts. Please try later.",
      429,
      "BAD_REQUEST",
    );
  if (!error.status || error.status >= 500)
    throw new AppError("Authentication service unavailable.", 503);
  throw new AppError(message, 400, "BAD_REQUEST");
}

function destination(user: SessionUser) {
  if (user.account_status !== "active")
    throw new AppError("Account is inactive.", 403, "ACCOUNT_INACTIVE");
  if (user.roles.includes("client") && user.client_id)
    return "/client/dashboard";
  if (user.roles.includes("vendor") && user.vendor_id)
    return "/vendor/dashboard";
  throw new AppError("Client or vendor account required.", 403, "FORBIDDEN");
}

async function signedIn(client: Client) {
  const user = await getSessionUser();
  if (!user) return { needsProfile: true, redirectTo: "/signup?onboarding=1" };
  try {
    return { needsProfile: false, user, redirectTo: destination(user) };
  } catch (error) {
    await client.auth.signOut({ scope: "local" });
    throw error;
  }
}

// Never persist unverified sign-up data in public auth metadata.
export const signup = endpoint(async ({ auth }, body) => {
  const { data, error } = await auth.signUp({
    email: requireEmail(body.email),
    password: password(body),
  });
  check(error, "Unable to register. Check your email and password.");
  return apiOk({ needsVerification: !data.session, needsProfile: true }, 202);
});

export const verify = endpoint(async (client, body) => {
  const { data, error } = await client.auth.verifyOtp({
    email: requireEmail(body.email),
    token: code(body),
    type: "signup",
  });
  check(error, "Incorrect or expired code.");
  if (data.user?.email_confirmed_at && body.role)
    await enroll(data.user.id, body);
  return apiOk(await signedIn(client));
});

export const resend = endpoint(async ({ auth }, body) => {
  const { error } = await auth.resend({
    type: "signup",
    email: requireEmail(body.email),
  });
  check(error, "Unable to resend the code.");
  return apiOk({ requested: true }, 202);
});

export const onboard = endpoint(async (client, body) => {
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user?.email_confirmed_at)
    throw new AppError("Verified sign-in required.", 401, "UNAUTHENTICATED");
  await enroll(user.id, body);
  return apiOk(await signedIn(client));
});

export const login = endpoint(async (client, body) => {
  const identifier = requireNonEmptyString(
    body.identifier ?? body.email,
    "email or username",
  ).toLowerCase();
  let email = identifier;
  if (!identifier.includes("@")) {
    if (!/^[a-z0-9._-]{3,24}$/.test(identifier))
      throw new AppError("Invalid username.", 400, "VALIDATION_ERROR");
    const { data, error } = await createAdminSupabaseClient().rpc(
      "account_login_email",
      { p_username: identifier },
    );
    if (error) throw new AppError("Unable to resolve account.");
    if (!data)
      throw new AppError(
        "Invalid credentials or unverified email.",
        401,
        "UNAUTHENTICATED",
      );
    email = data;
  }
  const { error } = await client.auth.signInWithPassword({
    email: requireEmail(email),
    password: password(body, false),
  });
  if (error && [400, 401, 403].includes(error.status ?? 0))
    throw new AppError(
      "Invalid credentials or unverified email.",
      401,
      "UNAUTHENTICATED",
    );
  check(error, "Unable to sign in.");
  return apiOk(await signedIn(client));
});

export const me = endpoint(async () => {
  const user = await requireAuth();
  return apiOk({ user, redirectTo: destination(user) });
});

export const logout = endpoint(async ({ auth }) => {
  const { error } = await auth.signOut({ scope: "local" });
  check(error, "Unable to sign out.");
  return apiOk({ signedOut: true });
});

export const forgot = endpoint(async ({ auth }, body) => {
  const { error } = await auth.resetPasswordForEmail(requireEmail(body.email));
  if (error && (error.status === 429 || (error.status ?? 500) >= 500))
    check(error, "Unable to send email.");
  return apiOk({ requested: true }, 202);
});

export const reset = endpoint(async ({ auth }, body) => {
  const next = password(body);
  const { error } = await auth.verifyOtp({
    email: requireEmail(body.email),
    token: code(body),
    type: "recovery",
  });
  check(error, "Incorrect or expired recovery code.");
  try {
    const updated = await auth.updateUser({ password: next });
    check(updated.error, "Password could not be changed.");
  } finally {
    const result = await auth.signOut({ scope: "global" });
    check(result.error, "Sign out failed.");
  }
  return apiOk({ passwordUpdated: true });
});

export const google = endpoint(async ({ auth }) => {
  const { data, error } = await auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: site() + "/api/auth/callback",
      skipBrowserRedirect: true,
    },
  });
  check(error, "Google sign-in is unavailable.");
  if (!data.url) throw new AppError("Google sign-in is unavailable.", 503);
  return NextResponse.redirect(data.url, 303);
});

export async function callback(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const redirect = (path: string) =>
    NextResponse.redirect(site() + path, {
      status: 303,
      headers: {
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    });
  if (!code || url.searchParams.has("error"))
    return redirect("/login?error=google");
  try {
    const client = await createServerSupabaseClient();
    const { error } = await client.auth.exchangeCodeForSession(code);
    if (error) return redirect("/login?error=google");
    return redirect((await signedIn(client)).redirectTo);
  } catch {
    return redirect("/login?error=account");
  }
}
