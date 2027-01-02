import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabasePublishableKey, getSupabaseUrl } from "@/lib/supabase/env";

/**
 * Server/SSR Supabase client bound to the incoming request cookies.
 * Uses Next.js 16 async cookies() and enforces PostgreSQL RLS policies.
 */
export async function createServerSupabaseClient() {
  if (typeof window !== "undefined") {
    throw new Error(
      "createServerSupabaseClient can only be used on the server.",
    );
  }

  const cookieStore = await cookies();

  return createServerClient(getSupabaseUrl(), getSupabasePublishableKey(), {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Called from a Server Component where setting cookies is not allowed.
        }
      },
    },
  });
}

// Persist only PKCE verifiers. A recovery session must stay in this request.
export async function createRecoveryClient() {
  const jar = await cookies();
  const transient = new Map<string, string>();
  const verifier = (key: string) =>
    /^eventhub-recovery(?:-flows?(-[a-f0-9]+)?)?-code-verifier$/.test(key);
  const options = {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/api/auth",
  };
  return createClient(getSupabaseUrl(), getSupabasePublishableKey(), {
    auth: {
      storageKey: "eventhub-recovery",
      flowType: "pkce",
      persistSession: true,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storage: {
        getItem(key) {
          return (
            (verifier(key) ? jar.get(key)?.value : transient.get(key)) ?? null
          );
        },
        setItem(key, value) {
          if (verifier(key)) jar.set(key, value, { ...options, maxAge: 3600 });
          else transient.set(key, value);
        },
        removeItem(key) {
          if (verifier(key)) jar.set(key, "", { ...options, maxAge: 0 });
          else transient.delete(key);
        },
      },
    },
  });
}
