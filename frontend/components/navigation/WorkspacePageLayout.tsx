import React from 'react';
import { Sidebar } from './sidebar';

interface WorkspacePageLayoutProps {
  title: string;
  description: string;
  children: React.ReactNode;
}

export function WorkspacePageLayout({
  title,
  description,
  children,
}: WorkspacePageLayoutProps) {
  return (
    <div className="flex min-h-screen bg-slate-50 font-sans text-slate-800">
      <Sidebar />
      <main className="min-w-0 flex-1 p-5 md:p-8 lg:p-10">
        <div className="mx-auto max-w-[1440px] space-y-6">
          <header>
            <h1 className="text-3xl font-bold tracking-tight text-slate-900 md:text-4xl">{title}</h1>
            <p className="mt-2 max-w-2xl text-sm text-slate-500">{description}</p>
          </header>
          {children}
        </div>
      </main>
    </div>
  );
}
