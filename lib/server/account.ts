import { cookies } from "next/headers";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { NextResponse } from "next/server";
import {
  createServerSupabaseClient,
  createRecoveryClient,
} from "@/lib/supabase/server";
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
  createClient: () => Promise<Client> = createServerSupabaseClient,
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
      const result = await handler(await createClient(), body);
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
    throw new AppError("Invalid verification code.", 400, "VALIDATION_ERROR");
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
  if (user.roles.includes("event_manager")) return "/admin/dashboard";
  throw new AppError("A supported account role is required.", 403, "FORBIDDEN");
}

async function signedIn(client: Client) {
  const user = await getSessionUser(client);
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
    options: { emailRedirectTo: site() + "/api/auth/callback" },
    email: requireEmail(body.email),
    password: password(body),
  });
  check(error, "Unable to register. Check your email and password.");
  const response = apiOk(
    { needsVerification: !data.session, needsProfile: true },
    202,
  );
  response.headers.append(
    "Set-Cookie",
    "eventhub_join=" +
      (body.role === "Vendor" ? "Vendor" : "Client") +
      "; Path=/signup; Max-Age=3600; HttpOnly; SameSite=Lax",
  );
  return response;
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
    options: { emailRedirectTo: site() + "/api/auth/callback" },
    type: "signup",
    email: requireEmail(body.email),
  });
  check(error, "Unable to resend the verification email.");
  return apiOk({ requested: true }, 202);
});

export const onboard = endpoint(async (client, body) => {
  const {
    data: { user },
  } = await client.auth.getUser();
  if (!user?.email_confirmed_at)
    throw new AppError("Verified sign-in required.", 401, "UNAUTHENTICATED");
  if (body.expectedEmail && user.email !== body.expectedEmail)
    throw new AppError(
      "Your signed-in account changed. Please refresh.",
      409,
      "CONFLICT",
    );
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
  if (error?.code === "email_not_confirmed" && identifier.includes("@"))
    return apiOk({ needsVerification: true }, 202);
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

function recoveryTarget(body: Body) {
  if (body.method === "sms") {
    if (process.env.SMS_RECOVERY_ENABLED !== "true")
      throw new AppError(
        "Use email recovery. SMS is not enabled.",
        400,
        "BAD_REQUEST",
      );
    const phone = requireNonEmptyString(body.phone, "phone", 30).replace(
      /[ ()-]/g,
      "",
    );
    if (!/^\+[1-9]\d{7,14}$/.test(phone))
      throw new AppError(
        "Include your country code, e.g. +94771234567.",
        400,
        "VALIDATION_ERROR",
      );
    return { method: "sms" as const, phone };
  }
  if (body.method !== undefined && body.method !== "email")
    throw new AppError("Invalid recovery method.", 400, "VALIDATION_ERROR");
  return { method: "email" as const, email: requireEmail(body.email) };
}

export const forgot = endpoint(async ({ auth }, body) => {
  const target = recoveryTarget(body);
  const { error } =
    target.method === "sms"
      ? await auth.signInWithOtp({
          phone: target.phone,
          options: { shouldCreateUser: false },
        })
      : await auth.resetPasswordForEmail(target.email, {
          redirectTo: site() + "/api/auth/recovery",
        });
  // Keep unknown and registered contacts indistinguishable.
  if (error && (error.status === 429 || (error.status ?? 500) >= 500))
    check(error, "Unable to send a recovery code.");
  return apiOk({ requested: true }, 202);
}, createRecoveryClient);

export const reset = endpoint(async ({ auth }, body) => {
  const next = password(body);
  const target =
    body.fromLink === true ? { method: "link" as const } : recoveryTarget(body);
  if (target.method === "link") {
    const jar = await cookies();
    const resetToken = jar.get("eventhub_reset")?.value;
    if (resetToken === "session") {
      jar.set("eventhub_reset", "", { ...resetCookieOptions, maxAge: 0 });
      const sessionClient = await createServerSupabaseClient();
      const {
        data: { user },
        error,
      } = await sessionClient.auth.getUser();
      if (error || !user)
        throw new AppError(
          "No verified recovery session.",
          401,
          "UNAUTHENTICATED",
        );
      try {
        const updated = await sessionClient.auth.updateUser({ password: next });
        check(
          updated.error,
          "Password could not be changed. Request a fresh code and try a different password.",
        );
      } finally {
        const result = await sessionClient.auth.signOut({ scope: "global" });
        check(result.error, "Sign out failed.");
      }
      return apiOk({ passwordUpdated: true });
    }
    if (!resetToken) {
      throw new AppError(
        "Open a fresh reset link in the browser that requested it.",
        401,
        "UNAUTHENTICATED",
      );
    }
  }
  const verify = async () => {
    if (target.method === "link") {
      const jar = await cookies();
      const raw = jar.get("eventhub_reset")?.value;
      jar.set("eventhub_reset", "", { ...resetCookieOptions, maxAge: 0 });
      const [authorization, flowId] = raw?.split(".") ?? [];
      if (
        !authorization ||
        !validCode.test(authorization) ||
        (flowId && !validCode.test(flowId))
      )
        throw new AppError(
          "Open a fresh reset link in the browser that requested it.",
          400,
          "VALIDATION_ERROR",
        );
      return auth.exchangeCodeForSession(authorization, {
        flowId: flowId || undefined,
      });
    }
    const token = code(body);
    return auth.verifyOtp(
      target.method === "sms"
        ? { phone: target.phone, token, type: "sms" }
        : { email: target.email, token, type: "recovery" },
    );
  };
  const { data, error } = await verify();
  check(
    error,
    "Incorrect or expired code. Request a new email or code and use the same browser.",
  );
  if (!data.user || !data.session)
    throw new AppError("No verified recovery session.", 401, "UNAUTHENTICATED");
  try {
    if (
      target.method === "sms" &&
      (!data.user.phone_confirmed_at ||
        data.user.phone?.replace(/^\+/, "") !== target.phone.slice(1))
    )
      throw new AppError("Verified phone required.", 403, "FORBIDDEN");
    const updated = await auth.updateUser({ password: next });
    check(
      updated.error,
      "Password could not be changed. Request a fresh code and try a different password.",
    );
  } finally {
    const result = await auth.signOut({ scope: "global" });
    check(result.error, "Sign out failed.");
  }
  return apiOk({ passwordUpdated: true });
}, createRecoveryClient);

export const google = endpoint(async ({ auth }) => {
  const { data, error } = await auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: site() + "/api/auth/callback",
      skipBrowserRedirect: true,
      queryParams: { prompt: "select_account" },
    },
  });
  check(error, "Google sign-in is unavailable.");
  if (!data.url) throw new AppError("Google sign-in is unavailable.", 503);
  return NextResponse.redirect(data.url, 303);
});

