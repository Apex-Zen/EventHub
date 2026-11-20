"use client";
import VendorFields from "../component/auth/VendorFields";
import Link from "next/link";
import LandingPage from "../component/LandingPage";
import AuthHeader from "../component/AuthHeader";
import { useAuthFlow } from "../hooks/useAuthFlow";
import { getRoleMessage } from "../lib/auth";
import GoogleStatus from "../component/auth/GoogleStatus";
import ForgotPasswordForm from "../component/auth/ForgotPasswordForm";
import ResetPasswordForm from "../component/auth/ResetPasswordForm";
import VerifyEmailForm from "../component/auth/VerifyEmailForm";
import AccountForm from "../component/auth/AccountForm";
export default function Home() {
 const flow = useAuthFlow();
 const { showLanding, mode, step, role, activeAccount, switchMode, signOut, goHome, openAuth } = flow;
  const isRecovery = step === "forgot" || step === "reset" || step === "google";
  const isSignup = mode === "signup" && step === "form";
  const isLogin = mode === "login" && step === "form";
  if (step === "dashboard" && activeAccount) {
    return (
      <main className="auth-page">
        <AuthHeader onHome={goHome}>
          <div className="topbar-links">
            <Link className="back-home-link" href="/" onClick={goHome}>← Back to home</Link>
            <button className="text-button" type="button" onClick={signOut}>Sign out</button>
          </div>
        </AuthHeader>
        <section className="welcome-card" aria-labelledby="welcome-title">
          <div className="success-icon" aria-hidden="true">✓</div>
          <p className="eyebrow">{activeAccount.role.toUpperCase()} ACCOUNT · SAVED IN THIS BROWSER</p>
          <h1 id="welcome-title">Welcome, {activeAccount.fullName || activeAccount.email}.</h1>
          <p className="welcome-copy">{getRoleMessage(activeAccount.role)}</p>
          <div className="verified-label"><span aria-hidden="true">✓</span> Account set up</div>
        </section>
      </main>
    );
  }

  if (showLanding) {
    return <LandingPage onAuth={openAuth} />;
  }

  return (
    <main className={`auth-page${isSignup ? " auth-page-signup" : ""}${isLogin ? " auth-page-login" : ""}${isRecovery ? " auth-page-recovery" : ""}`}>
      <AuthHeader onHome={goHome} brandVariant={isSignup || isLogin || isRecovery ? "landing" : "auth"}>
        {isSignup ? (
          <div className="auth-topbar-prompt">
            <span>Already have an account?</span>
            <button type="button" onClick={() => switchMode("login")}>Log in</button>
          </div>
        ) : mode === "login" || step !== "form" ? (
          <div className="auth-topbar-prompt">
            <span>New to EventHub?</span>
            <button type="button" onClick={() => switchMode("signup")}>Create an account</button>
          </div>
        ) : (
          <Link className="back-home-link" href="/" onClick={goHome}>← Back to home</Link>
        )}
      </AuthHeader>

      <section className={`auth-shell${isRecovery ? " auth-shell-recovery" : ""}${isSignup ? " auth-shell-signup" : ""}${isLogin ? " auth-shell-login" : ""}`} aria-label="EventHub account access">
        <aside className={`intro-panel intro-panel-${step === "verify" ? "verify" : mode === "login" || step !== "form" ? "login" : role === "Vendor" ? "vendor" : "client"}`}>
          <div className="intro-orb intro-orb-one" />
          <div className="intro-orb intro-orb-two" />
          <div className="intro-content">
            <span className="intro-kicker"><span className="kicker-dot" /> EVENTHUB · MADE FOR GATHERINGS</span>
            <h1>
              {step === "verify" ? <>One last<br /><em>step.</em></> : step === "forgot" ? <>A fresh start<br /><em>is one step away.</em></> : step === "reset" ? <>Choose a new<br /><em>password.</em></> : step === "google" ? <>Gather well.<br /><em>We’ll get you there.</em></> : mode === "login" ? <>Welcome<br /><em>back.</em></> : role === "Vendor" ? <>Get booked for<br /><em>the dates you are free.</em></> : <>Your event, planned with<br /><em>vendors you can trust.</em></>}
            </h1>
            <p className="intro-copy">
              {step === "verify" ? "Enter the 6-digit code sent to your email to finish setting up your account." : step === "forgot" || step === "reset" ? "Set a new password for an account saved in this browser." : step === "google" ? "Google sign-in is unavailable. Use your email and password instead." : mode === "login" ? "Sign in to an account saved in this browser." : role === "Client" ? "From the first idea to the final detail, plan a celebration that feels like yours." : getRoleMessage(role)}
            </p>
            <div className="intro-rule" />
            <p className="intro-caption">A place for every part of the celebration.</p>
          </div>
          <div className="intro-footer">
            <span className="footer-spark" aria-hidden="true">✳</span>
            <span>From first idea to final guest.</span>
          </div>
        </aside>

        <section className="form-panel">
          <div className="form-content">
            {step === "google" ? (
              <GoogleStatus actions={{ goHome: flow.goHome, returnToLogin: flow.returnToLogin }} />
            ) : step === "forgot" ? (
              <ForgotPasswordForm {...flow.forgotPasswordForm} />
            ) : step === "reset" ? (
              <ResetPasswordForm {...flow.resetPasswordForm} />
            ) : step === "verify" ? (
              <VerifyEmailForm {...flow.verifyEmailForm} />
            ) : (
              <AccountForm {...flow.accountForm} vendorFields={<VendorFields {...flow.vendorFields} />} />
            )}
          </div>
        </section>
      </section>
      <footer className="page-footer">
        <span>© 2026 EventHub</span>
        <span>Made for moments that matter</span>
      </footer>
    </main>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="detail-row">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

export default function Home() {
  const [eventId] = useState(() => {
    if (typeof window === "undefined") return defaultEventId;
    const requestedEvent = new URLSearchParams(window.location.search)
      .get("event")
      ?.trim()
      .toUpperCase();
    return requestedEvent || defaultEventId;
  });
  const [event, setEvent] = useState<EventRecord | null>(null);
  const [stats, setStats] = useState<EventStats | null>(null);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [apiError, setApiError] = useState("");
  const [isLive, setIsLive] = useState(false);
  const [cameraState, setCameraState] = useState<"starting" | "live" | "error">("starting");
  const [cameraMessage, setCameraMessage] = useState("");
  const [manualEntry, setManualEntry] = useState(false);
  const [ticketCode, setTicketCode] = useState("");
  const [result, setResult] = useState<ScanResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [clock, setClock] = useState("");
  const [isPageVisible, setIsPageVisible] = useState(true);

  const videoRef = useRef<HTMLVideoElement>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const cameraSession = useRef(0);
  const scanInFlight = useRef(false);

  useEffect(() => {
    const updateVisibility = () => {
      setIsPageVisible(document.visibilityState === "visible");
    };
    updateVisibility();
    document.addEventListener("visibilitychange", updateVisibility);
    return () => document.removeEventListener("visibilitychange", updateVisibility);
  }, []);

  useEffect(() => {
    const updateClock = () => {
      setClock(
        new Intl.DateTimeFormat(undefined, {
          hour: "numeric",
          minute: "2-digit",
        }).format(new Date()),
      );
    };
    updateClock();
    const timer = window.setInterval(updateClock, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const loadEvent = useCallback(async () => {
    try {
      const response = await fetch(
        `${API_BASE}/api/scanner/events/${encodeURIComponent(eventId)}`,
        { cache: "no-store" },
      );
      const payload = (await response.json()) as EventSnapshot | { error?: string };
      if (!response.ok || !("event" in payload)) {
        throw new Error(
          "error" in payload && payload.error ? payload.error : "Event is unavailable.",
        );
      }
      setEvent(payload.event);
      setStats(payload.event.stats);
      setIsDemoMode(payload.demoMode);
      setApiError("");
    } catch (error) {
      setApiError(error instanceof Error ? error.message : "Could not reach the scanner server.");
    }
  }, [eventId]);

  useEffect(() => {
    const initialLoad = window.setTimeout(() => {
      void loadEvent();
    }, 0);

    const source = new EventSource(
      `${API_BASE}/api/scanner/events/${encodeURIComponent(eventId)}/stream`,
    );
    source.addEventListener("stats", (eventMessage) => {
      try {
        const payload = JSON.parse((eventMessage as MessageEvent<string>).data) as EventSnapshot;
        if (!payload.event || !payload.event.stats) {
          setApiError("The live stats update was not in the expected format.");
          return;
        }
        setEvent(payload.event);
        setStats(payload.event.stats);
        setIsDemoMode(payload.demoMode);
        setApiError("");
        setIsLive(true);
      } catch {
        setApiError("Could not read the live stats update.");
      }
    });
    source.onopen = () => {
      setIsLive(true);
      void loadEvent();
    };
    source.onerror = () => setIsLive(false);

    return () => {
      window.clearTimeout(initialLoad);
      source.close();
    };
  }, [eventId, loadEvent]);

  const submitCode = useCallback(
    async (rawValue: string) => {
      const code = extractTicketCode(rawValue);
      if (!code || scanInFlight.current) return;

      scanInFlight.current = true;
      controlsRef.current?.stop();
      setBusy(true);
      setResult(null);
      setCameraMessage("");

      try {
        const response = await fetch(`${API_BASE}/api/scanner/scan`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            eventId,
            code,
          }),
        });
        const payload = (await response.json()) as ScanReply | { error?: string };
        if (!response.ok || !("outcome" in payload)) {
          throw new Error(
            "error" in payload && payload.error
              ? payload.error
              : "The scanner could not check this ticket.",
          );
        }

        setResult(payload);
        setEvent(payload.event);
        setStats(payload.event.stats);
        setIsDemoMode(payload.demoMode);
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
    [eventId],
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
      if (error instanceof DOMException) {
        if (error.name === "NotAllowedError" || error.name === "SecurityError") {
          setCameraMessage(
            "Camera permission was denied. Allow camera access for this page, then try again.",
          );
        } else if (error.name === "NotFoundError" || error.name === "DevicesNotFoundError") {
          setCameraMessage("No camera was found on this device.");
        } else if (error.name === "NotReadableError" || error.name === "TrackStartError") {
          setCameraMessage("The camera is busy or unavailable in another app.");
        } else {
          setCameraMessage(
            error.message ||
              "Camera access failed. Allow camera access or enter the code by hand.",
          );
        }
      } else {
        setCameraMessage(
          error instanceof Error
            ? error.message
            : "Camera access failed. Allow camera access or enter the code by hand.",
        );
      }
    }
  }, [submitCode]);

  useEffect(() => {
    if (result || manualEntry || busy || !isPageVisible) {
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
  }, [busy, isPageVisible, manualEntry, result, startCamera]);

  function handleManualEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitCode(ticketCode);
  }

  function scanNext() {
    setResult(null);
    setManualEntry(false);
    setTicketCode("");
    scanInFlight.current = false;
  }

  function renderResultContent() {
    if (!result) return null;
    const allowed = result.outcome === "allowed";
    const title =
      result.outcome === "error"
        ? result.title
        : result.reason === "valid"
          ? `${result.ticket?.type ?? "Ticket"}  ·  ${result.ticket?.quantity ?? 1} ${
              result.ticket?.quantity === 1 ? "person" : "people"
            }`
          : result.reason === "not_recognized"
            ? "Code not recognised"
            : result.reason === "wrong_event"
              ? "Wrong event"
              : result.reason === "already_used"
                ? "Ticket already used"
                : result.reason === "payment_pending"
                  ? "Payment incomplete"
                  : "Ticket refunded";

    return (
      <div className={`result-view ${allowed ? "allowed" : "rejected"}`}>
        <div className="result-mark">
          <StatusMark allowed={allowed} />
        </div>
        <p className="result-label">
          {result.outcome === "error" ? "SCAN UNAVAILABLE" : allowed ? "ALLOWED IN" : "REJECTED"}
        </p>
        <h2>{title}</h2>
        {result.outcome === "error" ? (
          <div className="result-message">
            <p>{result.message}</p>
          </div>
        ) : (
          <>
            <TicketDetails result={result} />
            <p className="result-guidance">
              {result.reason === "valid"
                ? "Enjoy the event."
                : result.reason === "already_used"
                  ? "A code works once."
                  : result.reason === "wrong_event"
                    ? "Do not let them in. Point them to the correct venue and date."
                    : result.reason === "not_recognized"
                      ? "Do not let the person in. Ask them to show the ticket email."
                      : "Do not let the person in. Ask them to contact the ticket organizer."}
            </p>
          </>
        )}
      </div>
    );
  }

  return (
    <main className="scanner-app">
      <header className="scanner-header">
        <div className="status-bar" aria-label="Device status">
          <span>{clock || "—"}</span>
          <span className="status-icons" aria-hidden="true">
            <i />
            <i />
          </span>
        </div>

        <div className="event-heading">
          <h1>Gate scanner</h1>
          <p>
            {event ? `${event.name}  ·  ${event.gate}` : "Connecting to event…"}
          </p>
          <p className="scan-url">
            Event ID: {eventId} · {isDemoMode ? "Demo environment" : "EventHub"}
          </p>
        </div>

        <div className="stats" aria-label="Live event check-in statistics">
          <div className="stat-card">
            <span>Let in</span>
            <strong>{stats?.letIn ?? "—"}</strong>
          </div>
          <div className="stat-card">
            <span>Rejected</span>
            <strong>{stats?.rejected ?? "—"}</strong>
          </div>
          <div className="stat-card">
            <span>Tickets sold</span>
            <strong>{stats?.ticketsSold ?? "—"}</strong>
          </div>
        </div>
      </header>

      <section
        className={`camera-view ${result ? `camera-result ${result.outcome}` : ""}`}
        aria-label="Ticket QR scanner"
      >
        {result ? (
          renderResultContent()
        ) : (
          <>
            <video
              ref={videoRef}
              className={`scanner-video ${cameraState === "error" ? "is-hidden" : ""}`}
              muted
              playsInline
              aria-label="Live camera preview"
            />
            <div className="camera-shade" />
            <div className="scan-frame" aria-hidden="true">
              <span className="corner top-left" />
              <span className="corner top-right" />
              <span className="corner bottom-left" />
              <span className="corner bottom-right" />
              <span className="scan-line" />
            </div>
            <p className="camera-instruction">
              {cameraState === "live"
                ? "Point the camera at the ticket QR code"
                : cameraState === "starting"
                  ? "Starting camera…"
                  : "Camera is unavailable"}
            </p>
            {cameraState === "error" && (
              <div className="camera-error" role="status">
                <p>{cameraMessage}</p>
                <button type="button" onClick={() => void startCamera()}>
                  Try camera again
                </button>
              </div>
            )}
          </>
        )}
      </section>

      <footer className={`scanner-footer ${result ? "result-footer" : ""}`}>
        {result ? (
          <button type="button" className="scan-next" onClick={scanNext}>
            Scan next
          </button>
        ) : manualEntry ? (
          <form
            className="manual-form"
            onSubmit={handleManualEntry}
            aria-label="Enter ticket code"
          >
            <label className="visually-hidden" htmlFor="ticket-code">
              Ticket code
            </label>
            <input
              id="ticket-code"
              autoFocus
              value={ticketCode}
              onChange={(inputEvent) => setTicketCode(inputEvent.target.value)}
              placeholder="Ticket code, e.g. EH-T-7F3K-21"
              autoComplete="off"
              required
              disabled={busy}
            />
            <button type="submit" className="verify-button" disabled={busy}>
              {busy ? "Checking…" : "Check"}
            </button>
            <button
              type="button"
              className="cancel-entry"
              onClick={() => {
                setManualEntry(false);
                setTicketCode("");
              }}
            >
              Cancel
            </button>
          </form>
        ) : (
          <>
            <button
              className="manual-entry"
              disabled={busy}
              onClick={() => {
                controlsRef.current?.stop();
                setManualEntry(true);
              }}
            >
              Enter code by hand
            </button>
            {isDemoMode && (
              <button
                className="demo-link"
                disabled={busy}
                onClick={() => void submitCode("EH-T-9A2C-04")}
              >
                Demo: ticket for another event
              </button>
            )}
            <p className="scan-status" aria-live="polite">
              <svg viewBox="0 0 20 20" aria-hidden="true">
                <path d="M3.3 7.3A7 7 0 1 1 3 11" />
                <path d="M3.2 3.8v3.8H7" />
                <path d="M10 6.3v4l2.5 1.5" />
              </svg>
              <span>
                {busy
                  ? "Checking ticket…"
                  : isLive
                    ? `Live updates · ${isDemoMode ? "Demo data" : "EventHub"}`
                    : apiError || "Waiting for scanner server"}
              </span>
            </p>
          </>
        )}
      </footer>
    </main>
  );
}
