
import type { SelectHTMLAttributes } from 'react';

type ThemedSelectProps = Omit<
  SelectHTMLAttributes<HTMLSelectElement>,
  'onChange'
> & {
  onValueChange?: (value: string) => void;
};

export default function ThemedSelect({
  children,
  onValueChange,
  ...props
}: ThemedSelectProps) {
  return (
    <select
      {...props}
      onChange={(event) => onValueChange?.(event.target.value)}
    >
      {children}
    </select>
  );
}