export async function callback(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const recoveryLink = url.searchParams.get("type") === "recovery";
  const redirect = (path: string) =>
    NextResponse.redirect(site() + path, {
      status: 303,
      headers: {
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    });
  if (!code || url.searchParams.has("error"))
    return redirect(
      recoveryLink ? "/forgot-password?error=expired" : "/login?error=google",
    );
  try {
    const client = await createServerSupabaseClient();
    let passwordRecovery = recoveryLink;
    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") passwordRecovery = true;
    });
    const { error } = await client.auth.exchangeCodeForSession(code, {
      flowId: url.searchParams.get("sb_flow_id") || undefined,
    });
    subscription.unsubscribe();
    if (error)
      return redirect(
        recoveryLink ? "/forgot-password?error=expired" : "/login?error=google",
      );
    if (passwordRecovery) {
      const response = redirect("/reset-password?link=1");
      response.cookies.set("eventhub_reset", "session", {
        ...resetCookieOptions,
        maxAge: 600,
      });
      return response;
    }
    return redirect((await signedIn(client)).redirectTo);
  } catch {
    return redirect(
      recoveryLink ? "/forgot-password?error=expired" : "/login?error=account",
    );
  }
}

const validCode = /^[A-Za-z0-9_-]{1,256}$/;
const resetCookieOptions = {
  path: "/api/auth/reset",
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
};
export function recovery(request: Request) {
  const params = new URL(request.url).searchParams;
  const authorization = params.get("code");
  const flow = params.get("sb_flow_id");
  const valid =
    authorization &&
    validCode.test(authorization) &&
    (!flow || validCode.test(flow)) &&
    !params.has("error");
  const response = NextResponse.redirect(
    site() +
      (valid ? "/reset-password?link=1" : "/forgot-password?error=expired"),
    {
      status: 303,
      headers: {
        "Cache-Control": "private, no-store",
        "Referrer-Policy": "no-referrer",
      },
    },
  );
  response.cookies.set(
    "eventhub_reset",
    valid ? authorization + "." + (flow ?? "") : "",
    { ...resetCookieOptions, maxAge: valid ? 600 : 0 },
  );
  return response;
}
