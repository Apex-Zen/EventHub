"use client";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import {
  Role,
  Mode,
  Step,
  ResetMethod,
  passwordsMatch,
  validateIdentityDocument,
} from "../lib/auth";

async function encodeIdentityDocument(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return window.btoa(binary);
}

async function accountRequest(action: string, body: object) {
  const response = await fetch("/api/auth/" + action, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => null);
  if (!result) throw new Error("Unable to reach EventHub. Try again.");
  if (!response.ok)
    throw new Error(result.error?.message || "Please try again.");
  return result.data;
}

function navigateAccount(target: string) {
  if (
    ![
      "/client/dashboard",
      "/vendor/dashboard",
      "/admin/dashboard",
      "/signup?onboarding=1",
    ].includes(target)
  )
    throw new Error("Please sign in again to open your dashboard.");
  window.location.replace(target);
}

type AuthFlowOptions = {
  fromLink?: boolean;
  initialNotice?: string;
  initialStep?: "forgot" | "reset";
  smsEnabled?: boolean;
  googleProfile?: { email: string; name: string };
  initialError?: string;
  initialMode?: Mode;
  initialRole?: Role;
};

export function useAuthFlow({
  fromLink = false,
  initialNotice = "",
  initialStep,
  smsEnabled = false,
  initialMode = "signup",
  initialRole = "Client",
  googleProfile,
  initialError = "",
}: AuthFlowOptions = {}) {
  const operation = useRef(0);
  const pending = useRef(false);
  useEffect(
    () => () => {
      operation.current += 1;
      pending.current = false;
    },
    [],
  );
  const [mode, setMode] = useState<Mode>(initialMode);
  const [step, setStep] = useState<Step>(initialStep ?? "form");
  const [role, setRole] = useState<Role>(initialRole);
  const [fullName, setFullName] = useState("");
  const [given, ...family] = (googleProfile?.name ?? "").trim().split(/\s+/);
  const [firstName, setFirstName] = useState(given ?? "");
  const [lastName, setLastName] = useState(family.join(" "));
  const [email, setEmail] = useState(googleProfile?.email ?? "");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [serviceCategory, setServiceCategory] = useState("");
  const [businessRegistrationNumber, setBusinessRegistrationNumber] =
    useState("");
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
  const [error, setError] = useState(initialError);
  const [notice, setNotice] = useState(initialNotice);
  const [busy, setBusy] = useState(false);
  const [retryDelay, setRetryDelay] = useState(0);
  useEffect(() => {
    if (!retryDelay) return;
    const timer = window.setTimeout(() => setRetryDelay((n) => n - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [retryDelay]);
  const [remaining, setRemaining] = useState(0);
  const [linkActive, setLinkActive] = useState(fromLink);
  useEffect(() => {
    if (initialStep !== "reset" || fromLink) return;
    const supabase = createBrowserSupabaseClient();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (event !== "PASSWORD_RECOVERY" || !session) return;
      setLinkActive(true);
      setEmail(session.user.email ?? "");
    });
    return () => subscription.unsubscribe();
  }, [fromLink, initialStep]);
  useEffect(() => {
    if (remaining <= 0) return;
    const timer = window.setTimeout(() => setRemaining((n) => n - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [remaining]);
  async function resend() {
    if (remaining > 0) return;
    const id = startOperation();
    if (id === null) return;
    try {
      await accountRequest("resend", { email });
      if (id === operation.current) {
        setRemaining(60);
        setNotice("Check your inbox for the latest email.");
      }
    } catch (e) {
      if (id === operation.current)
        setError(e instanceof Error ? e.message : "Please try again.");
    } finally {
      finishOperation(id);
    }
  }
  useEffect(() => {
    if (initialMode !== "login" || initialStep) return;
    const frame = window.requestAnimationFrame(() => {
      try {
        const saved = window.localStorage.getItem("eventhub.remembered-email");
        if (saved) {
          setEmail((current) => current || saved);
          setRememberEmail(true);
        }
      } catch {
        /* Browser storage is optional for authentication. */
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [initialMode, initialStep]);
  function resetMessages() {
    setError("");
    setNotice("");
  }
  function clearSensitiveFields() {
    setLinkActive(false);
    setPassword("");
    setConfirmPassword("");
    setResetPassword("");
    setConfirmResetPassword("");
    setResetCodeInput("");
    setResetTarget("");
    setIdentityDocument(null);
    setNicNumber("");
    setAcceptedClientTerms(false);
    setAcceptedVendorTerms(false);
  }
  function leaveFlow() {
    operation.current += 1;
    pending.current = false;
    setBusy(false);
    clearSensitiveFields();
    resetMessages();
  }
  function startOperation() {
    if (pending.current) return null;
    pending.current = true;
    setBusy(true);
    resetMessages();
    return ++operation.current;
  }
  function finishOperation(id: number) {
    if (operation.current === id) {
      pending.current = false;
      setBusy(false);
    }
  }
  function changeRole(nextRole: Role) {
    leaveFlow();
    setRole(nextRole);
  }
  function openGoogle() {
    leaveFlow();
    window.location.assign(
      mode === "signup" && role === "Vendor"
        ? "/api/auth/google?role=Vendor"
        : "/api/auth/google",
    );
  }
  function changeResetMethod(method: ResetMethod) {
    if (pending.current) return;
    resetMessages();
    setResetMethod(method);
    setResetIdentifier("");
  }
  function requestAnotherCode() {
    leaveFlow();
    setResetIdentifier(resetTarget || resetIdentifier || email);
    setStep("forgot");
  }
  async function enrollProfile(id: number) {
    const vendorProfile =
      role === "Vendor"
        ? {
            serviceCategory,
            businessRegistrationNumber,
            nicNumber,
            identityDocument: identityDocument
              ? { dataBase64: await encodeIdentityDocument(identityDocument) }
              : undefined,
          }
        : undefined;
    if (id !== operation.current) return;
    const data = await accountRequest("onboard", {
      role,
      firstName,
      lastName,
      phoneNumber,
      acceptedClientTerms,
      acceptedVendorTerms,
      vendorProfile,
      expectedEmail: googleProfile?.email ?? email.trim().toLowerCase(),
    });
    if (id === operation.current) navigateAccount(data.redirectTo);
  }
  async function verifyEmail(code: string) {
    const operationId = startOperation();
    if (operationId === null) return;
    try {
      const data = await accountRequest("verify", { email, code });
      if (operation.current !== operationId) return;
      if (mode === "login" || !data.needsProfile)
        return navigateAccount(data.redirectTo);
      try {
        await enrollProfile(operationId);
      } catch {
        if (operation.current === operationId)
          window.location.replace("/signup?onboarding=1&role=" + role);
      }
      return;
    } catch (cause) {
      if (operation.current === operationId)
        setError(
          cause instanceof Error
            ? cause.message
            : "Verification failed. Please try again.",
        );
    } finally {
      finishOperation(operationId);
    }
  }
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const operationId = startOperation();
    if (operationId === null) return;
    try {
      if (mode === "signup") {
        const normalizedEmail = email.trim().toLowerCase();
        const clientFullName =
          [firstName.trim(), lastName.trim()].filter(Boolean).join(" ") ||
          fullName.trim();
        if (role === "Client" && !clientFullName)
          throw new Error("Enter your full name.");
        if (role === "Client" && !phoneNumber.trim())
          throw new Error("Enter your phone number.");
        if (role === "Client" && !acceptedClientTerms)
          throw new Error("Accept the Terms and Privacy Policy to continue.");
        if (role === "Vendor") {
          if (!firstName.trim() || !lastName.trim() || !phoneNumber.trim()) {
            throw new Error("Complete your name and phone number to continue.");
          }
          if (!serviceCategory) {
            throw new Error("Choose a service category to continue.");
          }
          if (!businessRegistrationNumber.trim()) {
            throw new Error("Enter your Business Registration Number (BRN).");
          }
          if (!nicNumber.trim() && !identityDocument) {
            throw new Error(
              "Enter your NIC number or upload your NIC or passport.",
            );
          }
          if (identityDocument) {
            const documentError = validateIdentityDocument(identityDocument);
            if (documentError) throw new Error(documentError);
          }
          if (!acceptedVendorTerms) {
            throw new Error(
              "Accept the Vendor Terms and 5–10% payout commission to continue.",
            );
          }
        }
        if (googleProfile) return await enrollProfile(operationId);
        if (!passwordsMatch(password, confirmPassword))
          throw new Error("Check password strength and confirmation.");
        const data = await accountRequest("signup", {
          email: normalizedEmail,
          role,
          password,
          confirmPassword,
        });
        if (operation.current !== operationId) return;
        setPassword("");
        setConfirmPassword("");
        if (data.needsVerification) {
          setEmail(normalizedEmail);
          setRemaining(60);
          setStep("verify");
        } else await enrollProfile(operationId);
        return;
      }
      const identifier = email.trim().toLowerCase();
      const data = await accountRequest("login", { identifier, password });
      if (operation.current !== operationId) return;
      if (data.needsVerification) {
        setEmail(identifier);
        setPassword("");
        setStep("verify");
        setNotice(
          "Confirm your email before signing in. You can request another email below.",
        );
        return;
      }
      try {
        if (rememberEmail && identifier.includes("@"))
          window.localStorage.setItem("eventhub.remembered-email", identifier);
        else window.localStorage.removeItem("eventhub.remembered-email");
      } catch {
        /* A blocked preference must not prevent login. */
      }
      return navigateAccount(data.redirectTo);
    } catch (cause) {
      if (operation.current === operationId)
        setError(
          cause instanceof Error
            ? cause.message
            : "Something went wrong. Please try again.",
        );
    } finally {
      finishOperation(operationId);
    }
  }
  function openForgotPassword() {
    leaveFlow();
    setResetIdentifier(email.includes("@") ? email : "");
    setResetMethod("email");
    setResetCodeInput("");
    setStep("forgot");
    resetMessages();
  }
  function returnToLogin() {
    leaveFlow();
    setStep("form");
    setMode("login");
    setResetCodeInput("");
    resetMessages();
  }
  async function handleForgotPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (retryDelay) return;
    const id = startOperation();
    if (id === null) return;
    try {
      if (resetMethod === "sms" && !smsEnabled)
        throw new Error("Please choose email for account recovery.");
      await accountRequest(
        "forgot",
        resetMethod === "sms"
          ? { method: "sms", phone: resetIdentifier }
          : { email: resetIdentifier },
      );
      if (id !== operation.current) return;
      setRetryDelay(60);
      setResetTarget(resetIdentifier.trim());
      setResetCodeInput("");
      setStep("reset");
    } catch (cause) {
      if (id === operation.current)
        setError(
          cause instanceof Error ? cause.message : "Could not send code.",
        );
    } finally {
      finishOperation(id);
    }
  }
  async function handleResetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    resetMessages();
    const id = startOperation();
    if (id === null) return;
    try {
      if (!passwordsMatch(resetPassword, confirmResetPassword))
        throw new Error("Check your password strength and confirmation.");
      const target = resetTarget || resetIdentifier.trim();
      const contact =
        resetMethod === "sms"
          ? { method: "sms", phone: target }
          : { email: target };
      await accountRequest("reset", {
        ...(linkActive
          ? { fromLink: true }
          : { ...contact, code: resetCodeInput }),
        password: resetPassword,
        confirmPassword: confirmResetPassword,
      });
      if (id !== operation.current) return;
      setEmail(resetMethod === "email" ? target : "");
      returnToLogin();
      setNotice("Password updated. Sign in with your new password.");
    } catch (error) {
      if (id === operation.current)
        setError(
          error instanceof Error ? error.message : "Password reset failed.",
        );
    } finally {
      finishOperation(id);
    }
    return;
  }
  function switchMode(nextMode: Mode) {
    leaveFlow();
    setMode(nextMode);
    setStep("form");
    resetMessages();
  }
  return {
    mode,
    step,
    role,
    switchMode,
    returnToLogin,
    accountForm: {
      values: {
        mode,
        role,
        fullName,
        firstName,
        lastName,
        email,
        phoneNumber,
        acceptedClientTerms,
        acceptedVendorTerms,
        password,
        confirmPassword,
        rememberEmail,
        error,
        notice,
        busy,
      },
      actions: {
        openForgotPassword,
        setFullName,
        setFirstName,
        setLastName,
        setEmail,
        setPhoneNumber,
        setAcceptedClientTerms,
        setAcceptedVendorTerms,
        setPassword,
        setConfirmPassword,
        setRememberEmail,
        changeRole,
        openGoogle,
        handleSubmit,
        switchMode,
      },
    },
    forgotPasswordForm: {
      values: {
        resetMethod,
        resetIdentifier,
        error,
        busy,
        smsEnabled,
        retryDelay,
      },
      actions: {
        setResetIdentifier,
        changeResetMethod,
        returnToLogin,
        handleForgotPassword,
      },
    },
    resetPasswordForm: {
      values: {
        resetMethod,
        resetIdentifier,
        resetTarget,
        linkActive,
        resetCodeInput,
        resetPassword,
        confirmResetPassword,
        error,
        notice,
        busy,
      },
      actions: {
        setResetIdentifier,
        setResetCodeInput,
        setResetPassword,
        setConfirmResetPassword,
        requestAnotherCode,
        handleResetPassword,
      },
    },
    verifyEmailForm: {
      values: {
        role,
        email,
        error,
        busy,
        remaining,
        notice,
      },
      actions: {
        returnToLogin,
        resend,
        verifyEmail,
      },
    },
    vendorFields: {
      values: {
        firstName,
        lastName,
        email,
        phoneNumber,
        serviceCategory,
        businessRegistrationNumber,
        nicNumber,
        identityDocument,
      },
      actions: {
        setFirstName,
        setLastName,
        setEmail,
        setPhoneNumber,
        setServiceCategory,
        setBusinessRegistrationNumber,
        setNicNumber,
        setIdentityDocument,
        setError,
        resetMessages,
      },
    },
  };
}
