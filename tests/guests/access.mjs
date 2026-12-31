import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { moduleMigration } from "../module-migrations.mjs";
import { createRequire } from "node:module";
const { PGlite } = createRequire(import.meta.url)("@electric-sql/pglite");
test("private invitations", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const q = async (sql, ...args) => (await db.query(sql, args)).rows[0]?.x;
  await db.exec(
    "create schema auth; create table auth.users(id uuid primary key);create role anon;create role authenticated;create role service_role bypassrls;create function auth.uid() returns uuid language sql as $$ select null::uuid $$;",
  );
  for (const file of readdirSync("database/migrations")
    .filter(moduleMigration)
    .sort())
    await db.exec(
      readFileSync("database/migrations/" + file, "utf8").replace(
        /CREATE EXTENSION.*;/gi,
        "",
      ),
    );
  const [actor, ev, gate, c, staff] = Array.from({ length: 5 }, () =>
    crypto.randomUUID(),
  );
  await db.exec(`insert into users(user_id,email,full_name)values('${actor}','test@example.test','Host');
 insert into clients(client_id,user_id)values('${c}','${actor}');
 insert into roles(role_name)values('client'),('gate_staff');
 insert into user_roles(user_id,role_id)select '${actor}',role_id from roles;
 insert into events(event_id,event_name,event_type,client_id,event_date,start_time,event_status)values('${ev}','Wedding','Private','${c}',current_date+5,'14:00','confirmed');
 insert into event_gates(gate_id,event_id,gate_name)values('${gate}','${ev}','Main');
 insert into staff_profiles(staff_id,user_id,job_title) values('${staff}','${actor}','Gate');
 insert into gate_assignments(gate_id,staff_id)values('${gate}','${staff}');
 set role service_role;`);
  const manage = (op, args, user = actor) =>
    q("select guest_manage($1,$2,$3,$4) x", user, ev, op, JSON.stringify(args));
  const issue = (digest) =>
    manage("issue", {
      digest,
      guest: "Guest",
      gateId: gate,
      closesAt: new Date(Date.now() + 86400000),
      expiresAt: new Date(Date.now() + 864000000),
    });
  const reply = (code, answer = null, pass = null) =>
    q("select guest_reply($1,$2,$3) x", code, answer, pass);
  const admit = (p, g = gate) =>
    q("select guest_admit($1,$2,$3,$4) x", actor, ev, g, p);
  await t.test("deny unauthorized access", async () => {
    assert.equal(
      await q(
        "select has_function_privilege('anon','guest_reply(text,text,text)','execute') x",
      ),
      false,
    );
    await assert.rejects(manage("list", {}, crypto.randomUUID()), /missing/);
    await assert.rejects(reply("unknown"), /missing/);
  });
  const invite = await issue("one");
  await t.test("read and list without pass disclosure", async () => {
    assert.equal((await reply("one")).details.gate, "Main");
    const rows = await manage("list", { size: 10, skip: 0 });
    assert.equal(rows.length, 1);
    assert(!("code_hash" in rows[0]));
  });
  await t.test("repeat and change RSVP", async () => {
    assert.equal((await reply("one", "yes", "first")).pass, "first");
    assert.equal((await reply("one", "yes", "second")).pass, "first");
    assert.equal((await reply("one", "no")).pass, null);
    await reply("one", "yes", "new");
  });
  await t.test("revocation and deadlines", async () => {
    const other = await issue("two");
    await manage("cancel", other);
    await assert.rejects(reply("two"), /missing/);
    await issue("three");
    await db.exec(
      "update guest_access set closes_at=now()-interval '1 hour' where code_hash='three'",
    );
    assert.equal((await reply("three", "yes", "late")).pass, null);
    await db.exec(
      "update guest_access set expires_at=now()-interval '1 minute' where code_hash='three'",
    );
    await assert.rejects(reply("three"), /missing/);
  });
  await t.test("single admission at assigned gate on event day", async () => {
    assert.equal(await admit("new"), false);
    await db.exec(
      "reset role; update events set event_date=(now() at time zone 'Asia/Colombo')::date; set role service_role",
    );
    await assert.rejects(admit("new", crypto.randomUUID()), /forbidden/);
    assert.equal(await admit("first"), false);
    assert.equal(await admit("new"), true);
    assert.equal(await admit("new"), false);
    assert.equal((await reply("one", "no")).used, true);
    await assert.rejects(manage("cancel", invite), /unavailable/);
  });
});
