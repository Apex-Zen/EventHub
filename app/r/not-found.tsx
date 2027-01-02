import Link from "next/link";
import styles from "@/components/guest/guest.module.css";

export default function MissingInvitation() {
  return (
    <main className={styles.shell}>
      <section className={styles.card}>
        <h1>Invitation unavailable</h1>
        <p>This link is invalid or has expired. Ask the host for a new invitation.</p>
        <Link href="/">Return to EventHub</Link>
      </section>
    </main>
  );
}
