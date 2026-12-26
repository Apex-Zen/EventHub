"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import AccountForm from "@/components/auth-landing/auth/AccountForm";
import ForgotPasswordForm from "@/components/auth-landing/auth/ForgotPasswordForm";
import GoogleStatus from "@/components/auth-landing/auth/GoogleStatus";
import ResetPasswordForm from "@/components/auth-landing/auth/ResetPasswordForm";
import VendorFields from "@/components/auth-landing/auth/VendorFields";
import VerifyEmailForm from "@/components/auth-landing/auth/VerifyEmailForm";
import AuthHeader from "@/components/auth-landing/AuthHeader";
import { useAuthFlow } from "@/hooks/useAuthFlow";
import type { Mode, Role } from "@/lib/auth";

type Props = {
  initialMode: Mode;
  fromLink?: boolean;
  initialNotice?: string;
  initialRole?: Role;
  googleProfile?: { email: string; name: string };
  initialError?: string;
  initialStep?: "forgot" | "reset";
  smsEnabled?: boolean;
};

export default function AuthExperience({
  initialMode,
  fromLink,
  initialNotice,
  initialRole = "Client",
  googleProfile,
  initialError,
  initialStep,
  smsEnabled,
}: Props) {
  const router = useRouter();
  const flow = useAuthFlow({
    initialMode,
    initialRole,
    fromLink,
    initialNotice,
    googleProfile,
    initialError,
    initialStep,
    smsEnabled,
  });

  useEffect(() => {
    if (flow.step !== "form") return;
    const route = flow.mode === "login" ? "/login" : "/signup";
    if (window.location.pathname !== route)
      router.replace(
        route +
          (flow.accountForm.values.notice && flow.mode === "login"
            ? "?reset=success"
            : ""),
        { scroll: false },
      );
  }, [flow.mode, flow.step, router, flow.accountForm.values.notice]);

  const isSignup = flow.mode === "signup";
  const isLogin = flow.mode === "login" && flow.step === "form";
  const isRecovery = flow.step === "forgot" || flow.step === "reset";
  const introKind =
    flow.step === "verify"
      ? "verify"
      : flow.mode === "login" || flow.step !== "form"
        ? "login"
        : flow.role === "Vendor"
          ? "vendor"
          : "client";

  return (
    <main
      className={`auth-page${isSignup ? " auth-page-signup" : ""}${isLogin ? " auth-page-login" : ""}${isRecovery ? " auth-page-recovery" : ""}`}
    >
      <AuthHeader onHome={() => router.push("/")} brandVariant="landing">
        {googleProfile ? (
          <GoogleStatus email={googleProfile.email} />
        ) : isSignup ? (
          <div className="auth-topbar-prompt">
            <span>Already have an account?</span>
            <button type="button" onClick={() => flow.switchMode("login")}>
              Log in
            </button>
          </div>
        ) : (
          <div className="auth-topbar-prompt">
            <span>New to EventHub?</span>
            <button type="button" onClick={() => flow.switchMode("signup")}>
              Create an account
            </button>
          </div>
        )}
      </AuthHeader>

      <section
        className={`auth-shell${isRecovery ? " auth-shell-recovery" : ""}${isSignup ? " auth-shell-signup" : ""}${isLogin ? " auth-shell-login" : ""}`}
        aria-label="EventHub account access"
      >
        <aside className={`intro-panel intro-panel-${introKind}`}>
          <div className="intro-orb intro-orb-one" />
          <div className="intro-orb intro-orb-two" />
          <div className="intro-content">
            <span className="intro-kicker">
              <span className="kicker-dot" /> EVENTHUB · MADE FOR GATHERINGS
            </span>
            <h1>
              {flow.step === "verify" ? (
                <>
                  One last
                  <br />
                  <em>step.</em>
                </>
              ) : flow.step === "forgot" ? (
                <>
                  A fresh start
                  <br />
                  <em>is one step away.</em>
                </>
              ) : flow.step === "reset" ? (
                <>
                  Choose a new
                  <br />
                  <em>password.</em>
                </>
              ) : flow.mode === "login" ? (
                <>
                  Welcome
                  <br />
                  <em>back.</em>
                </>
              ) : flow.role === "Vendor" ? (
                <>
                  Get booked for
                  <br />
                  <em>the dates you are free.</em>
                </>
              ) : (
                <>
                  Your event, planned with
                  <br />
                  <em>vendors you can trust.</em>
                </>
              )}
            </h1>
            <p className="intro-copy">
              {flow.step === "verify"
                ? "Check your inbox to finish setting up your account."
                : flow.step === "forgot" || flow.step === "reset"
                  ? "Set a new password for your EventHub account."
                  : flow.mode === "login"
                    ? "Continue with Google or enter your email and password."
                    : flow.role === "Client"
                      ? "From the first idea to the final detail, plan a celebration that feels like yours."
                      : "Set up an account for your event service business."}
            </p>
            <div className="intro-rule" />
            <p className="intro-caption">
              A place for every part of the celebration.
            </p>
          </div>
          <div className="intro-footer">
            <span className="footer-spark" aria-hidden="true">
              ✳
            </span>
            <span>From first idea to final guest.</span>
          </div>
        </aside>

        <section className="form-panel">
          <div className="form-content">
            {flow.step === "forgot" ? (
              <ForgotPasswordForm {...flow.forgotPasswordForm} />
            ) : flow.step === "reset" ? (
              <ResetPasswordForm {...flow.resetPasswordForm} />
            ) : flow.step === "verify" ? (
              <VerifyEmailForm {...flow.verifyEmailForm} />
            ) : (
              <AccountForm
                {...flow.accountForm}
                googleEmail={googleProfile?.email}
                vendorFields={
                  <VendorFields
                    {...flow.vendorFields}
                    hideEmail={!!googleProfile}
                  />
                }
              />
            )}
          </div>
        </section>
      </section>
      <footer className="page-footer">
        <span>© 2026 EventHub</span>
        <span>Made for moments that matter</span>
      </footer>
    </main>
  );
}
