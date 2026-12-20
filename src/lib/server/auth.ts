import { createHash, randomBytes, randomUUID, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { normalizeEmail } from "@/lib/auth";
import { dataPath, readJson, withLock, writeJson } from "./store";

const scrypt = promisify(scryptCb) as (password: string, salt: string, keylen: number) => Promise<Buffer>;

const USERS_FILE = dataPath("auth", "users.json");
const SESSIONS_FILE = dataPath("auth", "sessions.json");
const TOKENS_FILE = dataPath("auth", "tokens.json");

export const SESSION_COOKIE = "cutsroom_session";
const SESSION_DAYS = 30;
const VERIFY_HOURS = 24;
const RESET_HOURS = 1;

export interface StoredUser {
  id: string;
  name: string;
  email: string;
  salt: string;
  hash: string;
  emailVerified: boolean;
  verifiedAt?: number;
  createdAt: number;
}

interface StoredSession {
  userId: string;
  createdAt: number;
  expiresAt: number;
}

interface StoredToken {
  tokenHash: string;
  userId: string;
  kind: "verify" | "reset";
  expiresAt: number;
}

export interface ServerUser {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

async function hashPassword(password: string, salt: string): Promise<string> {
  const derived = await scrypt(password, salt, 64);
  return derived.toString("hex");
}

function publicUser(user: StoredUser): ServerUser {
  return { id: user.id, name: user.name, email: user.email, emailVerified: user.emailVerified };
}

export async function listUsers(): Promise<StoredUser[]> {
  return readJson<StoredUser[]>(USERS_FILE, []);
}

export async function findUserById(id: string): Promise<StoredUser | null> {
  return (await listUsers()).find((user) => user.id === id) || null;
}

async function writeSession(token: string, userId: string): Promise<void> {
  await withLock(SESSIONS_FILE, async () => {
    const sessions = await readJson<Record<string, StoredSession>>(SESSIONS_FILE, {});
    const now = Date.now();
    for (const [key, session] of Object.entries(sessions)) {
      if (session.expiresAt <= now) delete sessions[key];
    }
    sessions[sha256(token)] = {
      userId,
      createdAt: now,
      expiresAt: now + SESSION_DAYS * 86400_000,
    };
    await writeJson(SESSIONS_FILE, sessions);
  });
}

export async function startSession(userId: string): Promise<void> {
  const token = randomBytes(32).toString("hex");
  await writeSession(token, userId);
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  });
}

export async function endSession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    await withLock(SESSIONS_FILE, async () => {
      const sessions = await readJson<Record<string, StoredSession>>(SESSIONS_FILE, {});
      delete sessions[sha256(token)];
      await writeJson(SESSIONS_FILE, sessions);
    });
  }
  store.delete(SESSION_COOKIE);
}

export async function getServerUser(): Promise<ServerUser | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const sessions = await readJson<Record<string, StoredSession>>(SESSIONS_FILE, {});
  const session = sessions[sha256(token)];
  if (!session || session.expiresAt <= Date.now()) return null;
  const user = await findUserById(session.userId);
  return user ? publicUser(user) : null;
}

export type SignUpResult =
  | { ok: true; user: ServerUser; verifyToken: string }
  | { ok: false; code: "exists"; message: string };

export async function createAccount(input: {
  name: string;
  email: string;
  password: string;
}): Promise<SignUpResult> {
  const name = input.name.trim().replace(/\s+/g, " ");
  const email = normalizeEmail(input.email);
  return withLock(USERS_FILE, async () => {
    const users = await readJson<StoredUser[]>(USERS_FILE, []);
    if (users.some((user) => user.email === email)) {
      return {
        ok: false as const,
        code: "exists" as const,
        message: "An account with this email already exists. Sign in instead, or reset your password.",
      };
    }
    const salt = randomBytes(16).toString("hex");
    const user: StoredUser = {
      id: `usr_${randomUUID()}`,
      name,
      email,
      salt,
      hash: await hashPassword(input.password, salt),
      emailVerified: false,
      createdAt: Date.now(),
    };
    users.push(user);
    await writeJson(USERS_FILE, users);
    const verifyToken = await issueToken(user.id, "verify", VERIFY_HOURS);
    return { ok: true as const, user: publicUser(user), verifyToken };
  });
}

export type SignInResult =
  | { ok: true; user: ServerUser }
  | { ok: false; code: "missing" | "invalid"; message: string };

export async function verifyCredentials(input: { email: string; password: string }): Promise<SignInResult> {
  const email = normalizeEmail(input.email);
  const user = (await listUsers()).find((item) => item.email === email);
  if (!user) {
    return {
      ok: false,
      code: "missing",
      message: "No Cutsroom account uses that email. Create one instead.",
    };
  }
  const candidate = Buffer.from(await hashPassword(input.password, user.salt), "hex");
  const expected = Buffer.from(user.hash, "hex");
  const match = candidate.length === expected.length && timingSafeEqual(candidate, expected);
  if (!match) {
    return {
      ok: false,
      code: "invalid",
      message: "That password does not match this account. Check it and try again.",
    };
  }
  return { ok: true, user: publicUser(user) };
}

