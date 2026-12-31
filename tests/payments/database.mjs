import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { moduleMigration } from "../module-migrations.mjs";
import { createRequire } from "node:module";
const { PGlite } = createRequire(import.meta.url)("@electric-sql/pglite");
const db = new PGlite();
const id = () => crypto.randomUUID();
const query = async (sql, ...params) => (await db.query(sql, params)).rows[0];
const actor = id(),
  booking = id(),
  assignment = id(),
  vendor = id(),
  event = id(),
  pkg = id(),
  client = id(),
  cat = id(),
  service = id();
test("payment transactions on team schema", async (t) => {
  try {
    await db.exec(
      "create schema auth; create table auth.users(id uuid primary key); create role anon; create role authenticated; create role service_role bypassrls; create function auth.uid() returns uuid language sql as $$ select null::uuid $$;",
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
    await db.exec(`
insert into users(user_id,email,full_name) values('${actor}','buyer@example.test','Tester');
insert into clients(client_id,user_id) values('${client}','${actor}');
insert into events(event_id,client_id,event_name,event_type,event_date) values('${event}','${client}','Wedding','Wedding','2030-01-01');
insert into packages(package_id,event_id,created_by,package_name,total_amount,package_status) values('${pkg}','${event}','${actor}','Party',980000.03,'booked');
insert into bookings(booking_id,package_id,client_id,booking_number) values('${booking}','${pkg}','${client}','B1');
insert into service_categories values('${cat}','Music');
insert into vendors(vendor_id,user_id,category_id,business_name) values('${vendor}','${actor}','${cat}','Music');
insert into vendor_services(service_id,vendor_id,service_name,base_price) values('${service}','${vendor}','Band',800000);
insert into event_vendor_assignments(event_vendor_assignment_id,event_id,vendor_id,service_id,agreed_price,assignment_status) values('${assignment}','${event}','${vendor}','${service}',800000,'confirmed');
insert into payout_accounts(vendor_id,bank_name,account_holder,encrypted_account_reference) values('${vendor}','test','test','fixture');`);
    await db.exec("set role service_role;");
    await t.test("reporting views", async () => {
      for (const v of [
        "pay_stages",
        "pay_statistics",
        "pay_totals",
        "pay_history",
        "pay_bookings",
      ])
        await query("select * from " + v);
    });
    const start = async (
      stage = "deposit_20",
      who = actor,
      key = id(),
      retry = null,
    ) =>
      (
        await query(
          "select pay_start($1,$2,$3,$4,$5,1800,0) x",
          who,
          booking,
          stage,
          key,
          retry,
        )
      ).x;
    const notify = async (p, code, amount = p.amount) =>
      (
        await query(
          "select pay_notify($1,$2,$3,$4) x",
          p.order_id,
          p.order_id,
          amount,
          code,
        )
      ).x;
    const vendorOp = (item, op, s = [20, 50, 30]) =>
      query("select pay_vendor($1,$2,$3,1000,$4)", actor, item, op, s);
    await t.test("RPC restricted", async () =>
      assert.equal(
        (
          await query(
            "select has_function_privilege('authenticated','pay_notify(uuid,text,numeric,text)','execute') x",
          )
        ).x,
        false,
      ),
    );
    await t.test("ownership and stage order", async () => {
      await assert.rejects(start("deposit_20", id()), /missing/);
      await assert.rejects(start("balance_80"), /conflict/);
    });
    await t.test("cancelled checkout cannot settle silently", async () => {
      await db.exec("begin");
      const attempt = await start();
      assert.equal(await notify(attempt, "-1"), "cancelled");
      assert.equal(await notify(attempt, "2"), "review");
      await db.exec("rollback");
    });
    await t.test("chargeback before capture cannot be credited", async () => {
      await db.exec("begin");
      const attempt = await start();
      assert.equal(await notify(attempt, "-3"), "review");
      assert.equal(await notify(attempt, "2"), "review");
      assert.equal((await query("select count(*)::int n from receipts")).n, 0);
      await db.exec("rollback");
    });
    const key = id(),
      p = await start(undefined, actor, key);
    await t.test("duplicate checkout", async () => {
      assert.deepEqual(await start(undefined, actor, key), p);
      await assert.rejects(start(), /conflict/);
    });
    await t.test("wrong amount, failure", async () => {
      await assert.rejects(notify(p, "2", "5"), /mismatch/);
      assert.equal(await notify(p, "-2"), "failed");
    });
    const retry = await start(undefined, actor, id(), p.order_id);
    await t.test("retry and deposit", async () => {
      assert.equal(retry.amount, "196000.01");
      assert.equal(await notify(retry, "0"), "processing");
      assert.equal(await notify(retry, "2"), "succeeded");
      assert.equal(await notify(retry, "2"), "duplicate");
      assert.equal(await notify(retry, "-2"), "ignored");
      assert.equal((await query("select count(*)::int n from receipts")).n, 1);
    });
    await t.test("schedule validation", async () => {
      await assert.rejects(
        vendorOp(assignment, "schedule", [20, 20, 20]),
        /schedule/,
      );
      await vendorOp(assignment, "schedule");
    });
    const m = (
      await query(
        "select milestone_id from payment_milestones where percentage=50",
      )
    ).milestone_id;
    await t.test("approval and insufficient funds", async () => {
      await assert.rejects(vendorOp(m, "release"), /state/);
      await vendorOp(m, "approve");
      await assert.rejects(vendorOp(m, "release"), /funds/);
    });
    const b = await start("balance_80");
    await t.test("balance and outstanding", async () => {
      assert.equal(b.amount, "784000.02");
      await notify(b, "2");
      assert.equal(
        Number(
          (await query("select outstanding from pay_bookings")).outstanding,
        ),
        0,
      );
    });
    const refund = (result) =>
      query(
        "select pay_refund($1,$2,'test',$3,'ref')",
        actor,
        b.order_id,
        result,
      );
    await t.test("refund reserves funds and settles", async () => {
      await db.exec("begin");
      await refund("approved");
      await refund("processed");
      assert.equal(
        (
          await query(
            "select payment_status from payments where payment_id=$1",
            b.order_id,
          )
        ).payment_status,
        "refunded",
      );
      await db.exec("rollback");
    });
    await t.test("release once, prevent refund of reserved funds", async () => {
      await vendorOp(m, "release");
      await assert.rejects(vendorOp(m, "release"), /state/);
      await assert.rejects(refund("approved"), /reserved/);
      assert.equal(
        Number((await query("select amount from payouts")).amount),
        360000,
      );
    });
  } finally {
    await db.close();
  }
});
