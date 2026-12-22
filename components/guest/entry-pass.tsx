import { useRef, useState } from "react";
import { CheckCircle2, Download, Maximize, X } from "lucide-react";
import { QrCode } from "@/components/shared/qr-code";
import { formatInvitation, type GuestDetails } from "@/lib/guest";
import { savePass } from "./save-pass";
import styles from "./guest.module.css";

type Props = {
  details: GuestDetails;
  pass: string;
  busy: boolean;
  onDecline?: () => void;
};

export function EntryPass({ details, pass, busy, onDecline }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [failed, setFailed] = useState(false);
  const event = formatInvitation(details);
  const dateTime = `${event.shortDate}, ${event.time}`;
  const qr = <QrCode value={pass} />;
  return (
    <>
      <h1><CheckCircle2 aria-hidden /> You are on the list</h1>
      <p>Show this single-entry pass at the entrance.</p>
      <div className={styles.qr}>{qr}</div>
      <code>PASS &nbsp;{pass}</code>
      <dl>
        <dt>Guest</dt><dd>{event.guest}</dd>
        <dt>Event</dt><dd>{event.title}</dd>
        <dt>Date</dt><dd>{dateTime}</dd>
        <dt>Venue</dt><dd>{event.venue}, {event.town}</dd>
        <dt>Gate</dt><dd>{event.gate}</dd>
      </dl>
      <button disabled={busy} onClick={() => savePass({ ...event, pass }).then(() => setFailed(false), () => setFailed(true))}>
        <Download size={18} /> Save pass to phone
      </button>
      {failed && <p role="alert">Download failed. Take a screenshot of the full-screen pass instead.</p>}
      <button className={styles.text} onClick={() => dialog.current?.showModal()}>
        <Maximize size={17} /> Show full screen
      </button>
      {onDecline && <button disabled={busy} className={styles.text} onClick={onDecline}>Changed your mind? Answer No</button>}
      <dialog ref={dialog} aria-label="Entry pass">
        <button className={styles.close} onClick={() => dialog.current?.close()}>Close <X size={20} /></button>
        <small>Entry pass</small>
        <h2>{event.guest}</h2>
        <p>{event.title} · {dateTime}</p>
        <div className={styles.large}>{qr}</div>
        <code>{pass}</code>
        <p>{event.venue}, {event.town} · {event.gate}</p>
        <aside>Turn up your screen brightness for scanning. Save the pass to show it offline.</aside>
      </dialog>
    </>
  );
}
