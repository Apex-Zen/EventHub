import type { FormEvent } from "react";
import { ActionButton } from "@/components/shared/ui";

export interface ManualCodeFormProps {
  value: string;
  busy: boolean;
  onChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
  placeholder?: string;
}

/**
 * Fallback manual ticket code entry form when QR camera scanning is skipped or unavailable.
 */
export function ManualCodeForm({
  value,
  busy,
  onChange,
  onSubmit,
  onCancel,
  placeholder = "Ticket code, e.g. EH-T-7F3K-21",
}: ManualCodeFormProps) {

  return (
    <div className="manual-entry-panel">
      <div className="manual-entry-heading">
        <h2>Enter ticket code</h2>
        <p>Type the code from the ticket email.</p>
      </div>
      <form className="manual-form" onSubmit={onSubmit} aria-label="Enter ticket code">
        <label className="visually-hidden" htmlFor="ticket-code">
          Ticket code
        </label>
        <input
          id="ticket-code"
          autoFocus
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          autoComplete="off"
          required
          disabled={busy}
        />
        <div className="manual-form-actions">
          <ActionButton type="submit" variant="compact" disabled={busy}>
            {busy ? "Checking…" : "Check ticket"}
          </ActionButton>
          <ActionButton variant="text" onClick={onCancel}>
            Cancel
          </ActionButton>
        </div>
      </form>

    </div>
  );
}
