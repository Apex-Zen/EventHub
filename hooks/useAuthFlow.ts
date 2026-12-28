"use client";

import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { validateIdentityDocument } from "@/lib/auth";
import type { Role, Mode, Step, ResetMethod, Account } from "@/lib/auth";

type AuthFlowOptions = { initialMode?: Mode; initialRole?: Role; initialShowLanding?: boolean };
type AuthProfile = { role: string; full_name: string; email: string };

async function bootstrapProfile(role?: Role, fullName?: string, phone?: string) {
  const response = await fetch("/api/auth/bootstrap", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role, fullName, phone }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Could not prepare your EventHub profile.");
  return result.user as AuthProfile;
}

function dashboardFor(role: string) {
  if (role === "event_manager") return "/admin/dashboard";
  if (role === "vendor") return "/vendor/dashboard";
  return "/client/dashboard";
}

export function useAuthFlow({ initialMode = "signup", initialRole = "Client", initialShowLanding = true }: AuthFlowOptions = {}) {
  const [showLanding, setShowLanding] = useState(initialShowLanding);
  const [mode, setMode] = useState<Mode>(initialMode);
  const [step, setStep] = useState<Step>("form");
  const [role, setRole] = useState<Role>(initialRole);
  const [fullName, setFullName] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [serviceCategory, setServiceCategory] = useState("");
  const [businessRegistrationNumber, setBusinessRegistrationNumber] = useState("");
  const [nicNumber, setNicNumber] = useState("");
  const [identityDocument, setIdentityDocument] = useState<File | null>(null);
  const [acceptedClientTerms, setAcceptedClientTerms] = useState(false);
  const [acceptedVendorTerms, setAcceptedVendorTerms] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [resetMethod, setResetMethod] = useState<ResetMethod>("email");
  const [resetIdentifier, setResetIdentifier] = useState("");
  const [resetTarget, setResetTarget] = useState("");
  const [resetCodeInput, setResetCodeInput] = useState("");
  const [resetPassword, setResetPassword] = useState("");
  const [confirmResetPassword, setConfirmResetPassword] = useState("");
  const [rememberEmail, setRememberEmail] = useState(false);
  const [activeAccount, setActiveAccount] = useState<Pick<Account, "role" | "fullName" | "email"> | null>(null);
  const [dashboardPath, setDashboardPath] = useState("/client/dashboard");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const recovery = new URLSearchParams(window.location.search).get("type") === "recovery";
    if (recovery) setStep("reset");
    const supabase = createBrowserSupabaseClient();
    void supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user || recovery) return;
      try { completeSignIn(await bootstrapProfile()); } catch { /* Keep the login form available if profile setup needs retry. */ }
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) setActiveAccount(null);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  function resetMessages() { setError(""); setNotice(""); }
  function leaveFlow() { resetMessages(); setBusy(false); }
  function completeSignIn(profile: AuthProfile) {
    const mappedRole = profile.role === "vendor" ? "Vendor" : "Client";
    setDashboardPath(dashboardFor(profile.role));
    setRole(mappedRole);
    setActiveAccount({ role: mappedRole, fullName: profile.full_name, email: profile.email });
    setStep("dashboard");
  }
  function changeRole(next: Role) { setRole(next); resetMessages(); }
  function openGoogle() { setError("Google sign-in is not enabled for this Supabase project yet."); }
  function changeResetMethod(method: ResetMethod) { setResetMethod(method); setResetIdentifier(""); resetMessages(); }
  function requestAnotherCode() { setStep("forgot"); setResetIdentifier(email); resetMessages(); }
  async function returnToLogin() { setMode("login"); setStep("form"); resetMessages(); }

  async function handleForgotPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); resetMessages();
    try {
      if (resetMethod !== "email") throw new Error("Password reset by SMS is not supported. Use your account email.");
      const supabase = createBrowserSupabaseClient();
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(resetIdentifier.trim(), { redirectTo: `${window.location.origin}/login?type=recovery` });
      if (resetError) throw resetError;
      setResetTarget(resetIdentifier.trim()); setNotice("If an account exists for this email, Supabase will send a password reset link."); setStep("form"); setMode("login");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not request a password reset."); }
    finally { setBusy(false); }
  }

  async function handleResetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); resetMessages();
    try {
      if (resetPassword.length < 8 || !/[A-Z]/.test(resetPassword) || !/[a-z]/.test(resetPassword) || !/[0-9]/.test(resetPassword)) throw new Error("Use at least 8 characters with uppercase, lowercase, and a number.");
      if (resetPassword !== confirmResetPassword) throw new Error("The password fields do not match.");
      const { error: updateError } = await createBrowserSupabaseClient().auth.updateUser({ password: resetPassword });
      if (updateError) throw updateError;
      setPassword(""); setResetPassword(""); setConfirmResetPassword(""); setNotice("Your password has been updated. Log in with your new password."); setMode("login"); setStep("form");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not update your password."); }
    finally { setBusy(false); }
  }

  async function verifyEmail() {
    try {
      const profile = await bootstrapProfile();
      completeSignIn(profile);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not finish account setup."); }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); resetMessages();
    try {
      const supabase = createBrowserSupabaseClient();
      if (mode === "signup") {
        const name = role === "Vendor" ? `${firstName.trim()} ${lastName.trim()}` : `${firstName.trim()} ${lastName.trim()}` || fullName.trim();
        if (!name.trim()) throw new Error("Enter your full name.");
        if (!phoneNumber.trim()) throw new Error("Enter your phone number.");
        if (role === "Client" && !acceptedClientTerms) throw new Error("Accept the Terms and Privacy Policy to continue.");
        if (role === "Vendor" && (!acceptedVendorTerms || !serviceCategory || !businessRegistrationNumber.trim() || (!nicNumber.trim() && !identityDocument))) throw new Error("Complete the vendor details and accept the Vendor Terms to continue.");
        if (role === "Vendor" && identityDocument) {
          const documentError = validateIdentityDocument(identityDocument);
          if (documentError) throw new Error(documentError);
        }
        if (password !== confirmPassword || password.length < 8 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) throw new Error("Use at least 8 characters with uppercase, lowercase, and a number. Both password fields must match.");
        const { data, error: signupError } = await supabase.auth.signUp({ email: email.trim().toLowerCase(), password, options: { emailRedirectTo: `${window.location.origin}/auth/callback`, data: { full_name: name.trim(), phone: phoneNumber.trim(), app_role: role === "Vendor" ? "vendor" : "client", service_category: serviceCategory, business_name: name.trim() } } });
        if (signupError) throw signupError;
        if (data.session) {
          const profile = await bootstrapProfile(role, name.trim(), phoneNumber.trim());
          completeSignIn(profile);
        } else {
          setNotice("Check your email to confirm your account. You can log in after confirmation."); setMode("login"); setPassword(""); setConfirmPassword("");
        }
      } else {
        const { error: loginError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (loginError) throw loginError;
        const profile = await bootstrapProfile();
        completeSignIn(profile);
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Authentication failed. Please try again."); }
    finally { setBusy(false); }
  }

  const switchMode = (next: Mode) => { setMode(next); setStep("form"); resetMessages(); };
  const handleLogout = async () => { await createBrowserSupabaseClient().auth.signOut(); setActiveAccount(null); setStep("form"); setMode("login"); };
  const noop = () => {};
  return {
    showLanding, mode, step, role, activeAccount, dashboardPath,
    goHome: () => setShowLanding(true), openAuth: switchMode,
    accountForm: { values: { mode, role, fullName, firstName, lastName, email, phoneNumber, acceptedClientTerms, acceptedVendorTerms, password, confirmPassword, rememberEmail, error, notice, busy }, actions: { openForgotPassword: () => { setStep("forgot"); setResetIdentifier(email); resetMessages(); }, setFullName, setFirstName, setLastName, setEmail, setPhoneNumber, setAcceptedClientTerms, setAcceptedVendorTerms, setPassword, setConfirmPassword, setRememberEmail, changeRole, openGoogle, handleSubmit, switchMode } },
    vendorFields: { values: { firstName, lastName, email, phoneNumber, serviceCategory, businessRegistrationNumber, nicNumber, identityDocument }, actions: { setFirstName, setLastName, setEmail, setPhoneNumber, setServiceCategory, setBusinessRegistrationNumber, setNicNumber, setIdentityDocument, setError, resetMessages } },
    forgotPasswordForm: { values: { resetMethod, resetIdentifier, error }, actions: { setResetIdentifier, changeResetMethod, returnToLogin, handleForgotPassword } },
    resetPasswordForm: { values: { resetTarget, resetCode: "", resetCodeInput, resetPassword, confirmResetPassword, error, notice, busy }, actions: { setResetCodeInput, setResetPassword, setConfirmResetPassword, requestAnotherCode, handleResetPassword } },
    verifyEmailForm: { values: { email, role, error, busy }, actions: { returnToLogin, verifyEmail } },
    handleLogout, logout: handleLogout, switchMode, returnToLogin,
    changeResetMethod, requestAnotherCode, setShowLanding, noop,
  };
}
