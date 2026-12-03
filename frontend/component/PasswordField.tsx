import { useState } from "react";
import type { InputHTMLAttributes } from "react";

type Props = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "className" | "id" | "onChange" | "type" | "value"
> & {
  id: string;
  label: string;
  value: string;
  onValueChange: (value: string) => void;
};

export default function PasswordField({ id, label, value, onValueChange, ...inputProps }: Props) {
  const [isVisible, setIsVisible] = useState(false);

  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>{label}</label>
      <div className="password-input-wrap">
        <input
          {...inputProps}
          className="text-input password-input"
          id={id}
          type={isVisible ? "text" : "password"}
          value={value}
          onChange={(event) => onValueChange(event.target.value)}
        />
        <button
          className="password-visibility-toggle"
          type="button"
          aria-label={isVisible ? "Hide password" : "Show password"}
          aria-pressed={isVisible}
          onClick={() => setIsVisible((visible) => !visible)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {isVisible ? (
              <>
                <path d="M3 3l18 18" />
                <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
                <path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c5.2 0 8.8 5.2 9.5 6.3a1.2 1.2 0 0 1 0 1.4 16.8 16.8 0 0 1-3.1 3.5" />
                <path d="M6.2 6.2a17.1 17.1 0 0 0-3.7 5.1 1.2 1.2 0 0 0 0 1.4C3.2 13.8 6.8 19 12 19a10.5 10.5 0 0 0 3.1-.5" />
              </>
            ) : (
              <>
                <path d="M2.5 12s3.5-7 9.5-7 9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7Z" />
                <circle cx="12" cy="12" r="3" />
              </>
            )}
          </svg>
        </button>
      </div>
    </div>
  );
}
