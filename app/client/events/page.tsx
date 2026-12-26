import { clientDashboard } from "@/lib/server/dashboard-page";
import { YourEventsSection } from '@/components/client/dashboard';

export default async function MyEventsPage() {
  const {events} = await clientDashboard();
  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto">
      <YourEventsSection events={events} title="My events" />
    </div>
  );
}
