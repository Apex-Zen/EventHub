import Link from "next/link";
import { MessageCircle, UserRound } from "lucide-react";
import { notFound } from "next/navigation";
import { invitation } from "@/lib/guest-demo";
import { formatInvitation } from "@/lib/guest";
import styles from "@/components/guest/guest.module.css";

export default function InvitationPreview() {
  if (process.env.NODE_ENV !== "development") notFound();
  const event = { ...formatInvitation(invitation), host: invitation.host, code: "7KQ2M" };
  return (
    <main className={styles.chat}>
      <header>
        <UserRound size={36} aria-hidden />
        <div><strong>{event.host}</strong><small>WhatsApp invitation preview</small></div>
      </header>
      <article>
        <p>{event.title.replace("&", "and")} invite you to their wedding on {event.date} at {event.venue}, {event.town}, from {event.time}.</p>
        <p>Please let me know if you can come:</p>
        <Link href={`/r/${event.code}`}>
          <span>eventhub.lk/r/{event.code}</span>
          <small>RSVP, {event.title}</small>
        </Link>
        <small>9.14 am</small>
      </article>
      <footer><MessageCircle size={18} aria-hidden /> Open the invitation above. No account needed.</footer>
    </main>
  );
}
