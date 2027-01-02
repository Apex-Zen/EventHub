import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setup } from "../scanner/fixture.mjs";

test("Manager reports, evidence and dispute decisions", async (t) => {
  const { db, manager, staff, event } = await setup();
  t.after(() => db.close());
  await db.exec("reset role");
  await db.exec(
    readFileSync("database/migrations/026_manager_reports.sql", "utf8"),
  );
  const [vendor, service, assignment, id] = Array.from({ length: 4 }, () =>
    crypto.randomUUID(),
  );
  await db.exec(`
 insert into service_categories(category_name) values('Sound test');
 insert into vendors(vendor_id,user_id,category_id,business_name) select '${vendor}','${staff}',category_id,'Sound' from service_categories where category_name='Sound test';
 insert into vendor_services(service_id,vendor_id,service_name,base_price) values('${service}','${vendor}','Sound',1000);
 insert into event_vendor_assignments(event_vendor_assignment_id,event_id,vendor_id,service_id,agreed_price) values('${assignment}','${event}','${vendor}','${service}',1000);
 insert into payment_milestones(event_vendor_assignment_id,milestone_name,percentage,amount,milestone_status) values('${assignment}','Stage 3',30,300,'held');
 insert into disputes(dispute_id,event_id,raised_by,dispute_type,description) values('${id}','${event}','${manager}','Sound','Power');
 set role service_role;`);
  const run = async (
    op,
    version = 0,
    amount = 0,
    actor = manager,
    party = vendor,
  ) =>
    (
      await db.query("select manager_reports($1,$2,$3,$4,$5,$6,$7) result", [
        actor,
        op,
        id,
        party,
        version,
        "Check power",
        amount,
      ])
    ).rows[0].result;
  await assert.rejects(run("audit", 0, 0, staff), { code: "42501" });
  assert.equal((await run("events")).length, 2);
  assert.equal((await run("disputes"))[0].vendors[0].held, 300);
  await assert.rejects(run("request", 0, 0, manager, crypto.randomUUID()), {
    code: "P0002",
  });
  await run("request");
  await assert.rejects(run("dismiss"), { code: "40001" });
  await assert.rejects(run("refund", 1, 301), { code: "22023" });
  await run("refund", 1, 100);
  await assert.rejects(run("refund", 2, 100), { code: "40001" });
  const [row] = await run("disputes");
  assert.equal(row.status, "investigating");
  assert.equal(row.amount, 100);
  assert.equal(
    (await run("audit")).filter((x) => x.event === "Festival").length,
    2,
  );
  await db.exec("reset role");
  assert.equal(
    (
      await db.query(
        "select * from notifications where notification_type='dispute_update'",
      )
    ).rows.length,
    4,
  );
  assert.equal((await db.query("select * from payouts")).rows.length, 0);
});
