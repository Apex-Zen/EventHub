import { navigationAccount } from "@/lib/server/dashboard-page";
import { Suspense } from 'react';
import Navbar from '@/components/client/Navbar';

export default async function ClientLayout({ children }: { children: React.ReactNode }) {
  const account = await navigationAccount("client");
  return (
    <div className="min-h-screen bg-[var(--background)] flex flex-col">
      <Suspense fallback={null}>
        <Navbar account={account} />
      </Suspense>
      <main className="flex-1">
        {children}
      </main>
    </div>
  );
}