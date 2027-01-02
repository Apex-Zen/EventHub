import { clientDashboard } from "@/lib/server/dashboard-page";
import {
  WelcomeHero,
  PlanningSection,
  YourEventsSection,
} from '@/components/client/dashboard';

export default async function ClientDashboard() {
  const {name,events} = await clientDashboard();
  return (
    <div className="space-y-10">
      {/* Hero Banner (edge-to-edge full width) */}
      <WelcomeHero userName={name} />

      {/* Main Content Area */}
      <div className="p-6 md:p-8 max-w-6xl mx-auto space-y-10">
        {/* Planning Options */}
        <PlanningSection />

        {/* Your Events Section */}
        <YourEventsSection events={events} seeAllHref="/client/events" />
      </div>
    </div>
  );
}
