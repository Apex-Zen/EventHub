"use client";

import { useState } from "react";

export default function GoogleStatus({ email }: { email: string }) {
  const [status, setStatus] = useState<"idle" | "busy" | "failed">("idle");
  async function switchAccount() {
    setStatus("busy");
    try {
      const result = await fetch("/api/auth/logout", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
      });
      if (!result.ok) throw new Error();
      window.location.replace("/login");
    } catch {
      setStatus("failed");
    }
  }
  return (
    <div className="auth-topbar-prompt" style={{flexWrap:"wrap", minWidth:0}}>
      <span style={{overflowWrap:"anywhere"}}>Verified · {email}</span>
      <button type="button" onClick={switchAccount} disabled={status === "busy"}>
        {status === "failed" ? "Try switching again" : "Switch account"}
      </button>
    </div>
  );
}
