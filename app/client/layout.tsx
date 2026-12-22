import { Suspense } from 'react';
import Navbar from '@/components/client/Navbar';

export default function ClientLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[var(--background)] flex flex-col">
      <Suspense fallback={null}>
        <Navbar />
      </Suspense>
      <main className="flex-1">
        {children}
      </main>
    </div>
  );
}