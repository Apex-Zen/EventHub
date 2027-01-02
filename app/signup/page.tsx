import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import AuthExperience from "@/components/auth-landing/AuthExperience";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/server/auth";

type SignupPageProps = {
  searchParams: Promise<{ role?: string; onboarding?: string }>;
};

export default async function SignupPage({ searchParams }: SignupPageProps) {
  const { role, onboarding } = await searchParams;
  const initialRole = role === "Vendor" ? "Vendor" : "Client";
  if (onboarding !== "1") return <AuthExperience initialMode="signup" initialRole={initialRole} />;

  const client = await createServerSupabaseClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user?.email_confirmed_at || !user.email)
    redirect("/login");
  const account = await getSessionUser();
  if (account) {
    if (account.account_status !== "active") redirect("/login?error=account");
    if (account.staff_id && account.staff_status==="active" && account.roles.includes("office_staff")) redirect("/staff/dashboard");
    if (account.client_id && account.roles.includes("client")) redirect("/client/dashboard");
    if (account.vendor_id && account.roles.includes("vendor")) redirect("/vendor/dashboard");
    redirect("/login?error=account");
  }
  const selected = (await cookies()).get("eventhub_join")?.value;
  const name = user.user_metadata.full_name;
  return <AuthExperience initialMode="signup" initialRole={selected === "Vendor" ? "Vendor" : initialRole}
    googleProfile={{ email: user.email, name: typeof name === "string" ? name : "" }} />;
}
