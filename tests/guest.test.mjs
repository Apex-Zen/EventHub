import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openGuestStore } from "../lib/server/guest-store.mjs";

const details = {
  eventId: "w1", title: "Reception", guest: "Lahiru", venue: "Waters Edge",
  town: "Battaramulla", gate: "Main", closesAt: "2027-12-10T12:00:00Z",
  startsAt: "2027-12-11T12:00:00Z", expiresAt: "2027-12-12T12:00:00Z",
};
const deadline = Date.parse(details.closesAt);
const now = deadline - 1000;
const expiry = Date.parse(details.expiresAt);

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "eventhub-guests-"));
  const store = openGuestStore(dir);
  t.after(() => {
    store.close();
    rmSync(dir, {recursive: true, force: true});
  });
  return { store, code: store.issue(details), dir };
}

test("personal links persist and only affect the intended guest", t => {
  const {store, code, dir} = fixture(t);
  const other = store.issue(details);
  assert.match(code, /^[\w-]{32}$/);
  assert.notEqual(code, other);
  assert.equal(store.read("unknown",now), null);
  assert.throws(() => store.respond(code,"maybe",now));
  store.respond(code,"no",now);
  const second = openGuestStore(dir);
  try {
    assert.equal(second.read(code,now).answer,"no");
    assert.equal(second.read(other,now).answer,null);
    assert.equal(second.report("w1").length,2);
  } finally {
    second.close();
  }
});

test("retry keeps a pass, decline revokes it, reacceptance rotates it", t => {
  const {store, code} = fixture(t);
  const first = store.respond(code,"yes",now).pass;
  assert.match(first,/^[\w-]{16}$/);
  assert.equal(store.respond(code,"yes",now).pass,first);
  assert.equal(store.respond(code,"no",now).pass,null);
  const next = store.respond(code,"yes",now).pass;
  assert.notEqual(next,first);
  assert.equal(store.admit("w1",first,now),false);
  assert.equal(store.admit("other",next,now),false);
  assert.equal(store.admit("w1",next,now),true);
  assert.equal(store.admit("w1",next,now),false);
  assert.equal(store.respond(code,"no",now).answer,"yes");
  assert.equal(store.read(code,now).used,true);
});

test("deadline freezes replies, expiration ends access and entry", t => {
  const {store,code} = fixture(t);
  const {pass} = store.respond(code,"yes",now);
  assert.equal(store.respond(code,"no",deadline).pass,pass);
  assert.equal(store.read(code,deadline).closed,true);
  assert.equal(store.read(code,expiry),null);
  assert.equal(store.admit("w1",pass,expiry),false);
  assert.throws(() => store.issue({...details, expiresAt: details.closesAt}));
});
