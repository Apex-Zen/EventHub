import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

// The isolated Vendor tests transpile one file at a time. Resolve the real shared
// limits alongside each test's explicit mocks without exposing Node's require.
const source = readFileSync(new URL("../lib/vendor-limits.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
});
const limits = {};
vm.runInNewContext(outputText, { exports: limits });

export function vendorRequire(dependencies = {}) {
  return (name) => name === "@/lib/vendor-limits" ? limits : dependencies[name];
}
