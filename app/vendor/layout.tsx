import { navigationAccount } from "@/lib/server/dashboard-page";
import React from 'react';
import VendorSidebar from '@/components/vendor/VendorSidebar';



export default async function VendorLayout({ children }: { children: React.ReactNode }) {
  const account = await navigationAccount("vendor");
  return (
    <div data-vendor-layout className="flex min-h-screen text-ink-900 flex-col bg-gray-50 lg:flex-row">
      
      <VendorSidebar account={account} />
      
      
      <main className="w-full min-w-0 flex-1 p-4 lg:ml-64 lg:w-auto lg:p-8">
        {children}
      </main>
    </div>
  );
}