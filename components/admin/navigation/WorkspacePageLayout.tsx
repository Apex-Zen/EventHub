import React from 'react';
import { Sidebar } from '@/components/admin/navigation/sidebar';

interface WorkspacePageLayoutProps {
  sidebarProps?: React.ComponentProps<typeof Sidebar>;
  title: string;
  description: string;
  children: React.ReactNode;
}

export function WorkspacePageLayout({
  sidebarProps,
  title,
  description,
  children,
}: WorkspacePageLayoutProps) {
  return (
    <div className="flex min-h-screen bg-[var(--background)] font-sans text-slate-800">
      <Sidebar {...sidebarProps} />
      <main className="min-w-0 flex-1 p-4 md:p-6 lg:p-8">
        <div className="mx-auto max-w-[1380px] space-y-5">
          <header>
            <h1 className={`text-3xl font-bold tracking-tight text-slate-900 md:text-4xl ${sidebarProps ? 'font-serif' : ''}`}>{title}</h1>
            <p className="mt-2 max-w-2xl text-sm text-slate-500">{description}</p>
          </header>
          {children}
        </div>
      </main>
    </div>
  );
}
