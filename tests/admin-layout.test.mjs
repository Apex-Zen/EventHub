import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import ts from "typescript";

const root = fileURLToPath(new URL("../", import.meta.url));

class AppError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function loadAdminLayout({ user, authError } = {}) {
  const source = fs.readFileSync(`${root}app/admin/layout.tsx`, "utf8");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      jsx: ts.JsxEmit.ReactJSX,
    },
  }).outputText;
  const exports = {};
  const auth = {
    requireAuth: async () => {
      if (authError) throw authError;
      return user;
    },
    requireRole: (sessionUser, role) => {
      if (!sessionUser.roles.includes(role)) {
        throw new AppError("Forbidden", 403, "FORBIDDEN");
      }
    },
  };
  const navigation = {
    redirect: (destination) => { throw { kind: "redirect", destination }; },
    notFound: () => { throw { kind: "not-found" }; },
  };
  const require = (name) => {
    if (name === "next/navigation") return navigation;
    if (name === "@/lib/server/auth") return auth;
    if (name === "@/lib/server/errors") return { AppError };
    if (name === "react/jsx-runtime") return { jsx: (_type, props) => props.children };
    throw new Error(`Unexpected dependency: ${name}`);
  };
  vm.runInNewContext(compiled, { exports, require });
  return { layout: exports.default, AppError };
}

test("admin layout redirects unauthenticated users to the existing login", async () => {
  const { layout } = loadAdminLayout({
    authError: new AppError("Authentication required", 401, "UNAUTHENTICATED"),
  });

  await assert.rejects(
    layout({ children: "manager page" }),
    (error) => error.kind === "redirect" && error.destination === "/login",
  );
});

test("admin layout denies authenticated users without the Event Manager role", async () => {
  const { layout } = loadAdminLayout({ user: { roles: ["vendor"] } });

  await assert.rejects(
    layout({ children: "manager page" }),
    (error) => error.kind === "not-found",
  );
});

test("admin layout renders the page for an authenticated Event Manager", async () => {
  const { layout } = loadAdminLayout({ user: { roles: ["event_manager"] } });
  const children = { page: "manager page" };

  assert.equal(await layout({ children }), children);
});
