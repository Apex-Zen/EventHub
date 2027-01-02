"use client";

import type {
  ButtonHTMLAttributes,
  MouseEventHandler,
  ReactNode,
} from "react";

type PrintButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> & {
  children: ReactNode;
  onClick?: MouseEventHandler<HTMLButtonElement>;
};

export function PrintButton({
  children,
  type = "button",
  onClick = () => window.print(),
  ...buttonProps
}: PrintButtonProps) {
  return (
    <button {...buttonProps} type={type} onClick={onClick}>
      {children}
    </button>
  );
}
