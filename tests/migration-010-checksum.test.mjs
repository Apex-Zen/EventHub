import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const root = fileURLToPath(new URL("../", import.meta.url));
const migration = fs.readFileSync(
  `${root}database/migrations/010_event_manager_enhancements.sql`,
  "utf8",
);
const verification = fs.readFileSync(
  `${root}database/verification/verify_event_manager_database.sql`,
  "utf8",
);

const policyMarkerPrefix =
  "EventHub Migration 010: authorized event conversation creation; check_md5=";
const constraintMarkerPrefix =
  "EventHub Migration 010 managed constraint; check_md5=";

// This mirrors Migration 010 exactly. PostgreSQL's pg_get_expr() supplies the
// canonical deparse; the migration removes only these optional helper prefixes.
function normalizePolicyExpression(expression) {
  return expression
    .replaceAll("public.current_user_id(", "current_user_id(")
    .replaceAll("public.has_permission(", "has_permission(")
    .replaceAll("public.current_client_id(", "current_client_id(")
    .replaceAll("public.current_vendor_id(", "current_vendor_id(")
    .replaceAll("public.is_assigned_to_event(", "is_assigned_to_event(");
}

function md5(value) {
  return createHash("md5").update(value).digest("hex");
}

function makeMarker(prefix, expression, normalize = (value) => value) {
  return `${prefix}${md5(normalize(expression))}`;
}

function markerMatches(marker, prefix, expression, normalize = (value) => value) {
  if (typeof marker !== "string" || marker.length !== prefix.length + 32) return false;
  if (!marker.startsWith(prefix)) return false;

  const hash = marker.slice(prefix.length);
  return /^[0-9a-f]{32}$/.test(hash) && hash === md5(normalize(expression));
}

test("the five optional public helper prefixes normalize consistently", () => {
  const qualified =
    "public.current_user_id() IS NOT NULL AND public.has_permission('events.manage_all') AND public.current_client_id() IS NOT NULL AND public.current_vendor_id() IS NOT NULL AND public.is_assigned_to_event(event_id)";
  const unqualified =
    "current_user_id() IS NOT NULL AND has_permission('events.manage_all') AND current_client_id() IS NOT NULL AND current_vendor_id() IS NOT NULL AND is_assigned_to_event(event_id)";

  assert.equal(
    md5(normalizePolicyExpression(qualified)),
    md5(normalizePolicyExpression(unqualified)),
  );
  assert.equal(
    normalizePolicyExpression("public.other_helper()"),
    "public.other_helper()",
  );
});

test("policy normalization preserves Boolean grouping and quoted whitespace", () => {
  const grouped =
    "public.current_user_id() IS NOT NULL AND (event_id IS NULL OR event_channel IS NULL)";
  const regrouped =
    "(public.current_user_id() IS NOT NULL AND event_id IS NULL) OR event_channel IS NULL";
  const quotedWithSpace = "has_permission('events.manage all')";
  const quotedWithoutSpace = "has_permission('events.manageall')";

  assert.notEqual(
    md5(normalizePolicyExpression(grouped)),
    md5(normalizePolicyExpression(regrouped)),
  );
  assert.notEqual(
    md5(normalizePolicyExpression(quotedWithSpace)),
    md5(normalizePolicyExpression(quotedWithoutSpace)),
  );
  assert.equal(
    normalizePolicyExpression(quotedWithSpace),
    quotedWithSpace,
  );
});

test("valid, malformed, and missing ownership markers are distinguished", () => {
  const expression =
    "public.current_user_id() IS NOT NULL AND (event_id IS NULL OR event_channel IS NULL)";
  const valid = makeMarker(policyMarkerPrefix, expression, normalizePolicyExpression);
  const validConstraint = makeMarker(
    constraintMarkerPrefix,
    "CHECK ((a IS NULL AND b IS NULL) OR (a IS NOT NULL AND b IS NOT NULL))",
  );

  assert.equal(
    markerMatches(valid, policyMarkerPrefix, expression, normalizePolicyExpression),
    true,
  );
  assert.equal(
    markerMatches(validConstraint, constraintMarkerPrefix, "CHECK ((a IS NULL AND b IS NULL) OR (a IS NOT NULL AND b IS NOT NULL))"),
    true,
  );
  assert.equal(
    markerMatches(`${valid}extra`, policyMarkerPrefix, expression, normalizePolicyExpression),
    false,
  );
  assert.equal(
    markerMatches(`${policyMarkerPrefix}${"A".repeat(32)}`, policyMarkerPrefix, expression, normalizePolicyExpression),
    false,
  );
  assert.equal(markerMatches(null, policyMarkerPrefix, expression, normalizePolicyExpression), false);
  assert.equal(markerMatches(undefined, policyMarkerPrefix, expression, normalizePolicyExpression), false);
});

