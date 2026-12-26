import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
for (const k of Object.keys(process.env))
  if (/SUPABASE|PAYHERE|PAYMENT_|PAYOUT_/.test(k)) delete process.env[k];
globalThis.fetch = () => {
  throw Error("External fetch disabled");
};
const secret = crypto.randomUUID();
Object.assign(process.env, {
  PAYHERE_MERCHANT_ID: "123456",
  PAYHERE_MERCHANT_SECRET: secret,
  PAYMENT_ORIGIN: "https://offline.invalid",
});
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
const { PGlite } = createRequire(import.meta.url)("@electric-sql/pglite");
const db = new PGlite();
const id = () => crypto.randomUUID();
const query = async (sql, ...params) => (await db.query(sql, params)).rows[0];
const actor = id(),
  booking = "11111111-1111-4111-8111-111111111111",
  assignment = id(),
  vendor = id(),
  event = id(),
  pkg = id(),
  client = id(),
  cat = id(),
  service = id();

await db.exec(
  "create schema auth; create table auth.users(id uuid primary key); create role anon; create role authenticated; create role service_role bypassrls; create function auth.uid() returns uuid language sql as $$ select null::uuid $$;",
);
for (const file of readdirSync("database/migrations")
  .filter((s) => /^00[1-9]|^010/.test(s))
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
await db.exec(
  "grant usage on schema public to service_role; grant select,insert,update on all tables in schema public to service_role; set role service_role;",
);
// Replace only the two Supabase transports. Use actual validators and role guards.
const modules = {
  "@/lib/supabase/admin":
    "export const createAdminSupabaseClient=()=>globalThis.store",
  "@/lib/supabase/server":
    "export const createServerSupabaseClient=async()=>globalThis.session",
};
registerHooks({
  resolve(s, ctx, next) {
    if (Object.hasOwn(modules, s))
      return {
        shortCircuit: true,
        url: "data:text/javascript," + encodeURIComponent(modules[s]),
      };
    if (s.startsWith("@/"))
      return {
        shortCircuit: true,
        url: pathToFileURL(resolve(s.slice(2) + ".ts")).href,
      };
    if (s === "next/server") return next("next/server.js", ctx);
    if (["./gateway", "./receipt"].includes(s)) return next(s + ".ts", ctx);
    return next(s, ctx);
  },
});
const { endpoint } = await import("../../../lib/server/payments/controller.ts");
const uid = actor;
let role = "client",
  loggedIn = true;
globalThis.session = {
  auth: {
    getUser: async () => ({ data: { user: loggedIn ? { id: uid } : null } }),
  },
  rpc: async () => ({ data: false }),
  from(table) {
    const rows = {
      users: {
        user_id: uid,
        auth_user_id: uid,
        account_status: "active",
        full_name: "A B",
        email: "a@example.test",
      },
      clients: { client_id: client },
      vendors: { vendor_id: uid },
      user_roles: [{ roles: { role_name: role } }],
    };
    return {
      select() {
        return this;
      },
      eq() {
        return this;
      },
      maybeSingle() {
        return { data: rows[table] };
      },
      then(cb) {
        cb({ data: rows[table] });
      },
    };
  },
};

globalThis.store = {
  async rpc(name, args) {
    const keys = {
      pay_start: ["actor", "booking", "stage", "token", "retry", "vat", "fee"],
      pay_notify: ["ord", "txn", "gross", "code"],
    }[name];
    if (!keys) throw Error();
    try {
      return {
        data: (
          await query(
            "select " +
              name +
              "(" +
              keys.map((_, i) => "$" + (i + 1)).join(",") +
              ") as result",
            ...keys.map((k) => args[k]),
          )
        ).result,
      };
    } catch (error) {
      return { error };
    }
  },
  from(table) {
    if (!["pay_history", "receipts"].includes(table)) throw Error();
    const filters = {};
    return {
      select() {
        return this;
      },
      eq(k, v) {
        filters[k] = v;
        return this;
      },
      async maybeSingle() {
        return {
          data:
            table === "receipts"
              ? await query(
                  "select * from receipts where payment_id=$1",
                  filters.payment_id,
                )
              : await query(
                  "select * from pay_history where payment_id=$1 and user_id=$2",
                  filters.payment_id,
                  filters.user_id,
                ),
        };
      },
    };
  },
};
const md5 = (s) => createHash("md5").update(s).digest("hex").toUpperCase();
const origin = "http://127.0.0.1:47831";
async function handle(req) {
  const path = req.url,
    method = req.method;
  const call = (op, init = {}, params = {}) =>
    endpoint(op, "payments")(new Request(origin + path, { method, ...init }), {
      params: Promise.resolve(params),
    });
  if (method === "GET" && path === "/local/booking")
    return Response.json(await query("select * from pay_bookings"));
  if (
    method === "POST" &&
    ["/api/payments/deposit", "/api/payments/balance"].includes(path)
  ) {
    let body = "";
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 16384) return new Response(null, { status: 413 });
    }
    const response = await call(path.split("/").pop(), {
      headers: {
        "content-type": "application/json",
        "idempotency-key": req.headers["idempotency-key"] || "",
      },
      body,
    });
    if (!response.ok) return response;
    const {
      data: { fields },
    } = await response.json();
    return Response.json({
      success: true,
      offline: true,
      paymentId: fields.order_id,
      amount: fields.amount,
      currency: fields.currency,
    });
  }
  const match = path.match(
    /^\/(local|api\/payments)\/([a-f0-9-]{36})\/(success|fail|status|receipt)$/,
  );
  if (match) {
    const [, scope, ord, op] = match;
    if (
      scope === "api/payments" &&
      method === "GET" &&
      ["status", "receipt"].includes(op)
    )
      return call(op, {}, { paymentId: ord });
    if (
      scope === "local" &&
      method === "POST" &&
      ["success", "fail"].includes(op)
    ) {
      const p = await query(
        "select amount::text gross from payments where payment_id=$1",
        ord,
      );
      if (!p) return new Response(null, { status: 404 });
      const code = op === "success" ? "2" : "-2";
      const body = new URLSearchParams({
        order_id: ord,
        merchant_id: "123456",
        payment_id: String(Date.now()),
        status_code: code,
        payhere_currency: "LKR",
        payhere_amount: p.gross,
        md5sig: md5("123456" + ord + p.gross + "LKR" + code + md5(secret)),
      });
      return call("notify", { body });
    }
  }
  return new Response("Unknown offline route", { status: 404 });
}
if (process.argv.includes("--check")) {
  const { item } = JSON.parse(
    readFileSync("docs/payments/Offline.postman_collection.json", "utf8"),
  );
  let paymentId;
  for (const { request: r, name } of item) {
    const req = Object.assign(r.body ? [r.body.raw] : [], {
      url: r.url.replace(origin, "").replace("{{paymentId}}", paymentId),
      method: r.method,
      headers: { "idempotency-key": id() },
    });
    const res = await handle(req);
    const data = await res.text();
    if (!res.ok) throw Error(name + data);
    if (r.body) paymentId = JSON.parse(data).paymentId;
    console.log(name, res.status, data.slice(0, 90));
  }
  await db.close();
} else
  createServer(async (req, res) => {
    if (req.headers.host !== "127.0.0.1:47831" || req.headers.origin) {
      res.writeHead(403).end();
      return;
    }
    try {
      const response = await handle(req);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch {
      res.writeHead(400).end("Invalid offline request");
    }
  }).listen(47831, "127.0.0.1", () =>
    console.log("Offline payments ready at " + origin + "/local/booking"),
  );
