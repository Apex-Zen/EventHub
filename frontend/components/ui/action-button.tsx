import type { ButtonHTMLAttributes } from "react";

export type ActionButtonVariant =
  | "primary"
  | "outline"
  | "compact"
  | "text"
  | "inline";

const VARIANT_CLASS_MAP: Record<ActionButtonVariant, string> = {
  primary: "scan-next",
  outline: "manual-entry",
  compact: "verify-button",
  text: "cancel-entry",
  inline: "",
};

export interface ActionButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ActionButtonVariant;
}

/**
 * Reusable button primitive mapped to EventHub's gate scanner action styles.
 */
export function ActionButton({
  variant = "primary",
  type = "button",
  className = "",
  children,
  ...props
}: ActionButtonProps) {
  const classes = [VARIANT_CLASS_MAP[variant], className].filter(Boolean).join(" ");

  return (
    <button type={type} className={classes || undefined} {...props}>
      {children}
    </button>
  );
}
