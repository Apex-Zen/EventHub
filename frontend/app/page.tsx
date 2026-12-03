"use client";
import VendorFields from "../component/auth/VendorFields";
import Link from "next/link";
import LandingPage from "../component/LandingPage";
import AuthHeader from "../component/AuthHeader";
import { useAuthFlow } from "../hooks/useAuthFlow";
import { getRoleMessage } from "../lib/auth";
import GoogleStatus from "../component/auth/GoogleStatus";
import ForgotPasswordForm from "../component/auth/ForgotPasswordForm";
import ResetPasswordForm from "../component/auth/ResetPasswordForm";
import VerifyEmailForm from "../component/auth/VerifyEmailForm";
import AccountForm from "../component/auth/AccountForm";
export default function Home() {
 const flow = useAuthFlow();
 const { showLanding, mode, step, role, activeAccount, switchMode, signOut, goHome, openAuth } = flow;
  const isRecovery = step === "forgot" || step === "reset" || step === "google";
  const isSignup = mode === "signup" && step === "form";
  const isLogin = mode === "login" && step === "form";
  if (step === "dashboard" && activeAccount) {
    return (
      <main className="auth-page">
        <AuthHeader onHome={goHome}>
          <div className="topbar-links">
            <Link className="back-home-link" href="/" onClick={goHome}>← Back to home</Link>
            <button className="text-button" type="button" onClick={signOut}>Sign out</button>
          </div>
        </AuthHeader>
        <section className="welcome-card" aria-labelledby="welcome-title">
          <div className="success-icon" aria-hidden="true">✓</div>
          <p className="eyebrow">{activeAccount.role.toUpperCase()} ACCOUNT · SAVED IN THIS BROWSER</p>
          <h1 id="welcome-title">Welcome, {activeAccount.fullName || activeAccount.email}.</h1>
          <p className="welcome-copy">{getRoleMessage(activeAccount.role)}</p>
          <div className="verified-label"><span aria-hidden="true">✓</span> Account set up</div>
        </section>
      </main>
    );
  }

  if (showLanding) {
    return <LandingPage onAuth={openAuth} />;
  }

  return (
    <main className={`auth-page${isSignup ? " auth-page-signup" : ""}${isLogin ? " auth-page-login" : ""}${isRecovery ? " auth-page-recovery" : ""}`}>
      <AuthHeader onHome={goHome} brandVariant={isSignup || isLogin || isRecovery ? "landing" : "auth"}>
        {isSignup ? (
          <div className="auth-topbar-prompt">
            <span>Already have an account?</span>
            <button type="button" onClick={() => switchMode("login")}>Log in</button>
          </div>
        ) : mode === "login" || step !== "form" ? (
          <div className="auth-topbar-prompt">
            <span>New to EventHub?</span>
            <button type="button" onClick={() => switchMode("signup")}>Create an account</button>
          </div>
        ) : (
          <Link className="back-home-link" href="/" onClick={goHome}>← Back to home</Link>
        )}
      </AuthHeader>

      <section className={`auth-shell${isRecovery ? " auth-shell-recovery" : ""}${isSignup ? " auth-shell-signup" : ""}${isLogin ? " auth-shell-login" : ""}`} aria-label="EventHub account access">
        <aside className={`intro-panel intro-panel-${step === "verify" ? "verify" : mode === "login" || step !== "form" ? "login" : role === "Vendor" ? "vendor" : "client"}`}>
          <div className="intro-orb intro-orb-one" />
          <div className="intro-orb intro-orb-two" />
          <div className="intro-content">
            <span className="intro-kicker"><span className="kicker-dot" /> EVENTHUB · MADE FOR GATHERINGS</span>
            <h1>
              {step === "verify" ? <>One last<br /><em>step.</em></> : step === "forgot" ? <>A fresh start<br /><em>is one step away.</em></> : step === "reset" ? <>Choose a new<br /><em>password.</em></> : step === "google" ? <>Gather well.<br /><em>We’ll get you there.</em></> : mode === "login" ? <>Welcome<br /><em>back.</em></> : role === "Vendor" ? <>Get booked for<br /><em>the dates you are free.</em></> : <>Your event, planned with<br /><em>vendors you can trust.</em></>}
            </h1>
            <p className="intro-copy">
              {step === "verify" ? "Enter the 6-digit code sent to your email to finish setting up your account." : step === "forgot" || step === "reset" ? "Set a new password for an account saved in this browser." : step === "google" ? "Google sign-in is unavailable. Use your email and password instead." : mode === "login" ? "Sign in to an account saved in this browser." : role === "Client" ? "From the first idea to the final detail, plan a celebration that feels like yours." : getRoleMessage(role)}
            </p>
            <div className="intro-rule" />
            <p className="intro-caption">A place for every part of the celebration.</p>
          </div>
          <div className="intro-footer">
            <span className="footer-spark" aria-hidden="true">✳</span>
            <span>From first idea to final guest.</span>
          </div>
        </aside>

        <section className="form-panel">
          <div className="form-content">
            {step === "google" ? (
              <GoogleStatus actions={{ goHome: flow.goHome, returnToLogin: flow.returnToLogin }} />
            ) : step === "forgot" ? (
              <ForgotPasswordForm {...flow.forgotPasswordForm} />
            ) : step === "reset" ? (
              <ResetPasswordForm {...flow.resetPasswordForm} />
            ) : step === "verify" ? (
              <VerifyEmailForm {...flow.verifyEmailForm} />
            ) : (
              <AccountForm {...flow.accountForm} vendorFields={<VendorFields {...flow.vendorFields} />} />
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

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="detail-row">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

export default function Home() {
  return <GateScannerPage />;
}
