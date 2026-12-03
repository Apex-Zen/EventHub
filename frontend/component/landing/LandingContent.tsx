import type { ReactNode } from "react";

type Props = {
  children: ReactNode;
  className?: string;
};

export default function LandingContent({ children, className = "" }: Props) {
  return <div className={`landing-content${className ? ` ${className}` : ""}`}>{children}</div>;
}
