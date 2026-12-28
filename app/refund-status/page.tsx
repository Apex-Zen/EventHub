import { DashboardLayout } from "@/components/shared/layout/dashboard-layout";
import { RefundStatusContent } from "@/components/shared/refunds/refund-status-content";
import { navigationAccount } from "@/lib/server/dashboard-page";

export default async function RefundStatusPage() {
  const account = await navigationAccount("client");
  return (
    <DashboardLayout account={account}>
      <RefundStatusContent />
    </DashboardLayout>
  );
}
