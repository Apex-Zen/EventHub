import PasswordField from "@/components/auth-landing/PasswordField";
type Props = { id: string; value: string; onValueChange: (value: string) => void; confirmation: string; onConfirmationChange: (value: string) => void; label?: string; confirmationLabel?: string; };
export default function PasswordFields({ id, value, onValueChange, confirmation, onConfirmationChange, label = "Password", confirmationLabel = "Confirm password" }: Props) {
 return <><PasswordField id={id} label={label} autoComplete="new-password" placeholder="At least 8 characters" value={value} onValueChange={onValueChange} minLength={8} required /><PasswordField id={id + "-confirmation"} label={confirmationLabel} autoComplete="new-password" placeholder="Repeat password" value={confirmation} onValueChange={onConfirmationChange} minLength={8} required /></>;
}
