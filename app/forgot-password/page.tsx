import AuthExperience from "@/components/auth-landing/AuthExperience";

export default async function RecoveryPage({
  searchParams,
}: {
  searchParams: Promise<{ link?: string; error?: string }>;
}) {
  const query = await searchParams;
  return (
    <AuthExperience
      initialMode="login"
      initialStep="forgot"
      initialError={
        query.error === "expired"
          ? "This link expired. Request a new email."
          : ""
      }
      smsEnabled={process.env.SMS_RECOVERY_ENABLED === "true"}
    />
  );
}
