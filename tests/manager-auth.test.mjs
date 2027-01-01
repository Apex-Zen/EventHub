import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import ts from "typescript";

function loadApi(fetchImpl, stages = []) {
  const source = fs.readFileSync(
    new URL("../services/eventManagerDashboardApi.ts", import.meta.url),
    "utf8",
  );
  const js = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const api = {};
  new Function("require", "exports", "fetch", js)(
    (name) => {
      if (name === "@/services/managerApi") return {};
      if (name === "@/services/paymentApi") {
        return { rows: async () => stages };
      }
      if (name === "@/services/financeApi") {
        return {
          formatLkr: (amount) =>
            `LKR ${new Intl.NumberFormat("en-LK", {
              maximumFractionDigits: 0,
            }).format(amount)}`,
        };
      }
      throw new Error(`Unexpected import: ${name}`);
    },
    api,
    fetchImpl,
  );
  return api;
}

test("Manager dashboard profile uses the authenticated public profile name", async () => {
  const requests = [];
  const api = loadApi(async (url, options) => {
    requests.push([url, options]);
    return Response.json({
      success: true,
      data: {
        user: {
          full_name: "Monari Gayathma",
          email: "monari@example.org",
          phone: "+94770000000",
          profile_image: null,
          roles: ["event_manager"],
          account_status: "active",
        },
        redirectTo: "/admin/dashboard",
      },
    });
  });

  assert.equal(await api.getEventManagerName(), "Monari Gayathma");
  assert.equal(requests[0][0], "/api/auth/me");
  assert.equal(requests[0][1].cache, "no-store");
  assert.equal(requests[0][1].credentials, "same-origin");
  assert.deepEqual(await api.getEventManagerProfile(), {
    full_name: "Monari Gayathma",
    email: "monari@example.org",
    phone: "+94770000000",
    profile_image: null,
    roles: ["event_manager"],
  });
});

test("Manager commission summary uses current payout and held milestone records", async () => {
  const now = new Date();
  const monthDate = new Date(
    now.getFullYear(),
    now.getMonth(),
    15,
    12,
  ).toISOString();
  const api = loadApi(
    async () => Response.json({ success: true, data: {} }),
    [
      {
        payout_id: "paid",
        payout_status: "transferred",
        transferred_at: monthDate,
        queued_at: null,
        amount: 70000,
        commission_amount: 7000,
        net: 63000,
        milestone_status: "released",
      },
      {
        payout_id: null,
        payout_status: null,
        transferred_at: null,
        queued_at: null,
        amount: 10000,
        commission_amount: null,
        net: null,
        milestone_status: "held",
      },
    ],
  );

  assert.deepEqual(await api.getEventManagerCommission(), {
    grossBookings: "LKR 70,000",
    commission: "LKR 7,000",
    paidOutVendors: "LKR 63,000",
    heldInEscrow: "LKR 10,000",
    commissionRateText: "Commission this month",
  });
});

test("Manager commission summary is empty when no payout or held records exist", async () => {
  const api = loadApi(
    async () => Response.json({ success: true, data: {} }),
    [],
  );
  assert.equal(await api.getEventManagerCommission(), null);
});

test("Manager dashboard profile rejects inactive, non-Manager, and malformed sessions", async () => {
  for (const user of [
    { full_name: "Name", roles: ["event_manager"], account_status: "suspended" },
    { full_name: "Name", roles: ["client"], account_status: "active" },
    { full_name: "Name", roles: null, account_status: "active" },
    { full_name: "  ", roles: ["event_manager"], account_status: "active" },
  ]) {
    const api = loadApi(async () => Response.json({
      success: true,
      data: { user, redirectTo: "/admin/dashboard" },
    }));
    await assert.rejects(api.getEventManagerName(), /profile is unavailable/);
  }
});

test("Manager API authorization requires an active Manager role", () => {
  const errors = {};
  class AppError extends Error {
    constructor(message, status, code) {
      super(message);
      this.status = status;
      this.code = code;
    }
  }
  const source = fs.readFileSync(
    new URL("../lib/server/auth.ts", import.meta.url),
    "utf8",
  );
  const js = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  new Function("require", "exports", js)(
    (name) => {
      if (name === "@/lib/server/errors") return { AppError };
      if (name === "@/lib/supabase/server") return {};
      throw new Error(`Unexpected import: ${name}`);
    },
    errors,
  );

  const manager = { account_status: "active", roles: ["event_manager"] };
  assert.doesNotThrow(() => errors.requireActiveRole(manager, "event_manager"));
  assert.throws(
    () =>
      errors.requireActiveRole(
        { ...manager, account_status: "pending" },
        "event_manager",
      ),
    { status: 403, code: "ACCOUNT_INACTIVE" },
  );
  assert.throws(
    () =>
      errors.requireActiveRole(
        { ...manager, roles: ["client"] },
        "event_manager",
      ),
    { status: 403, code: "FORBIDDEN" },
  );
});
