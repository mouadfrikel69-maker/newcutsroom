"use client";

import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { enterDemoWorkspace } from "@/lib/auth";

export function DemoWorkspaceButton() {
  const [busy, setBusy] = useState(false);

  const openDemo = async () => {
    setBusy(true);
    try {
      await enterDemoWorkspace();
      window.location.assign("/dashboard");
    } catch {
      setBusy(false);
      window.location.assign("/sign-in");
    }
  };

  return (
    <button type="button" className="btn btn-ghost btn-lg demo-link" onClick={openDemo} disabled={busy}>
      {busy ? "Opening the demo…" : "Enter the demo workspace"}
      <ArrowUpRight size={19} aria-hidden="true" />
    </button>
  );
}
