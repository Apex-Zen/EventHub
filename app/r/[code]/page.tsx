import { notFound } from "next/navigation";
import { guestState } from "@/lib/server/guest";
import GuestReply from "@/components/guest/guest-reply";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Your invitation | EventHub",
  referrer: "no-referrer" as const,
  robots: { index: false, follow: false },
};

export default async function GuestPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const initial = await guestState(code);
  if (!initial) notFound();

  async function respond(answer: "yes" | "no") {
    "use server";
    return guestState(code, answer);
  }

  return <GuestReply key={code} initial={initial} respond={respond} />;
}
