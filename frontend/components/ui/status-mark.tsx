import { CheckIcon, CrossIcon } from "./icons";

export interface StatusMarkProps {
  allowed: boolean;
}

/**
 * Circular visual indicator for pass/fail scan outcomes.
 */
export function StatusMark({ allowed }: StatusMarkProps) {
  return <div className="result-mark">{allowed ? <CheckIcon /> : <CrossIcon />}</div>;
}
