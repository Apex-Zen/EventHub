import PasswordFields from "@/components/auth-landing/PasswordFields";
import TextField from "@/components/auth-landing/TextField";
import FormAlert from "@/components/auth-landing/FormAlert";

import type { FormEvent } from "react";

export type ResetPasswordFormProps = {
  values: {
    resetTarget: string;
    resetIdentifier: string;
    resetMethod: "email" | "sms";
    linkActive: boolean;
    resetCodeInput: string;
    resetPassword: string;
    confirmResetPassword: string;
    error: string;
    notice: string;
    busy: boolean;
  };
  actions: {
    setResetIdentifier: (value: string) => void;
    setResetCodeInput: (value: string) => void;
    setResetPassword: (value: string) => void;
    setConfirmResetPassword: (value: string) => void;
    requestAnotherCode: () => void;
    handleResetPassword: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  };
};

export default function ResetPasswordForm({
  values,
  actions,
}: ResetPasswordFormProps) {
  const {
    resetIdentifier,
    resetMethod,
    resetTarget,
    resetCodeInput,
    resetPassword,
    confirmResetPassword,
    error,
    notice,
    busy,
  } = values;
  const {
    setResetIdentifier,
    setResetCodeInput,
    setResetPassword,
    setConfirmResetPassword,
    requestAnotherCode,
    handleResetPassword,
  } = actions;
  return (
    <>
      <p className="eyebrow">ACCOUNT RECOVERY</p>
      <h2>Set a new password</h2>
      <p className="form-subtitle">
        {values.linkActive ? (
          "Choose a new password below."
        ) : resetTarget ? (
          <>
            If <strong>{resetTarget}</strong> is registered, check your{" "}
            {resetMethod === "sms"
              ? "messages for a code."
              : "inbox. Open the link in this browser or enter the code if provided."}
          </>
        ) : (
          "Enter your email and the code you received."
        )}
      </p>
      {notice && <FormAlert kind="success">{notice}</FormAlert>}
      <form className="auth-form recovery-form" onSubmit={handleResetPassword}>
        {!values.linkActive && (
          <div className="field">
            {!resetTarget && (
              <TextField
                id="recovery-email"
                label="Email"
                type="email"
                autoComplete="email"
                value={resetIdentifier}
                onValueChange={setResetIdentifier}
                required
              />
            )}
            <TextField
              type="text"
              autoComplete="one-time-code"
              inputMode="numeric"
              pattern="[0-9]{6,10}"
              maxLength={10}
              className="code-input"
              placeholder="000000"
              id="reset-code"
              label="Reset code"
              value={resetCodeInput}
              onValueChange={setResetCodeInput}
              required
            />
          </div>
        )}
        <PasswordFields
          id="new-password"
          label="New password"
          confirmationLabel="Confirm new password"
          value={resetPassword}
          onValueChange={setResetPassword}
          confirmation={confirmResetPassword}
          onConfirmationChange={setConfirmResetPassword}
        />
        <ul className="password-checklist">
          <li>At least 8 characters</li>
          <li>
            At least one uppercase letter, one lowercase letter, and one number
          </li>
          <li>Both passwords match</li>
        </ul>
        {error && <FormAlert kind="error">{error}</FormAlert>}
        <button className="primary-button" type="submit" disabled={busy}>
          {busy ? "Saving..." : "Save new password"}
        </button>
      </form>
      <button
        className="back-button"
        type="button"
        disabled={busy}
        onClick={requestAnotherCode}
      >
        <span aria-hidden="true">←</span> Request another reset
      </button>
    </>
  );
}
