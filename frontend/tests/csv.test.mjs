import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import ts from "typescript";

const root = fileURLToPath(new URL("../", import.meta.url));
const source = fs.readFileSync(`${root}lib/csv.ts`, "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const exports = {};
vm.runInNewContext(compiled, { exports });
const parseCsvRows = (csv) => JSON.parse(JSON.stringify(exports.parseCsvRows(csv)));

test("CSV parser preserves quoted commas and escaped quotes", () => {
  assert.deepEqual(parseCsvRows('Name,WhatsApp\r\n"Perera, Silva","+94 77 123 4567"\r\n"Amaya ""Maya"" Perera",+94 71 123 4567'), [
    ["Name", "WhatsApp"],
    ["Perera, Silva", "+94 77 123 4567"],
    ['Amaya "Maya" Perera', "+94 71 123 4567"],
  ]);
});

test("CSV parser preserves line breaks inside quoted fields", () => {
  assert.deepEqual(parseCsvRows('Name,WhatsApp\n"Line one\nLine two",+94 77 123 4567'), [
    ["Name", "WhatsApp"],
    ["Line one\nLine two", "+94 77 123 4567"],
  ]);
});

test("CSV parser rejects an unclosed quoted field", () => {
  assert.throws(() => parseCsvRows('Name,WhatsApp\n"Unclosed,+94 77 123 4567'), /unclosed quoted field/i);
});
