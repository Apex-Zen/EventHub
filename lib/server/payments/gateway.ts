import { createHash, timingSafeEqual } from "node:crypto";
const sandbox = "https://sandbox.payhere.lk";
const md5 = (s: string) =>
  createHash("md5").update(s).digest("hex").toUpperCase();
export function config() {
  const {
    PAYHERE_MERCHANT_ID: merchant,
    PAYHERE_MERCHANT_SECRET: secret,
    PAYMENT_ORIGIN: origin,
  } = process.env;
  if (
    !merchant ||
    !secret ||
    !origin ||
    new URL(origin).origin !== origin ||
    !origin.startsWith("https://")
  )
    throw Error("Sandbox configuration missing");
  return { merchant, secret, origin };
}
export function checkout(
  order: { order_id: string; amount: string; items: string },
  customer: Record<string, string>,
) {
  const { merchant, secret, origin } = config();
  return {
    url: sandbox + "/pay/checkout",
    fields: {
      ...customer,
      ...order,
      merchant_id: merchant,
      currency: "LKR",
      return_url:
        origin +
        "/payment-progress?paymentId=" +
        encodeURIComponent(order.order_id),
      cancel_url:
        origin +
        "/payment-progress?paymentId=" +
        encodeURIComponent(order.order_id) +
        "&cancelled=1",
      notify_url: origin + "/api/payments/payhere/notify",
      hash: md5(merchant + order.order_id + order.amount + "LKR" + md5(secret)),
    },
  };
}
export function verify(form: URLSearchParams) {
  const { merchant, secret } = config();
  const [mid, ord, txn, gross, currency, code, sig] = [
    "merchant_id",
    "order_id",
    "payment_id",
    "payhere_amount",
    "payhere_currency",
    "status_code",
    "md5sig",
  ].map((k) => (form.getAll(k).length === 1 ? form.get(k)! : ""));
  if (
    mid !== merchant ||
    currency !== "LKR" ||
    !/^\d{1,10}\.\d{2}$/.test(gross) ||
    !/^\d{1,25}$/.test(txn) ||
    !["2", "0", "-1", "-2", "-3"].includes(code) ||
    !/^\w{8}-\w{4}-\w{4}-\w{4}-\w{12}$/.test(ord) ||
    !/^[A-Fa-f0-9]{32}$/.test(sig)
  )
    return null;
  const expected = md5(mid + ord + gross + currency + code + md5(secret));
  if (!timingSafeEqual(Buffer.from(expected), Buffer.from(sig.toUpperCase())))
    return null;
  return { ord, txn, gross, code };
}
async function merchantApi(path: string, body?: unknown) {
  const { PAYHERE_APP_ID: id, PAYHERE_APP_SECRET: secret } = process.env;
  if (!id || !secret) throw Error("Merchant API disabled");
  const base = sandbox + "/merchant/v1/";
  const options = {
    signal: AbortSignal.timeout(12000),
    redirect: "error" as const,
    cache: "no-store" as const,
  };
  const auth = await fetch(base + "oauth/token", {
    ...options,
    method: "POST",
    headers: {
      Authorization:
        "Basic " + Buffer.from(id + ":" + secret).toString("base64"),
    },
    body: new URLSearchParams({ grant_type: "client_credentials" }),
  });
  if (!auth.ok) throw Error("Token failed");
  const token = (await auth.json()).access_token;
  if (!token) throw Error("Token missing");
  const res = await fetch(base + path, {
    ...options,
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw Error("Provider unavailable");
  return res.json();
}
export async function received(ord: string) {
  const response = await merchantApi(
    "payment/search?order_id=" + encodeURIComponent(ord),
  );
  if (response.status !== 1 || !Array.isArray(response.data))
    throw Error("Search failed");
  const matches = response.data.filter(
    (p: Record<string, unknown>) =>
      p.order_id === ord && p.currency === "LKR" && p.status === "RECEIVED",
  );
  if (
    matches.length !== 1 ||
    !/^\d+$/.test(String(matches[0].payment_id)) ||
    !/^\d{1,10}(\.\d{1,2})?$/.test(String(matches[0].amount))
  )
    throw Error("Review required");
  return {
    ord,
    txn: String(matches[0].payment_id),
    gross: String(matches[0].amount),
    code: "2",
  };
}
export async function refund(transaction: string, reason: string) {
  const response = await merchantApi("payment/refund", {
    payment_id: transaction,
    description: reason,
  });
  const status = response.status ?? response.status_code;
  if (status === 1 && response.data)
    return { result: "processed", ref: String(response.data) };
  if (status === -1 || status === 0) return { result: "failed", ref: null };
  throw Error("Review required");
}
