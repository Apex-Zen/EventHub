import { DashboardLayout } from "@/components/shared/layout/dashboard-layout";
import { RefundStatusContent } from "@/components/shared/refunds/refund-status-content";

export default function RefundStatusPage() {
  return (
    <DashboardLayout>
      <RefundStatusContent />
    </DashboardLayout>
  );
}
