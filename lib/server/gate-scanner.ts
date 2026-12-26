import { createHash, randomBytes } from "node:crypto";
import { requireAuth } from "@/lib/server/auth";
import { AppError } from "@/lib/server/errors";
import {
  parseJsonBody,
  requireUuid,
  requireNonEmptyString,
} from "@/lib/server/validation";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { extractTicketCode } from "@/lib/scanner";

type Op =
  | "assignments"
  | "snapshot"
  | "stream"
  | "scan"
  | "issue"
  | "revoke"
  | "report"
  | "incident";
const digest = (s: string) => createHash("sha256").update(s).digest("hex");
const headers = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
};
const windows = new Map<string, { until: number; count: number }>();
function throttle(key: string) {
  const now = Date.now();
  if (windows.size > 2000)
    for (const [k, v] of windows) if (v.until <= now) windows.delete(k);
  const v = windows.get(key);
  if (!v && windows.size >= 5000) throw new AppError("Scanner busy.", 429);
  if (!v || v.until <= now) windows.set(key, { until: now + 60000, count: 1 });
  else if (++v.count > 180)
    throw new AppError("Too many scans. Please wait.", 429);
}
function bad(): never {
  throw new AppError("Invalid scanner request.", 400);
}
function eventKey(s: unknown) {
  const key = requireNonEmptyString(s, "eventId", 36).toUpperCase();
  return /^[A-Z0-9_-]{2,24}$/.test(key) ? key : requireUuid(key, "eventId");
}
function live(
  signal: AbortSignal,
  load: () => Promise<unknown>,
  initial: unknown,
) {
  const encoder = new TextEncoder();
  let stopped = false,
    timer: ReturnType<typeof setTimeout> | undefined;
  function stop() {
    stopped = true;
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
  }
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const push = (value: unknown) =>
        controller.enqueue(
          encoder.encode(
            "event: stats\ndata: " + JSON.stringify(value) + "\n\n",
          ),
        );
      const tick = async () => {
        if (stopped) return;
        try {
          if ((controller.desiredSize ?? 0) > 0) {
            const value = await load();
            if (stopped) return;
            push(value);
          }
          timer = setTimeout(tick, 5000);
        } catch {
          if (!stopped) {
            stop();
            controller.close();
          }
        }
      };
      if (signal.aborted) {
        controller.close();
        return;
      }
      signal.addEventListener("abort", stop, { once: true });
      push(initial);
      timer = setTimeout(tick, 5000);
    },
    cancel: stop,
  });
  return new Response(stream, {
    headers: {
      ...headers,
      "Content-Type": "text/event-stream",
      "X-Accel-Buffering": "no",
    },
  });
}
type Report = {
  gateRows: {
    gate: string;
    openedLinks: number;
    scanned: number;
    refused: number;
    lastScan: string | null;
  }[];
  scansByTime: { time: string; scans: number }[];
  refusals: Record<string, number>;
};
function csv(report: Report) {
  const rows = [
    ["Gate", "Opened links", "Admitted", "Refused", "Last scan"],
    ...report.gateRows.map((g) => [
      g.gate,
      g.openedLinks,
      g.scanned,
      g.refused,
      g.lastScan,
    ]),
    [],
    ["Hour (Colombo)", "Admitted"],
    ...report.scansByTime.map((x) => [x.time, x.scans]),
    [],
    ["Reason", "Refused"],
    ...Object.entries(report.refusals),
  ];
  const text = rows
    .map((row) =>
      row
        .map((cell) => {
          let s = String(cell ?? "").replace(/[\r\n\t]/g, " ");
          if (/^\s*[=+@-]/.test(s)) s = "'" + s;
          return '"' + s.replaceAll('"', '""') + '"';
        })
        .join(","),
    )
    .join("\r\n");
  return new Response("\uFEFF" + text, {
    headers: {
      ...headers,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="gate-report.csv"',
    },
  });
}
export function scannerEndpoint(action: Op) {
  return async function handler(
    req: Request,
    ctx: { params: Promise<Record<string, string>> },
  ) {
    try {
      const url = new URL(req.url),
        params = await ctx.params;
      if (
        req.method !== "GET" &&
        req.headers.get("origin") &&
        req.headers.get("origin") !== url.origin
      )
        throw new AppError("Cross-origin request denied.", 403);
      const body =
        req.method === "POST" || req.method === "DELETE"
          ? await parseJsonBody(req)
          : {};
      const event_key = eventKey(params.eventId ?? body.eventId);
      const op = action === "stream" ? "snapshot" : action;
      const args: Record<string, string> = {};
      let fresh: string | undefined;
      if (op === "scan") {
        const code = extractTicketCode(
          requireNonEmptyString(body.code, "code", 2048),
        );
        if (!code || code.length > 120 || /[\u0000-\u001f]/.test(code)) bad();
        args.code = code;
      }
      if (op === "incident")
        args.description = requireNonEmptyString(
          body.description,
          "description",
          1500,
        );
      if (op === "issue" || op === "revoke") {
        args.assignmentId = requireUuid(body.assignmentId, "assignmentId");
        if (op === "issue") {
          fresh = randomBytes(32).toString("base64url");
          args.digest = digest(fresh);
        }
      }
      const bearer = req.headers.get("authorization");
      const token =
        action === "stream"
          ? url.searchParams.get("token")
          : bearer?.replace(/^Bearer /i, "");
      const management = ["issue", "revoke", "report", "assignments"].includes(
        op,
      );
      if (
        !management &&
        token != null &&
        (!/^[\w-]{43}$/.test(token) || (bearer && !/^Bearer /i.test(bearer)))
      )
        throw new AppError("Invalid scanner link.", 401);
      const token_hash = management || !token ? null : digest(token);
      const user = token_hash ? null : await requireAuth();
      if (user && user.account_status !== "active")
        throw new AppError("Account inactive.", 403);
      const actor = user?.user_id ?? null;
      const db = createAdminSupabaseClient();
      async function load() {
        const { data, error } = await db.rpc("scanner_run", {
          actor,
          token_hash,
          event_key,
          op,
          args,
        });
        if (error) {
          if (error.message === "missing")
            throw new AppError("Event unavailable.", 404);
          if (error.message === "closed")
            throw new AppError("Gate is closed for this event.", 409);
          if (
            error.message === "forbidden" ||
            ["P0002", "P0003"].includes(error.code)
          )
            throw new AppError("Use a valid link for your assigned gate.", 403);
          throw new AppError("Scanner database unavailable.", 503);
        }
        return data;
      }
      throttle(actor ?? token_hash!);
      const data = await load();

      if (action === "stream") return live(req.signal, load, data);
      if (op === "report" && url.searchParams.get("format") === "csv")
        return csv(data);
      return Response.json(
        fresh
          ? { ...data, path: "/scan?event=" + event_key + "&token=" + fresh }
          : data,
        { headers },
      );
    } catch (e) {
      return Response.json(
        { error: e instanceof AppError ? e.message : "Scanner unavailable." },
        { status: e instanceof AppError ? e.status : 503, headers },
      );
    }
  };
}
