import { CheckIcon, CrossIcon } from "@/components/shared/ui/icons";

export interface StatusMarkProps {
  allowed: boolean;
}

/**
 * Circular visual indicator for pass/fail scan outcomes.
 */
export function StatusMark({ allowed }: StatusMarkProps) {
  return <div className="result-mark">{allowed ? <CheckIcon /> : <CrossIcon />}</div>;
}
