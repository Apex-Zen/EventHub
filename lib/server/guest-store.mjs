import { randomBytes, createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

const hash = code => createHash("sha256").update(code).digest("hex");

export function openGuestStore(directory = process.env.EVENTHUB_GUEST_DIR || ".guest-data") {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(join(directory, "guests.sqlite"));
  db.exec(`PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS invitations (
      token TEXT PRIMARY KEY, eventId TEXT NOT NULL, details TEXT NOT NULL,
      deadline INTEGER NOT NULL, expires INTEGER NOT NULL,
      answer TEXT CHECK(answer IN ('yes','no')), pass TEXT UNIQUE,
      admitted INTEGER
    )`);

  function issue(details, demoCode) {
    const {eventId, closesAt, expiresAt, startsAt} = details;
    const required = ["eventId","title","guest","venue","town","gate","startsAt","closesAt","expiresAt"];
    if (!required.every(key => typeof details[key] === "string" && details[key].trim())) {
      throw new Error("Missing guest or event details");
    }
    const deadline = Date.parse(closesAt);
    const expires = Date.parse(expiresAt);
    if (!(deadline <= Date.parse(startsAt) && Date.parse(startsAt) < expires)) {
      throw new Error("Invalid RSVP deadline or event dates");
    }
    const code = demoCode || randomBytes(24).toString("base64url");
    db.prepare(`INSERT INTO invitations(token,eventId,details,deadline,expires)
      VALUES (?,?,?,?,?) ON CONFLICT(token) DO NOTHING`)
      .run(hash(code),eventId,JSON.stringify(details),deadline,expires);
    return code;
  }

  function read(code, now = Date.now()) {
    const row = db.prepare("SELECT * FROM invitations WHERE token=? AND expires>?").get(hash(code),now);
    if (!row) return null;
    return {
      details: JSON.parse(row.details), answer: row.answer, pass: row.pass,
      closed: now >= row.deadline || row.admitted !== null, used: row.admitted !== null,
    };
  }

  function respond(code, answer, now = Date.now()) {
    if (answer !== "yes" && answer !== "no") throw new Error("Invalid reply");
    const pass = answer === "yes" ? randomBytes(12).toString("base64url") : null;
    db.prepare(`UPDATE invitations SET answer=?, pass=CASE WHEN answer=? THEN pass ELSE ? END
      WHERE token=? AND deadline>? AND admitted IS NULL`).run(answer,answer,pass,hash(code),now);
    return read(code, now);
  }

  function admit(eventId, pass, now = Date.now()) {
    return db.prepare(`UPDATE invitations SET admitted=?
      WHERE eventId=? AND pass=? AND answer='yes' AND admitted IS NULL AND expires>?`)
      .run(now,eventId,pass,now).changes === 1;
  }

  function report(eventId) {
    return db.prepare("SELECT details, answer, admitted FROM invitations WHERE eventId=?")
      .all(eventId).map(row => ({guest: JSON.parse(row.details).guest, answer: row.answer, admitted: row.admitted}));
  }

  return { issue, read, respond, admit, report, close: () => db.close() };
}
