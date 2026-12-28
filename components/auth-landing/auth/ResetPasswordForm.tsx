import PasswordFields from "@/components/auth-landing/PasswordFields";
import FormAlert from "@/components/auth-landing/FormAlert";
import type { FormEvent } from "react";

export type ResetPasswordFormProps = {
  values: { resetTarget: string; resetPassword: string; confirmResetPassword: string; error: string; notice: string; busy: boolean };
  actions: { setResetPassword: (value: string) => void; setConfirmResetPassword: (value: string) => void; requestAnotherCode: () => void; handleResetPassword: (event: FormEvent<HTMLFormElement>) => Promise<void> };
};

export default function ResetPasswordForm({ values, actions }: ResetPasswordFormProps) {
  const { resetTarget, resetPassword, confirmResetPassword, error, notice, busy } = values;
  const { setResetPassword, setConfirmResetPassword, requestAnotherCode, handleResetPassword } = actions;
  return <>
    <p className="eyebrow">ACCOUNT RECOVERY</p>
    <h2>Set a new password</h2>
    <p className="form-subtitle">{resetTarget ? <>For <strong>{resetTarget}</strong>.</> : "Choose a new password for your account."}</p>
    {notice && <FormAlert kind="success">{notice}</FormAlert>}
    <form className="auth-form recovery-form" onSubmit={handleResetPassword}>
      <PasswordFields id="new-password" label="New password" confirmationLabel="Confirm new password" value={resetPassword} onValueChange={setResetPassword} confirmation={confirmResetPassword} onConfirmationChange={setConfirmResetPassword} />
      <ul className="password-checklist"><li>At least 8 characters</li><li>At least one uppercase letter, one lowercase letter, and one number</li><li>Both passwords match</li></ul>
      {error && <FormAlert kind="error">{error}</FormAlert>}
      <button className="primary-button" type="submit" disabled={busy}>{busy ? "Saving..." : "Save new password"}</button>
    </form>
    <button className="back-button" type="button" onClick={requestAnotherCode}>Request another reset link</button>
  </>;
}
