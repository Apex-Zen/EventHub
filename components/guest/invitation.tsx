import { formatInvitation, type GuestDetails } from "@/lib/guest";
import styles from "./guest.module.css";

type Props = {
  details: GuestDetails;
  declined: boolean;
  closed: boolean;
  busy: boolean;
  onReply: (answer: "yes" | "no") => void;
};

export function Invitation({ details, declined, closed, busy, onReply }: Props) {
  const event = formatInvitation(details);
  return (
    <>
      <header>
        <small>Event invitation</small>
        <h1>{event.title}</h1>
        <p>{event.date}, from {event.time}<br />{event.venue}, {event.town}</p>
      </header>
      {declined ? (
        <>
          <h2>Thanks for letting us know</h2>
          <p>You’ve declined the invitation. No entry pass is active.</p>
          {!closed && <button disabled={busy} onClick={() => onReply("yes")}>I can come after all</button>}
        </>
      ) : !closed && (
        <>
          <h2>Hi {event.guest.trim().split(/\s+/)[0]}, will you come?</h2>
          <button disabled={busy} className={styles.primary} onClick={() => onReply("yes")}>Yes, I will come</button>
          <button disabled={busy} onClick={() => onReply("no")}>No, I cannot come</button>
        </>
      )}
      <aside>{closed ? "RSVPs are closed for this event." :
        `You can change your answer from this link before ${event.deadline} (Sri Lanka time).`}</aside>
    </>
  );
}