test("migration, rollback, and verification share the policy checksum expression", () => {
  for (const helper of [
    "current_user_id",
    "has_permission",
    "current_client_id",
    "current_vendor_id",
    "is_assigned_to_event",
  ]) {
    assert.ok(migration.includes(`'public.${helper}(', '${helper}('`));
    assert.ok(verification.includes(`'public.${helper}(', '${helper}('`));
  }

  assert.equal((migration.match(/v_policy_marker_prefix \|\| md5\(v_check_expression\)/g) ?? []).length, 1);
  assert.equal((migration.match(/v_policy_hash IS DISTINCT FROM md5\(v_check_expression\)/g) ?? []).length, 2);
  assert.equal((migration.match(/md5\(v_constraint_definition\)/g) ?? []).length, 4);
  assert.match(verification, /right\(obj_description\(p\.oid, 'pg_policy'\), 32\) = md5\(deparsed\.check_expression\)/);
  assert.match(verification, /length\(obj_description\(p\.oid, 'pg_policy'\)\)[\s\S]*\+ 32/);
  assert.match(verification, /right\(obj_description\(p\.oid, 'pg_policy'\), 32\) ~ '\^\[0-9a-f\]\{32\}\$'/);
  assert.match(verification, /WHEN p\.oid IS NULL[\s\S]*OR obj_description\(p\.oid, 'pg_policy'\) IS NULL[\s\S]*THEN FALSE/);
});

test("check constraints require exact ownership markers tied to full deparsed definitions", () => {
  for (const constraintName of [
    "ck_conversations_event_channel",
    "ck_notifications_target_path_internal",
  ]) {
    assert.ok(migration.includes(`Constraint ${constraintName} has no verifiable Migration 010 definition marker`));
    assert.ok(migration.includes(`Constraint ${constraintName} definition does not match its Migration 010 marker`));
  }

  assert.equal((migration.match(/v_constraint_marker_prefix \|\| md5\(v_constraint_definition\)/g) ?? []).length, 2);
  assert.equal((migration.match(/v_constraint_hash IS DISTINCT FROM md5\(v_constraint_definition\)/g) ?? []).length, 2);
  assert.match(verification, /right\(obj_description\(c\.oid, 'pg_constraint'\), 32\) = md5\(pg_get_constraintdef\(c\.oid\)\)/);
  const constraintVerification = verification.slice(
    verification.indexOf("-- 2. New constraints."),
    verification.indexOf("-- 3. RLS enablement"),
  );
  assert.doesNotMatch(constraintVerification, /pg_get_constraintdef\(c\.oid\) ILIKE/);
});

test("legacy weak policy markers are not upgraded or accepted", () => {
  assert.doesNotMatch(
    migration,
    /v_policy_comment = 'EventHub Migration 010: authorized event conversation creation'/,
  );
  assert.match(migration, /Unsupported legacy Migration 010 policy marker/);
  assert.match(migration, /v_policy_hash IS DISTINCT FROM md5\(v_check_expression\)/);
  assert.match(verification, /md5\(deparsed\.check_expression\)/);
});

test("rollback constraint deletion is scoped by table, name, type, and definition marker", () => {
  const rollback = migration.slice(migration.indexOf("-- Rollback (run separately"));
  assert.match(rollback, /c\.conrelid = 'public\.conversations'::regclass[\s\S]*c\.conname = 'fk_conversations_event'[\s\S]*c\.contype = 'f'/);
  assert.match(rollback, /c\.conname = 'ck_conversations_event_channel'[\s\S]*c\.contype = 'c'[\s\S]*md5\(pg_get_constraintdef\(c\.oid\)\)/);
  assert.match(rollback, /c\.conrelid = 'public\.notifications'::regclass[\s\S]*c\.conname = 'ck_notifications_target_path_internal'[\s\S]*c\.contype = 'c'/);
  assert.doesNotMatch(rollback, /WHERE c\.conname IN/);
});

test("index verification matches the migration's safety properties", () => {
  for (const property of [
    "indisvalid",
    "indisready",
    "indisunique",
    "indpred IS NULL",
    "indexprs IS NULL",
    "indnkeyatts",
    "indnatts",
    "indoption",
    "indclass",
    "indcollation",
  ]) {
    assert.ok(migration.includes(property), `migration must validate ${property}`);
    assert.ok(verification.includes(property), `verification must validate ${property}`);
  }
  assert.match(verification, /k\.indnkeyatts = cardinality\(w\.key_columns\)/);
  assert.match(verification, /k\.indnatts = cardinality\(w\.key_columns\)/);
  assert.match(verification, /k\.sort_options = w\.descending_options OR k\.sort_options = w\.ascending_options/);
});