export async function findOrCreateDemoUser(): Promise<ServerUser> {
  const email = "demo@cutsroom.local";
  return withLock(USERS_FILE, async () => {
    const users = await readJson<StoredUser[]>(USERS_FILE, []);
    const existing = users.find((user) => user.email === email);
    if (existing) {
      if (!existing.emailVerified) {
        existing.emailVerified = true;
        await writeJson(USERS_FILE, users);
      }
      return publicUser(existing);
    }
    const salt = randomBytes(16).toString("hex");
    const user: StoredUser = {
      id: "usr_demo",
      name: "Demo creator",
      email,
      salt,
      hash: await hashPassword(randomBytes(24).toString("hex"), salt),
      emailVerified: true,
      verifiedAt: Date.now(),
      createdAt: Date.now(),
    };
    users.push(user);
    await writeJson(USERS_FILE, users);
    return publicUser(user);
  });
}

async function issueToken(userId: string, kind: "verify" | "reset", ttlHours: number): Promise<string> {
  const token = randomBytes(32).toString("hex");
  await withLock(TOKENS_FILE, async () => {
    const tokens = await readJson<StoredToken[]>(TOKENS_FILE, []);
    const now = Date.now();
    const kept = tokens.filter(
      (item) => item.expiresAt > now && !(item.userId === userId && item.kind === kind),
    );
    kept.push({ tokenHash: sha256(token), userId, kind, expiresAt: now + ttlHours * 3600_000 });
    await writeJson(TOKENS_FILE, kept);
  });
  return token;
}

export async function issueVerificationToken(userId: string): Promise<string> {
  return issueToken(userId, "verify", VERIFY_HOURS);
}

export async function issueResetToken(userId: string): Promise<string> {
  return issueToken(userId, "reset", RESET_HOURS);
}

export async function verifyEmailToken(token: string): Promise<ServerUser | null> {
  if (!token) return null;
  const tokenHash = sha256(token);
  const tokens = await readJson<StoredToken[]>(TOKENS_FILE, []);
  const found = tokens.find(
    (item) => item.tokenHash === tokenHash && item.kind === "verify" && item.expiresAt > Date.now(),
  );
  if (!found) return null;
  const user = await withLock(USERS_FILE, async () => {
    const users = await readJson<StoredUser[]>(USERS_FILE, []);
    const target = users.find((item) => item.id === found.userId);
    if (!target) return null;
    target.emailVerified = true;
    target.verifiedAt = Date.now();
    await writeJson(USERS_FILE, users);
    return target;
  });
  await withLock(TOKENS_FILE, async () => {
    const current = await readJson<StoredToken[]>(TOKENS_FILE, []);
    await writeJson(
      TOKENS_FILE,
      current.filter((item) => item.tokenHash !== tokenHash),
    );
  });
  return user ? publicUser(user) : null;
}

export async function resetPasswordWithToken(token: string, password: string): Promise<ServerUser | null> {
  if (!token) return null;
  const tokenHash = sha256(token);
  const tokens = await readJson<StoredToken[]>(TOKENS_FILE, []);
  const found = tokens.find(
    (item) => item.tokenHash === tokenHash && item.kind === "reset" && item.expiresAt > Date.now(),
  );
  if (!found) return null;
  const salt = randomBytes(16).toString("hex");
  const hash = await hashPassword(password, salt);
  const user = await withLock(USERS_FILE, async () => {
    const users = await readJson<StoredUser[]>(USERS_FILE, []);
    const target = users.find((item) => item.id === found.userId);
    if (!target) return null;
    target.salt = salt;
    target.hash = hash;
    // A reset link also proves control of the inbox.
    target.emailVerified = true;
    target.verifiedAt = target.verifiedAt || Date.now();
    await writeJson(USERS_FILE, users);
    return target;
  });
  await withLock(TOKENS_FILE, async () => {
    const current = await readJson<StoredToken[]>(TOKENS_FILE, []);
    await writeJson(
      TOKENS_FILE,
      current.filter((item) => item.tokenHash !== tokenHash && !(item.userId === found.userId && item.kind === "reset")),
    );
  });
  // Invalidate open sessions for this account after a password reset.
  await withLock(SESSIONS_FILE, async () => {
    const sessions = await readJson<Record<string, StoredSession>>(SESSIONS_FILE, {});
    for (const [key, session] of Object.entries(sessions)) {
      if (session.userId === found.userId) delete sessions[key];
    }
    await writeJson(SESSIONS_FILE, sessions);
  });
  return user ? publicUser(user) : null;
}
