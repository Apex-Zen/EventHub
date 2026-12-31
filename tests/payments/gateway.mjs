import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  checkout,
  verify,
  received,
  refund,
} from "../../lib/server/payments/gateway.ts";
import { receipt } from "../../lib/server/payments/receipt.ts";

const secret = crypto.randomUUID();
Object.assign(process.env, {
  PAYHERE_MERCHANT_ID: "123456",
  PAYHERE_MERCHANT_SECRET: secret,
  PAYMENT_ORIGIN: "https://example.test",
  PAYHERE_APP_ID: "test",
  PAYHERE_APP_SECRET: secret,
});
const order_id = crypto.randomUUID();
const hash = (s) => createHash("md5").update(s).digest("hex").toUpperCase();
// Test-only adapter, never reachable through an API route.
function sandboxNotification(status_code = "2") {
  return new URLSearchParams({
    merchant_id: "123456",
    payment_id: "123",
    order_id,
    payhere_amount: "20.00",
    payhere_currency: "LKR",
    status_code,
    md5sig: hash("123456" + order_id + "20.00LKR" + status_code + hash(secret)),
  });
}
test("hosted checkout only exposes signed fields", () => {
  const result = checkout({ order_id, amount: "20.00", items: "test" }, {});
  assert.equal(result.url, "https://sandbox.payhere.lk/pay/checkout");
  assert.equal(
    result.fields.hash,
    hash("123456" + order_id + "20.00LKR" + hash(secret)),
  );
  for (const link of [result.fields.return_url, result.fields.cancel_url]) {
    assert.equal(new URL(link).searchParams.get("paymentId"), order_id);
    assert(!link.includes("paidAt"));
  }
  assert(!JSON.stringify(result).includes(secret));
});
test("sandbox callbacks and invalid signatures", () => {
  for (const code of ["2", "0", "-1", "-2", "-3"])
    assert.equal(verify(sandboxNotification(code)).code, code);
  for (const field of [
    "merchant_id",
    "order_id",
    "payhere_amount",
    "payhere_currency",
    "status_code",
    "md5sig",
  ]) {
    const form = sandboxNotification();
    form.set(field, field === "payhere_amount" ? "21.00" : "invalid");
    assert.equal(verify(form), null);
  }
  const duplicate = sandboxNotification();
  duplicate.append("order_id", order_id);
  assert.equal(verify(duplicate), null);
});
test("retrieval and full refund use only sandbox endpoints", async (t) => {
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert(url.startsWith("https://sandbox.payhere.lk/merchant/v1/"));
    if (url.endsWith("/token")) return Response.json({ access_token: "test" });
    if (url.endsWith("/refund")) {
      assert.equal(JSON.parse(options.body).payment_id, "123");
      return Response.json({ status: 1, data: "456" });
    }
    return Response.json({
      status: 1,
      data: [
        {
          order_id,
          status: "RECEIVED",
          currency: "LKR",
          payment_id: 123,
          amount: 20,
        },
      ],
    });
  });
  const match = await received(order_id);
  assert.deepEqual(await refund(match.txn, "test"), {
    result: "processed",
    ref: "456",
  });
});
test("receipt byte offsets and text escaping", () => {
  const pdf = receipt("EH-" + order_id, { Customer: "A (B)", Total: 10 });
  assert(pdf.includes("A \\(B\\)"));
  assert.equal(
    pdf.indexOf("xref"),
    Number(pdf.split("startxref\n")[1].split("\n")[0]),
  );
});
