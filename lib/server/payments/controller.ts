import { createCipheriv, randomBytes } from "node:crypto";
import { requireAuth, requireRole, requireAnyRole } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import { apiOk, handleApiError } from "@/lib/server/response";
import {
  requireUuid,
  requireNonEmptyString,
  isRecord,
} from "@/lib/server/validation";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import * as gateway from "./gateway";
import { receipt } from "./receipt";

type Operation =
  | "clientStages"
  | "events"
  | "summary"
  | "deposit"
  | "balance"
  | "history"
  | "detail"
  | "status"
  | "receipt"
  | "retry"
  | "notify"
  | "vendorHistory"
  | "totals"
  | "milestones"
  | "vendorReceipt"
  | "payouts"
  | "payoutHistory"
  | "accounts"
  | "account"
  | "all"
  | "statistics"
  | "inspect"
  | "allStages"
  | "allPayouts"
  | "schedule"
  | "approve"
  | "release"
  | "refund"
  | "reconcile";
const limits = new Map<string, { until: number; count: number }>();
function limit(key: string, max: number) {
  const now = Date.now();
  if (limits.size > 5000)
    for (const [k, v] of limits) if (v.until < now) limits.delete(k);
  const v = limits.get(key);
  if (!v || v.until < now) limits.set(key, { count: 1, until: now + 60000 });
  else if (++v.count > max)
    throw new AppError("Too many requests.", 429, "BAD_REQUEST");
}
function invalid(): never {
  throw new AppError("Invalid payment request.", 400, "VALIDATION_ERROR");
}
function forbidden(): never {
  throw new AppError("Access denied.", 403, "FORBIDDEN");
}
function missing(): never {
  throw new AppError("Payment record not found.", 404, "NOT_FOUND");
}
function rate(value: string | undefined, fallback: number) {
  const n = Number(value ?? fallback);
  if (!Number.isInteger(n) || n < 0 || n > 10000) throw Error();
  return n;
}
async function read(req: Request, type: string) {
  if (
    req.headers.get("content-type")?.split(";")[0].trim() !== type ||
    !req.body
  )
    invalid();
  const reader = req.body.getReader(),
    decoder = new TextDecoder();
  let text = "",
    size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    if ((size += value.length) > 16384) {
      await reader.cancel();
      invalid();
    }
    text += decoder.decode(value, { stream: true });
  }
}
async function body(req: Request, keys: string[]) {
  let data: unknown;
  try {
    data = JSON.parse(await read(req, "application/json"));
  } catch {
    invalid();
  }
  if (!isRecord(data) || Object.keys(data).some((k) => !keys.includes(k)))
    invalid();
  return (key: string, max = 150) => requireNonEmptyString(data[key], key, max);
}
function check(
  error: {
    code: string;
    message: string;
    details?: string;
    hint?: string;
  } | null,
) {
  if (!error) return;
  if (error.message === "missing") missing();
  if (error.message === "mismatch") invalid();
  if (["P0001", "P0002", "P0003", "23505", "23514"].includes(error.code))
    throw new AppError(
      "Payment state, funds or configuration prevent this action.",
      409,
      "CONFLICT",
    );
  console.error("[payments/controller] Supabase error:", {
    code: error.code,
    message: error.message,
    details: error.details,
    hint: error.hint,
  });
  throw new AppError(
    `Payment database unavailable (${error.code}: ${error.message}).`,
  );
}

