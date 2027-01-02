"use client";

import { useState } from "react";
import type { GuestState } from "@/lib/guest";
import { EntryPass } from "./entry-pass";
import { Invitation } from "./invitation";
import styles from "./guest.module.css";

type Props = {
  initial: GuestState;
  respond: (answer: "yes" | "no") => Promise<GuestState | null>;
};

export default function GuestReply({ initial, respond }: Props) {
  const [state, setState] = useState<GuestState | null>(initial);
  const [busy, setBusy] = useState(false);
  const [warning, setWarning] = useState("");

  async function reply(answer: "yes" | "no") {
    setBusy(true);
    setWarning("");
    try {
      const updated = await respond(answer);
      setState(updated);
      if (updated && updated.answer !== answer) setWarning("Your reply can no longer be changed.");
    } catch {
      setWarning("Could not confirm your reply. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className={styles.shell}>
      <section className={styles.card} aria-live="polite" aria-busy={busy}>
        {!state ? <h1>This invitation has expired</h1> : state.used ? (
          <><h1>Already checked in</h1><p>This pass has been used for {state.details.title}.</p></>
        ) : state.pass ? (
          <EntryPass details={state.details} pass={state.pass} busy={busy}
            onDecline={state.closed ? undefined : () => reply("no")} />
        ) : (
          <Invitation details={state.details} declined={state.answer === "no"}
            closed={state.closed} busy={busy} onReply={reply} />
        )}
        {busy && <aside>Saving your reply…</aside>}
        {warning && <p role="alert">{warning}</p>}
      </section>
    </main>
  );
}
