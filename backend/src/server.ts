import express from "express";
import type { Response } from "express";
import cors from "cors";
import { DemoScannerStore } from "./scanner-store.js";
import type { EventRecord } from "./scanner-store.js";

const app = express();
const PORT = Number(process.env.PORT ?? 5000);
const store = new DemoScannerStore();
const streamClients = new Map<string, Set<Response>>();

app.use(cors());
app.use(express.json());

function broadcastEventStats(event: EventRecord): void {
  const clients = streamClients.get(event.id.toUpperCase());
  if (!clients || clients.size === 0) return;

  const payload = JSON.stringify({ event, demoMode: true });
  for (const client of clients) {
    client.write(`event: stats\ndata: ${payload}\n\n`);
  }
}

app.get("/api/health", (_req, res) => {
  res.json({
    success: true,
    message: "EventHub backend is running!",
  });
});

app.get("/api/scanner/events/:eventId", (req, res) => {
  const event = store.getEvent(req.params.eventId);
  if (!event) {
    res.status(404).json({ error: `Event "${req.params.eventId}" was not found.` });
    return;
  }
  res.json({ event, demoMode: true });
});

app.get("/api/scanner/events/:eventId/stream", (req, res) => {
  const event = store.getEvent(req.params.eventId);
  if (!event) {
    res.status(404).json({ error: `Event "${req.params.eventId}" was not found.` });
    return;
  }

  const key = event.id.toUpperCase();
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const clients = streamClients.get(key) ?? new Set<Response>();
  clients.add(res);
  streamClients.set(key, clients);

  res.write(`event: stats\ndata: ${JSON.stringify({ event, demoMode: true })}\n\n`);

  const keepAlive = setInterval(() => {
    res.write(": keep-alive\n\n");
  }, 25_000);

  req.on("close", () => {
    clearInterval(keepAlive);
    clients.delete(res);
    if (clients.size === 0) {
      streamClients.delete(key);
    }
  });
});

app.post("/api/scanner/scan", (req, res) => {
  const body = req.body as { eventId?: unknown; code?: unknown } | undefined;
  const eventId = typeof body?.eventId === "string" ? body.eventId.trim() : "";
  const code = typeof body?.code === "string" ? body.code.trim() : "";

  if (!eventId || !code) {
    res.status(400).json({ error: "Both eventId and code are required." });
    return;
  }

  const result = store.scan(eventId, code);
  if (!result) {
    res.status(404).json({ error: `Event "${eventId}" was not found.` });
    return;
  }

  broadcastEventStats(result.event);
  res.json(result);
});

app.post("/api/scanner/demo/reset", (_req, res) => {
  const data = store.reset();
  for (const event of data.events) {
    broadcastEventStats(event);
  }
  res.json({ success: true, events: data.events });
});

app.listen(PORT, () => {
  console.log(`Backend running at http://localhost:${PORT}`);
});
