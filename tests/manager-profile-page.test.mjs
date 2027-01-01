import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

const profile = {
  full_name: "Monari Gayathma",
  email: "manager@example.org",
  phone: "+94771111111",
  profile_image: null,
  roles: ["event_manager"],
};

function harness(options = {}) {
  const state = [];
  const effects = [];
  let cursor = 0;
  let effectCursor = 0;
  const authCalls = [];
  const dispatchedEvents = [];
  const supabase = {
    auth: {
      getUser: async () => {
        authCalls.push(["getUser"]);
        return {
          data: { user: { id: "auth-user", email: profile.email } },
          error: null,
        };
      },
      signInWithPassword: async (credentials) => {
        authCalls.push(["signInWithPassword", credentials]);
        return {
          data: { user: { id: "auth-user", email: profile.email } },
          error: options.verificationError ?? null,
        };
      },
      updateUser: async (attributes) => {
        authCalls.push(["updateUser", attributes]);
        return { error: null };
      },
      signOut: async () => {
        authCalls.push(["signOut"]);
        return { error: null };
      },
      mfa: {
        listFactors: async () => ({
          data: { all: options.factors ?? [] },
          error: null,
        }),
      },
    },
  };
  const React = {
    useState(initial) {
      const index = cursor++;
      if (!(index in state)) state[index] = initial;
      return [
        state[index],
        (value) => {
          state[index] =
            typeof value === "function" ? value(state[index]) : value;
        },
      ];
    },
    useRef(initial) {
      const index = cursor++;
      if (!(index in state)) state[index] = { current: initial };
      return state[index];
    },
    useEffect(effect) {
      if (effectCursor >= effects.length) effects.push(effect);
      effectCursor += 1;
    },
  };
  const jsxRuntime = {
    Fragment: Symbol("Fragment"),
    jsx: (type, props) => ({ type, props: props ?? {} }),
    jsxs: (type, props) => ({ type, props: props ?? {} }),
  };
  const source = readFileSync(
    new URL("../app/profile/page.tsx", import.meta.url),
    "utf8",
  );
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  });
  const exports = {};
  vm.runInNewContext(outputText, {
    exports,
    Event,
    fetch: options.fetch,
    window: {
      dispatchEvent: (event) => dispatchedEvents.push(event.type),
    },
    require(name) {
      if (name === "react") return React;
      if (name === "react/jsx-runtime") return jsxRuntime;
      if (name === "lucide-react") {
        return { Check: "Check", Upload: "Upload", UserRound: "UserRound" };
      }
      if (name === "@/components/admin/navigation/WorkspacePageLayout") {
        return { WorkspacePageLayout: "WorkspacePageLayout" };
      }
      if (name === "@/components/shared/ui/ThemedSelect") {
        return { __esModule: true, default: "ThemedSelect" };
      }
      if (name === "@/lib/supabase/client") {
        return { createBrowserSupabaseClient: () => supabase };
      }
      if (name === "@/services/eventManagerDashboardApi") {
        return { getEventManagerProfile: async () => profile };
      }
      throw new Error(`Unexpected import: ${name}`);
    },
  });

  function render() {
    cursor = 0;
    effectCursor = 0;
    return exports.default();
  }

  function visit(node, predicate, found = []) {
    if (Array.isArray(node)) {
      for (const child of node) visit(child, predicate, found);
    } else if (node && typeof node === "object") {
      if (predicate(node)) found.push(node);
      visit(node.props?.children, predicate, found);
    }
    return found;
  }

  async function runEffects() {
    for (const effect of effects) effect();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  return {
    authCalls,
    dispatchedEvents,
    render,
    runEffects,
    visit,
    fetch: options.fetch,
  };
}

test("Manager profile form submits updated name and phone to the profile API", async () => {
  const requests = [];
  const h = harness({
    fetch: async (url, request) => {
      requests.push([url, request]);
      return Response.json({ success: true, data: { updated: true } });
    },
  });
  h.render();
  await h.runEffects();
  const tree = h.render();
  const nameInput = h.visit(tree, (node) => node.props?.id === "profile-name")[0];
  const phoneInput = h.visit(tree, (node) => node.props?.id === "profile-phone")[0];
  nameInput.props.onChange({ target: { value: "Updated Manager" } });
  phoneInput.props.onChange({ target: { value: "+94770000000" } });

  const updatedTree = h.render();
  const detailsForm = h.visit(updatedTree, (node) => node.type === "form")[0];
  await detailsForm.props.onSubmit({ preventDefault() {} });

  assert.equal(requests[0][0], "/api/client/profile");
  assert.equal(requests[0][1].method, "PATCH");
  assert.equal(requests[0][1].credentials, "same-origin");
  assert.deepEqual(JSON.parse(requests[0][1].body), {
    full_name: "Updated Manager",
    phone: "+94770000000",
  });
  assert.deepEqual(h.dispatchedEvents, ["eventhub:profile-updated"]);
});

test("Manager password change verifies the current password and updates the authenticated Supabase user", async () => {
  const h = harness();
  h.render();
  await h.runEffects();
  const tree = h.render();
  const currentPassword = h.visit(
    tree,
    (node) => node.props?.id === "current-password",
  )[0];
  const newPassword = h.visit(
    tree,
    (node) => node.props?.id === "new-password",
  )[0];
  currentPassword.props.onChange({ target: { value: "Current123" } });
  newPassword.props.onChange({ target: { value: "NewPassword123" } });

  const updatedTree = h.render();
  const passwordForm = h.visit(updatedTree, (node) => node.type === "form")[1];
  await passwordForm.props.onSubmit({ preventDefault() {} });

  assert.deepEqual(
    h.authCalls.map(([name]) => name),
    ["getUser", "signInWithPassword", "updateUser"],
  );
  assert.equal(
    JSON.stringify(h.authCalls[1][1]),
    JSON.stringify({
      email: "manager@example.org",
      password: "Current123",
    }),
  );
  assert.equal(
    JSON.stringify(h.authCalls[2][1]),
    JSON.stringify({ password: "NewPassword123" }),
  );
});
