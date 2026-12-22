import React from 'react';

interface PrimaryButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  children: React.ReactNode;
}

export default function PrimaryButton({ children, className = '', ...props }: PrimaryButtonProps) {
  return (
    <button 
      className={`bg-green-500 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-green-600 active:bg-green-600 ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}