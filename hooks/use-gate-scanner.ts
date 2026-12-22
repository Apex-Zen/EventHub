"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { IScannerControls } from "@zxing/browser";
import type {
  CameraState,
  EventRecord,
  EventSnapshot,
  EventStats,
  LastScanSummary,
  ScanResult,
} from "@/components/gate-staff/scanner-types";
import {
  createDemoScanReply,
  createFallbackEvent,
  DEFAULT_EVENT_ID,
  extractTicketCode,
  fetchEventSnapshot,
  formatShortTime,
  getApiBase,
  getCameraErrorMessage,
  resolveEventIdFromLocation,
  resolveScannerTokenFromLocation,
  submitTicketScan,
} from "../lib/scanner";

export function useClock(intervalMs = 30_000): string {
  const [clock, setClock] = useState("");

  useEffect(() => {
    const updateClock = () => {
      setClock(formatShortTime(new Date()));
    };
    updateClock();
    const timer = window.setInterval(updateClock, intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);

  return clock;
}

export function usePageVisibility(): boolean {
  const [isPageVisible, setIsPageVisible] = useState(true);

  useEffect(() => {
    const updateVisibility = () => {
      setIsPageVisible(document.visibilityState === "visible");
    };
    updateVisibility();
    document.addEventListener("visibilitychange", updateVisibility);
    return () => document.removeEventListener("visibilitychange", updateVisibility);
  }, []);

  return isPageVisible;
}

export function useGateScanner(initialEventId = DEFAULT_EVENT_ID) {
  const [eventId, setEventId] = useState(initialEventId);
  const [eventIdResolved, setEventIdResolved] = useState(false);
  const [scannerToken, setScannerToken] = useState("");
  const [event, setEvent] = useState<EventRecord>(() => createFallbackEvent(initialEventId));
  const [stats, setStats] = useState<EventStats>(
    () => createFallbackEvent(initialEventId).stats,
  );
  const [eventError, setEventError] = useState<string | null>(null);
  const [isLive, setIsLive] = useState(false);
  const [lastScan, setLastScan] = useState<LastScanSummary | null>(null);
  const [cameraState, setCameraState] = useState<CameraState>("starting");
  const [cameraMessage, setCameraMessage] = useState("");
  const [manualEntry, setManualEntry] = useState(false);
  const [ticketCode, setTicketCode] = useState("");
  const [result, setResult] = useState<ScanResult | null>(null);
  const [busy, setBusy] = useState(false);

  const clock = useClock();
  const isPageVisible = usePageVisibility();

  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const cameraSession = useRef(0);
  const scanInFlight = useRef(false);

  useEffect(() => {
    const requestedEventId = resolveEventIdFromLocation(initialEventId);
    setScannerToken(resolveScannerTokenFromLocation());
    if (requestedEventId !== eventId) {
      const fallbackEvent = createFallbackEvent(requestedEventId);
      setEventId(requestedEventId);
      setEvent(fallbackEvent);
      setStats(fallbackEvent.stats);
      setEventError(null);
    }
    setEventIdResolved(true);
  }, [eventId, initialEventId]);

  const loadEvent = useCallback(async (): Promise<boolean> => {
    try {
      const snapshot = await fetchEventSnapshot(eventId, scannerToken);
      setEvent(snapshot.event);
      setStats(snapshot.event.stats);
      setEventError(null);
      return true;
    } catch (error) {
      setEventError(
        error instanceof Error ? error.message : "Live event details are unavailable.",
      );
      return false;
    }
  }, [eventId, scannerToken]);

  useEffect(() => {
    if (!eventIdResolved) return;

    let cancelled = false;
    let retryTimer: number | undefined;
    let source: EventSource | null = null;

    const connect = async () => {
      const eventAvailable = await loadEvent();
      if (cancelled) return;

      if (!eventAvailable) {
        retryTimer = window.setTimeout(() => void connect(), 15_000);
        return;
      }

      const streamUrl = new URL(
        `${getApiBase()}/api/scanner/events/${encodeURIComponent(eventId)}/stream`,
      );
      if (scannerToken) streamUrl.searchParams.set("token", scannerToken);
      source = new EventSource(streamUrl.toString());
      source.addEventListener("stats", (eventMessage) => {
        try {
          const payload = JSON.parse(
            (eventMessage as MessageEvent<string>).data,
          ) as EventSnapshot;
          if (!payload.event || !payload.event.stats) return;
          setEvent(payload.event);
          setStats(payload.event.stats);
          setEventError(null);
          setIsLive(true);
        } catch {
          // Ignore malformed SSE payloads and wait for the next update.
        }
      });
      source.onopen = () => setIsLive(true);
      source.onerror = () => setIsLive(false);
    };

    void connect();

    return () => {
      cancelled = true;
      if (retryTimer !== undefined) window.clearTimeout(retryTimer);
      source?.close();
    };
  }, [eventId, eventIdResolved, loadEvent, scannerToken]);

  const submitCode = useCallback(
    async (rawValue: string, allowDemoCode = false) => {
      const code = extractTicketCode(rawValue);
      if (!code || scanInFlight.current) return;

      scanInFlight.current = true;
      controlsRef.current?.stop();
      setBusy(true);
      setResult(null);
      setCameraMessage("");

      try {
        const demoReply = allowDemoCode ? createDemoScanReply(event, code) : null;
        const payload =
          demoReply ?? (await submitTicketScan(eventId, code, scannerToken));
        setResult(payload);
        setEvent(payload.event);
        setStats(payload.event.stats);
        const scanDate = payload.ticket?.checkedInAt
          ? new Date(payload.ticket.checkedInAt)
          : new Date();
        setLastScan({
          time: formatShortTime(scanDate),
          outcome: payload.outcome,
        });
      } catch (error) {
        setResult({
          outcome: "error",
          title: "Scan not checked",
          message:
            error instanceof Error
              ? error.message
              : "Could not reach the ticket server. Do not admit the ticket.",
        });
      } finally {
        scanInFlight.current = false;
        setBusy(false);
      }
    },
    [event, eventId, scannerToken],
  );

  const startCamera = useCallback(async () => {
    const session = ++cameraSession.current;
    setCameraState("starting");
    setCameraMessage("");

    try {
      if (!window.isSecureContext) {
        throw new Error(
          "Camera access requires HTTPS or a localhost address. Open this page on localhost or use HTTPS.",
        );
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error(
          "This browser does not provide camera access. Use a current browser or enter the code by hand.",
        );
      }

      const { BrowserQRCodeReader } = await import("@zxing/browser");
      const video = videoRef.current;
      if (!video) return;

      const reader = new BrowserQRCodeReader();
      const controls = await reader.decodeFromConstraints(
        {
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        },
        video,
        (code, _error, scannerControls) => {
          if (!code || scanInFlight.current) return;
          scannerControls.stop();
          void submitCode(code.getText());
        },
      );

      if (session !== cameraSession.current) {
        controls.stop();
        return;
      }
      controlsRef.current = controls;
      setCameraState("live");
    } catch (error) {
      if (session !== cameraSession.current) return;
      setCameraState("error");
      setCameraMessage(getCameraErrorMessage(error));
    }
  }, [submitCode]);

  useEffect(() => {
    if (!eventIdResolved || result || manualEntry || busy || !isPageVisible) {
      controlsRef.current?.stop();
      controlsRef.current = null;
      return;
    }

    const timer = window.setTimeout(() => void startCamera(), 0);
    return () => {
      window.clearTimeout(timer);
      cameraSession.current += 1;
      controlsRef.current?.stop();
      controlsRef.current = null;
    };
  }, [busy, eventIdResolved, isPageVisible, manualEntry, result, startCamera]);

  const handleManualSubmit = useCallback(
    (formEvent: FormEvent<HTMLFormElement>) => {
      formEvent.preventDefault();
      void submitCode(ticketCode, true);
    },
    [submitCode, ticketCode],
  );

  const openManualEntry = useCallback(() => {
    controlsRef.current?.stop();
    setManualEntry(true);
  }, []);

  const cancelManualEntry = useCallback(() => {
    setManualEntry(false);
    setTicketCode("");
  }, []);

  const scanNext = useCallback(() => {
    setResult(null);
    setManualEntry(false);
    setTicketCode("");
    scanInFlight.current = false;
  }, []);

  return {
    clock,
    eventId,
    event,
    stats,
    eventError,
    isLive,
    lastScan,
    cameraState,
    cameraMessage,
    manualEntry,
    ticketCode,
    result,
    busy,
    videoRef,
    setTicketCode,
    startCamera,
    openManualEntry,
    cancelManualEntry,
    handleManualSubmit,
    scanNext,
  };
}
