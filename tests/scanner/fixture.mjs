import { moduleMigration } from "../module-migrations.mjs";
import { createRequire, registerHooks } from "node:module";
import { readFileSync, readdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const { PGlite } = createRequire(import.meta.url)("@electric-sql/pglite");
export async function setup() {
  const db = new PGlite();
  const [manager, staff, person, client, event, other, gate, assignment] =
    Array.from({ length: 8 }, () => crypto.randomUUID());
  await db.exec(
    "create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql as $$ select null::uuid $$;create role anon;create role authenticated;create role service_role bypassrls;",
  );
  for (const f of readdirSync("database/migrations")
    .filter(moduleMigration)
    .sort())
    await db.exec(
      readFileSync("database/migrations/" + f, "utf8").replace(
        /CREATE EXTENSION.*;/gi,
        "",
      ),
    );
  await db.exec(readFileSync("database/seeds/001_initial_data.sql", "utf8"));
  await db.exec(`
 insert into users(user_id,email,full_name)values('${manager}','host@example.test','Host'),('${staff}','staff@example.test','Staff');
 insert into clients(client_id,user_id)values('${client}','${manager}');
 insert into user_roles(user_id,role_id) select case role_name when 'gate_staff' then '${staff}'::uuid else '${manager}'::uuid end,role_id from roles where role_name in ('gate_staff','event_manager');
 insert into staff_profiles(staff_id,user_id,job_title)values('${person}','${staff}','Gate');
 insert into events(event_id,client_id,event_name,event_type,event_visibility,event_status,event_date,scanner_code)
 select id,'${client}',name,'Concert','public','confirmed',(now() at time zone 'Asia/Colombo')::date,code
 from (values ('${event}'::uuid,'Festival','GFJN'),('${other}'::uuid,'Other','OTHER')) v(id,name,code);
 insert into event_gates(gate_id,event_id,gate_name)values('${gate}','${event}','Main gate');
 insert into gate_assignments(gate_assignment_id,gate_id,staff_id)values('${assignment}','${gate}','${person}');
 insert into ticket_tiers(event_id,tier_name,price,capacity)select event_id,'General',100,100 from events;
 insert into ticket_orders(event_id,buyer_name,buyer_email,order_number,total_amount,order_status)
 select case when code='WRONG' then '${other}'::uuid else '${event}'::uuid end,'Buyer','buyer@example.test',code,100,status
 from (values ('VALID','paid'),('PENDING','pending'),('REFUND','refunded'),('WRONG','paid'),('CANCEL','cancelled'),('RACE','paid')) v(code,status);
 insert into ticket_order_items(ticket_order_id,tier_id,quantity,unit_price) select ticket_order_id,tier_id,1,100 from ticket_orders join ticket_tiers using(event_id);
 insert into tickets(order_item_id,event_id,tier_id,ticket_code) select order_item_id,event_id,tier_id,order_number from ticket_order_items join ticket_orders using(ticket_order_id);
 set role service_role;`);
  globalThis.scannerUser = manager;
  globalThis.scannerDb = {
    async rpc(name, p) {
      if (name === "guest_manage" || name === "guest_reply") {
        const values =
          name === "guest_manage"
            ? [p.actor, p.ev, p.op, JSON.stringify(p.args)]
            : [p.digest, p.reply, p.new_pass];
        try {
          return {
            data: (
              await db.query(
                name === "guest_manage"
                  ? "select guest_manage($1,$2,$3,$4) result"
                  : "select guest_reply($1,$2,$3) result",
                values,
              )
            ).rows[0].result,
          };
        } catch (error) {
          return { error };
        }
      }
      if (name !== "scanner_run") throw Error();
      try {
        return {
          data: (
            await db.query("select scanner_run($1,$2,$3,$4,$5) result", [
              p.op,
              p.event_key,
              p.actor,
              p.token_hash,
              JSON.stringify(p.args),
            ])
          ).rows[0].result,
        };
      } catch (error) {
        if (!["P0001", "P0002", "P0003"].includes(error.code))
          console.error(error.message);
        return { error };
      }
    },
  };
  const mocks = {
    "@/lib/supabase/admin":
      "export const createAdminSupabaseClient=()=>globalThis.scannerDb",
    "@/lib/server/auth":
      'export const requireRole=()=>{},requireAnyRole=()=>{},requireAuth=async()=>({user_id:globalThis.scannerUser,account_status:"active"})',
  };
  registerHooks({
    resolve(s, c, next) {
      if (Object.hasOwn(mocks, s))
        return {
          shortCircuit: true,
          url: "data:text/javascript," + encodeURIComponent(mocks[s]),
        };
      if (s === "next/server") return next("next/server.js", c);
      if (s.startsWith("@/"))
        return {
          shortCircuit: true,
          url: pathToFileURL(resolve(s.slice(2) + ".ts")).href,
        };
      return next(s, c);
    },
  });
  const { scannerEndpoint } = await import("../../lib/server/gate-scanner.ts");
  return { db, manager, staff, event, assignment, scannerEndpoint };
}
