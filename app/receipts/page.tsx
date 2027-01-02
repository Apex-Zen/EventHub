import { DashboardLayout } from "@/components/shared/layout/dashboard-layout";
import { ReceiptsContent } from "@/components/shared/receipts/receipts-content";
import { navigationAccount } from "@/lib/server/dashboard-page";

export default async function ReceiptsPage() {
  const account = await navigationAccount("client");
  return (
    <DashboardLayout account={account}>
      <ReceiptsContent />
    </DashboardLayout>
  );
}
