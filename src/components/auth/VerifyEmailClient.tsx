"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Logo } from "@/components/brand/Logo";

export function VerifyEmailClient({ token }: { token: string }) {
  const router = useRouter();
  const started = useRef(false);
  const [state, setState] = useState<"working" | "expired">("working");

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (!token) {
      setState("expired");
      return;
    }
    fetch("/api/auth/verify-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("invalid");
        router.replace("/dashboard?verified=1");
        router.refresh();
      })
      .catch(() => setState("expired"));
  }, [router, token]);

  return (
    <div className="auth-page">
      <header className="auth-top">
        <div className="wrap auth-top__inner">
          <Logo />
          <a href="/" className="auth-top__back">
            Back to home
          </a>
        </div>
      </header>
      <main className="auth-simple">
        <div className="auth-card" role="status" aria-live="polite">
          {state === "working" ? (
            <>
              <span className="auth-card__mode">Email check</span>
              <h1>Verifying your email…</h1>
              <p className="auth-card__lead">Hold on a moment while we confirm the link and open your studio.</p>
            </>
          ) : (
            <>
              <span className="auth-card__mode">Email check</span>
              <h1>This link has expired.</h1>
              <p className="auth-card__lead">
                Verification links work for 24 hours. Sign in and choose &ldquo;Resend verification link&rdquo; in the
                studio to get a fresh one.
              </p>
              <p className="auth-card__switch">
                <a href="/sign-in">Back to sign in</a>
              </p>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