export function endpoint(
  op: Operation,
  scope: "admin" | "payments" | "vendor",
) {
  return async function handler(
    req: Request,
    ctx: { params: Promise<Record<string, string>> },
  ) {
    try {
      const db = createAdminSupabaseClient();
      async function rpc(name: string, args: Record<string, unknown>) {
        const { data, error } = await db.rpc(name, args);
        check(error);
        return data;
      }
      if (op === "notify") {
        limit("webhook", 600);
        const input = gateway.verify(
          new URLSearchParams(
            await read(req, "application/x-www-form-urlencoded"),
          ),
        );
        if (!input) invalid();
        requireUuid(input.ord, "order_id");
        return apiOk(await rpc("pay_notify", input));
      }
      const user = await requireAuth(),
        actor = user.user_id;
      if (user.account_status !== "active") forbidden();
      limit(actor + req.method, req.method === "GET" ? 120 : 20);
      if (
        req.method === "POST" &&
        req.headers.has("origin") &&
        req.headers.get("origin") !==
          (process.env.PAYMENT_ORIGIN || new URL(req.url).origin)
      )
        forbidden();
      const params = await ctx.params;
      const id = (key: string) => requireUuid(params[key], key);
      const admin = scope === "admin",
        vendor = scope === "vendor";
      if (admin) {
        requireAnyRole(user, ["event_manager", "office_staff"]);
        const permission = ["schedule", "approve", "release", "allStages"].includes(op)
          ? "payments.authorize_release"
          : op === "refund"
            ? "refunds.approve"
            : "payments.review";
        const session = await createServerSupabaseClient();
        const { data, error } = await session.rpc("has_permission", {
          p_permission_name: permission,
        });
        if (error || data !== true) forbidden();
        if (
          user.roles.includes("office_staff") &&
          !user.roles.includes("event_manager")
        ) {
          const { data: staff } = await db
            .from("staff_profiles")
            .select("staff_id")
            .eq("user_id", actor)
            .eq("staff_status", "active")
            .maybeSingle();
          if (!staff) forbidden();
        }
      } else if (vendor) {
        requireRole(user, "vendor");
        if (!user.vendor_id) forbidden();
      } else {
        requireRole(user, "client");
        if (!user.client_id) forbidden();
      }

      if (op === "deposit" || op === "balance" || op === "retry") {
        const get = await body(
          req,
          op === "retry"
            ? ["address", "city", "phone"]
            : ["bookingId", "address", "city", "phone"],
        );
        const token = requireUuid(
          req.headers.get("idempotency-key"),
          "Idempotency-Key",
        );
        const [first_name, ...rest] = user.full_name.trim().split(/\s+/);
        const customer = {
          first_name,
          last_name: rest.join(" ") || first_name,
          email: user.email,
          phone: get("phone", 25),
          address: get("address"),
          city: get("city"),
          country: "Sri Lanka",
        };
        if (!/^[+0-9 ()-]{7,25}$/.test(customer.phone)) invalid();
        try {
          gateway.config();
        } catch {
          throw new AppError(
            "PayHere Sandbox is not configured. No payment was started.",
            503,
          );
        }
        const order = await rpc("pay_start", {
          actor,
          booking:
            op === "retry" ? null : requireUuid(get("bookingId"), "bookingId"),
          stage: op === "deposit" ? "deposit_20" : "balance_80",
          token,
          retry: op === "retry" ? id("paymentId") : null,
          vat: rate(process.env.PAYMENT_VAT_BPS, 1800),
          fee: rate(process.env.PAYMENT_FEE_BPS, 0),
        });
        return apiOk(gateway.checkout(order, customer));
      }
      if (op === "vendorReceipt") {
        const payoutId = id("payoutId");
        const { data: p, error } = await db
          .from("pay_stages")
          .select("*")
          .eq("payout_id", payoutId)
          .eq("user_id", actor)
          .eq("payout_status", "transferred")
          .maybeSingle();
        check(error);
        if (!p || !p.transferred_at) missing();
        return new Response(
          receipt(payoutId, {
            Vendor: p.business_name,
            Event: p.event_name,
            Stage: p.milestone_name,
            "Gross LKR": p.amount,
            "Commission LKR": p.commission_amount,
            "Net LKR": p.net,
            Transferred: p.transferred_at,
          }),
          {
            headers: {
              "Cache-Control": "private, no-store",
              "Content-Type": "application/pdf",
              "Content-Disposition":
                'attachment; filename="Payout-' + payoutId + '.pdf"',
            },
          },
        );
      }
      if (op === "account" || op === "accounts") {
        const table = db.from("payout_accounts"),
          fields = "payout_account_id,bank_name,account_holder,is_active";
        if (op === "accounts") {
          const { data, error } = await table
            .select(fields)
            .eq("vendor_id", user.vendor_id);
          check(error);
          return apiOk(data);
        }
        const get = await body(req, ["bank", "holder", "reference"]);
        const iv = randomBytes(12),
          key = Buffer.from(process.env.PAYOUT_KEY_BASE64 ?? "", "base64");
        if (key.length !== 32) throw Error();
        const cipher = createCipheriv("aes-256-gcm", key, iv);
        cipher.setAAD(Buffer.from(user.vendor_id!));
        const ciphertext = Buffer.concat([
          cipher.update(get("reference", 255), "utf8"),
          cipher.final(),
        ]);
        const encrypted_account_reference =
          "v1." +
          [iv, cipher.getAuthTag(), ciphertext]
            .map((x) => x.toString("base64"))
            .join(".");
        const { data, error } = await table
          .insert({
            vendor_id: user.vendor_id,
            bank_name: get("bank"),
            account_holder: get("holder"),
            encrypted_account_reference,
            is_active: false,
          })
          .select(fields)
          .single();
        check(error);
        return apiOk(data, 201);
      }
      if (op === "schedule" || op === "approve" || op === "release") {
        const schedule = (process.env.PAYMENT_STAGES ?? "20,50,30")
          .split(",")
          .map(Number);
        if (
          schedule.length !== 3 ||
          schedule.some((n) => ![20, 30, 50].includes(n)) ||
          schedule.reduce((a, b) => a + b, 0) !== 100
        )
          throw Error();
        return apiOk(
          await rpc("pay_vendor", {
            actor,
            item: id(op === "schedule" ? "assignmentId" : "milestoneId"),
            op,
            rate: rate(process.env.PAYMENT_COMMISSION_BPS, 0),
            schedule,
          }),
        );
      }
      if (
        [
          "detail",
          "status",
          "receipt",
          "inspect",
          "refund",
          "reconcile",
        ].includes(op)
      ) {
        const ord = id("paymentId");
        let query = db.from("pay_history").select("*").eq("payment_id", ord);
        if (!admin) query = query.eq("user_id", actor);
        const { data: p, error } = await query.maybeSingle();
        check(error);
        if (!p) missing();
        if (op === "status")
          return apiOk({
            paymentId: ord,
            status: p.payment_status,
            paidAt: p.paid_at,
          });
        if (op === "receipt") {
          if (p.payment_status !== "succeeded") missing();
          const { data: r, error: e } = await db
            .from("receipts")
            .select("receipt_number,payment_snapshot")
            .eq("payment_id", ord)
            .maybeSingle();
          check(e);
          if (!r?.payment_snapshot) missing();
          return new Response(receipt(r.receipt_number, r.payment_snapshot), {
            headers: {
              "Content-Type": "application/pdf",
              "Cache-Control": "private, no-store",
              "Content-Disposition":
                'attachment; filename="EventHub-' + ord + '.pdf"',
            },
          });
        }
        if (op === "refund" || op === "reconcile") {
          if (p.provider !== "payhere_sandbox") invalid();
          const verified = await gateway.received(ord);
          if (Number(verified.gross) !== p.amount) invalid();
          if (op === "reconcile")
            return apiOk(await rpc("pay_notify", verified));
          if (verified.txn !== p.provider_payment_id) invalid();
          const reason_text = (await body(req, ["reason"]))("reason", 250);
          const args = { actor, ord, reason_text };
          await rpc("pay_refund", { ...args, result: "approved", ref: null });
          const result = await gateway.refund(verified.txn, reason_text);
          return apiOk(await rpc("pay_refund", { ...args, ...result }));
        }
        return apiOk(p);
      }
      if (op === "clientStages") {
        const eventId = id("eventId");
        const { data: owned, error: ownershipError } = await db
          .from("pay_bookings")
          .select("booking_id")
          .eq("user_id", actor)
          .eq("event_id", eventId)
          .limit(1);
        check(ownershipError);
        if (!owned?.length) missing();
        const { data, error } = await db
          .from("pay_stages")
          .select(
            "event_vendor_assignment_id,business_name,agreed_price,milestone_name,percentage,amount,milestone_status",
          )
          .eq("event_id", eventId)
          .neq("milestone_status", "cancelled");
        check(error);
        return apiOk({ items: data, total: data?.length ?? 0 });
      }
      const stages = vendor || op === "allPayouts" || op === "allStages",
        events = op === "events" || op === "summary";
      const table =
        op === "statistics"
          ? "pay_statistics"
          : op === "totals"
            ? "pay_totals"
            : stages
              ? "pay_stages"
              : events
                ? "pay_bookings"
                : "pay_history";
      let query = db
        .from(op === "allPayouts" ? "pay_finance" : table)
        .select("*", { count: "exact" });
      if (!admin) query = query.eq("user_id", actor);
      if (op === "summary") query = query.eq("event_id", id("eventId"));
      if (op === "statistics" || op === "totals") {
        const { data, error } = await query;
        check(error);
        return apiOk(data);
      }
      const payouts = ["payouts", "payoutHistory", "allPayouts"].includes(op);
      if (payouts) query = query.not("payout_id", "is", null);
      const search = new URL(req.url).searchParams;
      const page = Number(search.get("page") ?? 1),
        size = Number(search.get("limit") ?? 25);
      if (
        !Number.isInteger(page) ||
        page < 1 ||
        page > 10000 ||
        !Number.isInteger(size) ||
        size < 1 ||
        size > 100
      )
        invalid();
      if (op === "history" && search.has("bookingId"))
        query = query.eq(
          "booking_id",
          requireUuid(search.get("bookingId"), "bookingId"),
        );
      const term = search.get("q"),
        status = search.get("status");
      if (term) {
        if (!/^[\p{L}\p{N} .-]{1,80}$/u.test(term)) invalid();
        query = query.ilike("event_name", "%" + term + "%");
      }
      if (status) {
        if (!/^[a-z_]{1,30}$/.test(status)) invalid();
        query = query.eq(
          payouts
            ? "payout_status"
            : stages
              ? "milestone_status"
              : events
                ? "booking_status"
                : "payment_status",
          status,
        );
      }
      const sorts = events
        ? ["event_date", "total_amount", "event_name"]
        : stages
          ? ["event_name", "amount", "transferred_at"]
          : ["initiated_at", "amount", "event_name"];
      const sort = search.get("sort") ?? sorts[0];
      if (!sorts.includes(sort)) invalid();
      const { data, error, count } = await query
        .order(sort, { ascending: search.get("direction") === "asc" })
        .order(events ? "booking_id" : stages ? "milestone_id" : "payment_id")
        .range((page - 1) * size, page * size - 1);
      check(error);
      return apiOk({ items: data, page, limit: size, total: count });
    } catch (error) {
      return handleApiError(
        error instanceof AppError
          ? error
          : new AppError("Payment service unavailable.", 503),
      );
    }
  };
}
