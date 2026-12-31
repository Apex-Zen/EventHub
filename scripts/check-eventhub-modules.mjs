// Run from EventHub root. Only local, synthetic data. No .env files loaded.
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { existsSync } from "node:fs";
const env = { ...process.env };
for (const key of Object.keys(env))
  if (/SUPABASE|PAYHERE|PAYMENT_|PAYOUT_|SMTP_|DATABASE_URL/.test(key))
    delete env[key];
const tempModules = join(tmpdir(), "ehpayverify", "node_modules");
if (existsSync(join(tempModules, "@electric-sql", "pglite")))
  env.NODE_PATH = tempModules;
function run(...args) {
  const result = spawnSync(process.execPath, args, { env, stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
run(
  "--test",
  "tests/payments/*.mjs",
  "tests/guest.test.mjs",
  "tests/guests/*.mjs",
  "tests/scanner/scanner.test.mjs",
);
run("tests/payments/local/server.mjs", "--check");
