export interface Session {
  name: string;
  email: string;
  emailVerified: boolean;
}

export class AuthError extends Error {
  code: "exists" | "invalid" | "missing" | "expired" | "network";

  constructor(code: AuthError["code"], message: string) {
    super(message);
    this.name = "AuthError";
    this.code = code;
  }
}

export function validateName(value: string) {
  const name = value.trim().replace(/\s+/g, " ");
  if (!name) return "Enter your name so we know whose cutting room this is.";
  if (name.length < 2) return "Your name needs at least 2 characters.";
  if (name.length > 60) return "Keep your name to 60 characters or fewer.";
  return "";
}

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export function validateEmail(value: string) {
  const email = normalizeEmail(value);
  if (!email) return "Enter your email address.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return "Enter a valid email address, like you@studio.com.";
  return "";
}

export function validatePassword(value: string) {
  if (!value) return "Enter your password.";
  if (value.length < 8) return "Use at least 8 characters.";
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) return "Include at least one letter and one number.";
  return "";
}

async function postJson<T>(url: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body ?? {}),
    });
  } catch {
    throw new AuthError("network", "Could not reach Cutsroom. Check your connection and try again.");
  }
  const data = (await response.json().catch(() => ({}))) as T & { error?: string; code?: string };
  if (!response.ok) {
    const code = (data.code as AuthError["code"]) || (response.status === 409 ? "exists" : "invalid");
    throw new AuthError(code, data.error || "Something went wrong. Please try again.");
  }
  return data;
}

export interface SignUpResult {
  session: Session;
  emailSent: boolean;
  verifyUrl?: string;
}

export async function signUp(input: { name: string; email: string; password: string }): Promise<SignUpResult> {
  const data = await postJson<{ user: Session; emailSent: boolean; verifyUrl?: string }>(
    "/api/auth/sign-up",
    input,
  );
  return { session: data.user, emailSent: data.emailSent, verifyUrl: data.verifyUrl };
}

export async function signIn(input: { email: string; password: string }): Promise<Session> {
  const data = await postJson<{ user: Session }>("/api/auth/sign-in", input);
  return data.user;
}

export async function enterDemoWorkspace(): Promise<Session> {
  const data = await postJson<{ user: Session }>("/api/auth/demo");
  return data.user;
}

export async function signOut(): Promise<void> {
  try {
    await fetch("/api/auth/sign-out", { method: "POST" });
  } catch {
    // The dashboard redirect below still clears the page state.
  }
}

export async function requestPasswordReset(email: string): Promise<{ message: string; resetUrl?: string }> {
  return postJson<{ message: string; resetUrl?: string }>("/api/auth/forgot-password", { email });
}

export async function resetPassword(token: string, password: string): Promise<Session> {
  const data = await postJson<{ user: Session }>("/api/auth/reset-password", { token, password });
  return data.user;
}

export async function resendVerification(email: string): Promise<{ token?: string }> {
  return postJson<{ sent: boolean; token?: string }>("/api/auth/verify-email", { resendFor: email });
}
