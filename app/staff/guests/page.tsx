"use client";

import {
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";

import Link from "next/link";
import { Search } from "lucide-react";
import { useStaffWorkspace } from "@/components/staff/staff-workspace";

type GuestFilter = "All answers" | "Yes" | "No" | "No reply" | "Maybe";

function parseCsvRow(row: string) {
  return row
    .split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)
    .map((value) => value.trim().replace(/^"|"$/g, "").replace(/""/g, '"'));
}

export default function StaffGuestsPage() {
  const { selectedEventName, guests, addGuests } = useStaffWorkspace();
  const csvInput = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<GuestFilter>("All answers");
  const [addOpen, setAddOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [guestForm, setGuestForm] = useState({ name: "", phone: "" });

  const visibleGuests = useMemo(
    () =>
      guests.filter((guest) => {
        const matchesText = `${guest.name} ${guest.whatsapp}`
          .toLowerCase()
          .includes(query.toLowerCase());
        return (
          matchesText && (filter === "All answers" || guest.answer === filter)
        );
      }),
    [filter, guests, query],
  );

  const count = (answer: string) =>
    guests.filter((g) => g.answer === answer).length;

  function showMessage(message: string, isError = false) {
    setNotice(message);
    setError(isError ? message : "");
  }

  async function importCsv(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    try {
      const lines = (await file.text())
        .split(/\r?\n/)
        .filter((line) => line.trim());
      if (lines.length < 2) {
        showMessage("The CSV needs a header row and at least one guest.", true);
        return;
      }
      const header = parseCsvRow(lines[0]).map((value) => value.toLowerCase());
      const nameIndex = header.findIndex((value) => /name/.test(value));
      const phoneIndex = header.findIndex((value) =>
        /phone|whatsapp|mobile/.test(value),
      );
      const startRow = nameIndex >= 0 || phoneIndex >= 0 ? 1 : 0;
      const guestsToAdd = lines.slice(startRow).flatMap((line) => {
        const values = parseCsvRow(line);
        const name = values[nameIndex >= 0 ? nameIndex : 0]?.trim();
        const phone = values[phoneIndex >= 0 ? phoneIndex : 1]?.trim();
        if (!name || !phone) return [];
        return [
          {
            name,
            whatsapp: phone,
            inviteSent: "Not sent",
            answer: "No reply" as const,
          },
        ];
      });
      if (!guestsToAdd.length) {
        showMessage(
          "No guest rows with both a name and phone number were found.",
          true,
        );
        return;
      }
      if (guestsToAdd.length > 100)
        return showMessage("Import up to 100 guests at a time.", true);
      if (!(await addGuests(guestsToAdd))) return;
      showMessage(
        `${guestsToAdd.length} guest${guestsToAdd.length === 1 ? "" : "s"} imported from ${file.name}.`,
      );
    } catch (importError) {
      showMessage(
        importError instanceof Error
          ? `Could not read the CSV: ${importError.message}`
          : "Could not read this CSV file.",
        true,
      );
    }
  }

  async function addGuest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = guestForm.name.trim();
    const phone = guestForm.phone.trim();
    if (!name || phone.replace(/\D/g, "").length < 7) {
      showMessage("Enter a guest name and a valid phone number.", true);
      return;
    }
    if (!(await addGuests([{ name, whatsapp: phone }]))) return;
    showMessage(`${name} was added to the guest list.`);
    setGuestForm({ name: "", phone: "" });
    setAddOpen(false);
  }

  return (
    <div className="guests-page">
      <header className="guests-header">
        <div>
          <h1>Guests</h1>
          <p>
            Guests answer from a WhatsApp link in the browser. No app needed.
          </p>
        </div>
        <div className="guests-header-actions">
          <input
            ref={csvInput}
            className="guest-csv-input"
            type="file"
            accept=".csv,text/csv"
            onChange={importCsv}
          />
          <button
            type="button"
            className="guest-action-button"
            onClick={() => csvInput.current?.click()}
          >
            Import CSV
          </button>
          <button
            type="button"
            className="guest-action-button"
            onClick={() => {
              setError("");
              setAddOpen(true);
            }}
          >
            + Add guest
          </button>
          <Link className="send-whatsapp-button" href="/staff/invitations">
            Send WhatsApp invitations
          </Link>
        </div>
      </header>

      {notice && (
        <p className="guest-notice" role={error ? "alert" : "status"}>
          {notice}
        </p>
      )}

      <section className="guest-stat-grid" aria-label="Guest response summary">
        <article>
          <span>Listed</span>
          <strong>{guests.length}</strong>
        </article>
        <article>
          <span>Yes</span>
          <strong>{count("Yes")}</strong>
        </article>
        <article>
          <span>No</span>
          <strong>{count("No")}</strong>
        </article>
        <article>
          <span>No reply</span>
          <strong>{count("No reply")}</strong>
        </article>
        <article>
          <span>Maybe</span>
          <strong>{count("Maybe")}</strong>
        </article>
      </section>

      <div className="guests-main-grid">
        <section
          className="guest-list-card"
          aria-label={`${selectedEventName} guest list`}
        >
          <div className="guest-list-toolbar">
            <label className="guest-search">
              <Search aria-hidden="true" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search guests"
                aria-label="Search guests"
              />
            </label>
            <select
              value={filter}
              onChange={(event) => setFilter(event.target.value as GuestFilter)}
              aria-label="Filter by answer"
            >
              <option>All answers</option>
              <option>Yes</option>
              <option>No</option>
              <option>No reply</option>
              <option>Maybe</option>
            </select>
          </div>
          <div className="guest-table-wrap" role="table" aria-label="Guests">
            <div className="guest-table-head" role="row">
              <span role="columnheader">Guest</span>
              <span role="columnheader">WhatsApp</span>
              <span role="columnheader">Invite sent</span>
              <span role="columnheader">Answer</span>
              <span role="columnheader">Invitation</span>
            </div>
            {visibleGuests.map((guest) => (
              <div className="guest-table-row" role="row" key={guest.id}>
                <strong role="cell">{guest.name}</strong>
                <span role="cell">{guest.whatsapp}</span>
                <span role="cell">{guest.inviteSent}</span>
                <span role="cell">
                  <span
                    className={`guest-answer-badge${guest.answer === "Yes" ? " yes" : guest.answer === "No reply" ? " no-reply" : ""}`}
                  >
                    {guest.answer}
                  </span>
                </span>
                <span role="cell">
                  {guest.inviteSent === "Not sent" ? (
                    <Link href="/staff/invitations">Invite</Link>
                  ) : (
                    guest.inviteSent
                  )}
                </span>
              </div>
            ))}
            {visibleGuests.length === 0 && (
              <p className="guest-empty">No guests match this search.</p>
            )}
          </div>
        </section>

        <aside className="whatsapp-card">
          <h2>WhatsApp message</h2>
          <div className="whatsapp-preview">
            <div className="whatsapp-message">
              <p>You are invited to {selectedEventName}.</p>
              <p>Please let us know if you can come:</p>
              <p className="whatsapp-link">Personal link added on delivery</p>
            </div>
          </div>
          <p className="whatsapp-caption">
            Delivery requires the configured invitation service.
          </p>
          <Link className="edit-message-button" href="/staff/invitations">
            Edit message
          </Link>
        </aside>
      </div>

      {addOpen && (
        <div
          className="guest-modal-backdrop"
          onMouseDown={(event) =>
            event.target === event.currentTarget && setAddOpen(false)
          }
        >
          <section
            className="guest-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-guest-title"
          >
            <button
              type="button"
              className="guest-modal-close"
              aria-label="Close dialog"
              onClick={() => setAddOpen(false)}
            >
              ×
            </button>
            <h2 id="add-guest-title">Add a guest</h2>
            <form onSubmit={addGuest}>
              <label>
                Guest name
                <input
                  autoFocus
                  required
                  value={guestForm.name}
                  onChange={(event) =>
                    setGuestForm((current) => ({
                      ...current,
                      name: event.target.value,
                    }))
                  }
                  placeholder="Guest name"
                />
              </label>
              <label>
                WhatsApp number
                <input
                  required
                  type="tel"
                  value={guestForm.phone}
                  onChange={(event) =>
                    setGuestForm((current) => ({
                      ...current,
                      phone: event.target.value,
                    }))
                  }
                  placeholder="+94 77 123 4567"
                />
              </label>
              <button className="send-whatsapp-button" type="submit">
                Add guest
              </button>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
