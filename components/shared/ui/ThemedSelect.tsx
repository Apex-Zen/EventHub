import type { ComponentPropsWithoutRef } from "react";

type Props = Omit<ComponentPropsWithoutRef<"select">, "onChange"> & {
  onValueChange: (value: string) => void;
};

export default function ThemedSelect({ onValueChange, ...props }: Props) {
  return (
    <select
      {...props}
      onChange={(event) => onValueChange(event.currentTarget.value)}
    />
  );
}
