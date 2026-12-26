import AuthExperience from "@/components/auth-landing/AuthExperience";
import type { Role } from "@/lib/auth";

type SignupPageProps = {
  searchParams: Promise<{ role?: string | string[] }>;
};

export default async function SignupPage({ searchParams }: SignupPageProps) {
  const { role } = await searchParams;
  const initialRole: Role = role === "Vendor" ? "Vendor" : "Client";

  return <AuthExperience initialMode="signup" initialRole={initialRole} />;
}
