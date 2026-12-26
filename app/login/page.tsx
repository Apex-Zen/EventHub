import AuthExperience from "@/components/auth-landing/AuthExperience";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; reset?: string }>;
}) {
  const { error, reset } = await searchParams;
  const initialError =
    error === "google"
      ? "Sign-in didn’t finish. Try again or open a fresh email link in the same browser."
      : error === "account"
        ? "We couldn’t open your EventHub account. Try again or contact support."
        : "";
  return (
    <AuthExperience
      initialMode="login"
      initialNotice={
        reset === "success"
          ? "Password updated. Sign in with your new password."
          : ""
      }
      initialError={initialError}
      smsEnabled={process.env.SMS_RECOVERY_ENABLED === "true"}
    />
  );
}
