import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setup } from "../scanner/fixture.mjs";

test("Manager incident workflow and conflicting actions", async (t) => {
  const { db, manager, staff, event } = await setup();
  t.after(() => db.close());
  await db.exec("reset role");
  await db.exec(
    readFileSync("database/migrations/025_manager_incidents.sql", "utf8"),
  );
  const id = crypto.randomUUID(),
    vendor = crypto.randomUUID(),
    service = crypto.randomUUID();
  await db.exec(`
 insert into incidents(incident_id,event_id,reported_by,incident_type,description)
 values('${id}','${event}','${staff}','Gate','No power');
 insert into service_categories(category_name) values('Backup test');
 insert into vendors(vendor_id,user_id,category_id,business_name,verification_status)
 select '${vendor}','${staff}',category_id,'Power','verified' from service_categories where category_name='Backup test';
 insert into vendor_services(service_id,vendor_id,service_name,base_price) values('${service}','${vendor}','Generator',500);
 insert into vendor_availability(vendor_id,available_date) select '${vendor}',event_date from events where event_id='${event}';
 set role service_role;`);
  const run = async (
    op = "list",
    version = 0,
    actor = manager,
    backup = null,
    price = 500,
  ) =>
    (
      await db.query(
        "select manager_incidents($1,$2,$3,$4,$5,$6,$7) as result",
        [actor, op, id, version, "Checking", backup, price],
      )
    ).rows[0].result;
  await assert.rejects(run("list", 0, staff), { code: "42501" });
  assert.equal((await run())[0].backups[0].id, service);
  await assert.rejects(run("backup", 0, manager, service, 499), {
    code: "40001",
  });
  await assert.rejects(run("backup", 0, manager, crypto.randomUUID()), {
    code: "40001",
  });
  await run("backup", 0, manager, service);
  await assert.rejects(run("backup", 0, manager, service), { code: "40001" });
  assert.deepEqual((await run())[0].backups, []);
  await run("escalate", 1);
  assert.equal((await run())[0].severity, "High");
  await run("update", 2);
  await run("resolve", 3);
  await assert.rejects(run("update", 4), { code: "40001" });
  const [row] = await run();
  assert.equal(row.status, "Resolved");
  assert.equal(row.timeline.length, 4);
  await db.exec("reset role");
  assert.equal(
    (
      await db.query(
        "select * from notifications where notification_type='incident_update'",
      )
    ).rows.length,
    3,
  );
  assert.equal(
    (await db.query("select assignment_status from event_vendor_assignments"))
      .rows[0].assignment_status,
    "pending",
  );
  assert.equal(
    (await db.query("select availability_status from vendor_availability"))
      .rows[0].availability_status,
    "reserved",
  );
});
