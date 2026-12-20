import { DashboardLayout } from "@/components/shared/layout/dashboard-layout";
import { ReceiptsContent } from "@/components/shared/receipts/receipts-content";

export default function ReceiptsPage() {
  return (
    <DashboardLayout>
      <ReceiptsContent />
    </DashboardLayout>
  );
}
