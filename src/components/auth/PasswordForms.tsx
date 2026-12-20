"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Logo } from "@/components/brand/Logo";
import { requestPasswordReset, resetPassword, validateEmail, validatePassword } from "@/lib/auth";

function SimpleShell({ children }: { children: React.ReactNode }) {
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
        <div className="auth-card">{children}</div>
      </main>
    </div>
  );
}

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<{ message: string; resetUrl?: string } | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const emailError = validateEmail(email);
    if (emailError) {
      setError(emailError);
      return;
    }
    setBusy(true);
    setError("");
    try {
      setSent(await requestPasswordReset(email));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not send the reset link.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SimpleShell>
      <span className="auth-card__mode">Reset password</span>
      <h1>Forgot your password?</h1>
      <p className="auth-card__lead">Enter the email you signed up with and we will send a link to choose a new password.</p>
      {sent ? (
        <div role="status">
          <p className="auth-card__lead">{sent.message}</p>
          {sent.resetUrl && (
            <>
              <p className="auth-card__lead">No email provider is connected here, so use your reset link directly:</p>
              <a className="btn btn-primary btn-block" href={sent.resetUrl}>
                Open reset link
              </a>
            </>
          )}
        </div>
      ) : (
        <form className="auth-form" noValidate onSubmit={submit}>
          <div className="field">
            <label className="field__label" htmlFor="reset-email">
              Email address
            </label>
            <div className="field__control">
              <input
                id="reset-email"
                className="field__input"
                type="email"
                autoComplete="email"
                placeholder="you@studio.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            {error && (
              <p className="field__error" role="alert">
                {error}
              </p>
            )}
          </div>
          <button type="submit" className="btn btn-primary btn-lg btn-block auth-submit" disabled={busy}>
            {busy ? "Sending…" : "Send reset link"}
          </button>
        </form>
      )}
      <p className="auth-card__switch">
        <a href="/sign-in">Back to sign in</a>
      </p>
    </SimpleShell>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const passwordError = validatePassword(password);
    if (passwordError) {
      setError(passwordError);
      return;
    }
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    if (!token) {
      setError("This reset link is missing its token. Ask for a new link.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await resetPassword(token, password);
      router.push("/dashboard?reset=1");
      router.refresh();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not reset the password.");
      setBusy(false);
    }
  };

  return (
    <SimpleShell>
      <span className="auth-card__mode">New password</span>
      <h1>Choose a new password.</h1>
      <p className="auth-card__lead">Pick something at least 8 characters long with a letter and a number.</p>
      <form className="auth-form" noValidate onSubmit={submit}>
        <div className="field">
          <label className="field__label" htmlFor="new-password">
            New password
          </label>
          <div className="field__control">
            <input
              id="new-password"
              className="field__input"
              type="password"
              autoComplete="new-password"
              placeholder="At least 8 characters"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>
        </div>
        <div className="field">
          <label className="field__label" htmlFor="confirm-password">
            Repeat password
          </label>
          <div className="field__control">
            <input
              id="confirm-password"
              className="field__input"
              type="password"
              autoComplete="new-password"
              placeholder="Same password again"
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
            />
          </div>
        </div>
        {error && (
          <p className="field__error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn-primary btn-lg btn-block auth-submit" disabled={busy}>
          {busy ? "Saving…" : "Save password and open studio"}
        </button>
      </form>
      <p className="auth-card__switch">
        <a href="/sign-in">Back to sign in</a>
      </p>
    </SimpleShell>
  );
}
