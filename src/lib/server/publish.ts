import { uid } from "@/lib/types";
import {
  aggregateScheduleStatus,
  isProvider,
  providerLabel,
  validateScheduleInput,
  type AccountResult,
  type ConnectedAccount,
  type Provider,
  type ScheduleInput,
  type ScheduleRecord,
} from "@/lib/publish";
import { dataPath, readJson, withLock, writeJson } from "./store";
import { getLibraryItem } from "./library";
import { publishYouTubeShort, type YouTubeToken } from "./youtube-publish";

const PUBLISH_DIR = dataPath("publish");
const ACCOUNTS_FILE = dataPath("publish", "accounts.json");
const SCHEDULES_FILE = dataPath("publish", "schedules.json");

interface StoredAccount extends ConnectedAccount {
  token?: YouTubeToken;
}

type Result<T> = { ok: true; value: T } | { ok: false; status: number; code: string; message: string };

function publicAccount(account: StoredAccount): ConnectedAccount {
  const { token: _token, ...rest } = account;
  return rest;
}

export async function listAccounts(userId: string): Promise<ConnectedAccount[]> {
  const accounts = await readJson<StoredAccount[]>(ACCOUNTS_FILE, []);
  return accounts.filter((item) => item.userId === userId).map(publicAccount);
}

async function loadStoredAccounts(): Promise<StoredAccount[]> {
  return readJson<StoredAccount[]>(ACCOUNTS_FILE, []);
}

function normalizeHandle(value: string): string {
  return value.trim().startsWith("@") ? value.trim() : `@${value.trim()}`;
}

export async function addManualAccount(
  userId: string,
  input: { provider?: unknown; handle?: unknown; displayName?: unknown },
  maxAccounts: number,
): Promise<Result<ConnectedAccount>> {
  const provider = input.provider;
  if (!isProvider(provider)) return { ok: false, status: 400, code: "invalid", message: "Choose a platform." };
  const handle = typeof input.handle === "string" ? normalizeHandle(input.handle) : "";
  if (!/^@[A-Za-z0-9._-]{2,40}$/.test(handle)) {
    return { ok: false, status: 400, code: "invalid", message: "Enter a handle such as @yourchannel." };
  }
  const displayName = typeof input.displayName === "string" && input.displayName.trim()
    ? input.displayName.trim().slice(0, 80)
    : handle;
  return withLock(ACCOUNTS_FILE, async () => {
    const accounts = await loadStoredAccounts();
    if (accounts.some((item) => item.userId === userId && item.provider === provider && item.handle.toLowerCase() === handle.toLowerCase())) {
      return { ok: false, status: 409, code: "duplicate", message: "That account is already connected." };
    }
    const mine = accounts.filter((item) => item.userId === userId);
    if (mine.length >= maxAccounts) {
      return {
        ok: false,
        status: 403,
        code: "plan-limit",
        message: `Your plan connects ${maxAccounts} channel${maxAccounts === 1 ? "" : "s"}. Remove one or upgrade to Pro.`,
      };
    }
    const account: StoredAccount = {
      id: uid("acct"),
      userId,
      provider,
      handle,
      displayName,
      status: "manual",
      createdAt: Date.now(),
    };
    accounts.push(account);
    await writeJson(ACCOUNTS_FILE, accounts);
    return { ok: true, value: publicAccount(account) };
  });
}

export async function saveOAuthAccount(
  userId: string,
  input: { provider: Provider; externalId: string; handle: string; displayName: string; token: YouTubeToken },
  maxAccounts: number,
): Promise<Result<ConnectedAccount>> {
  return withLock(ACCOUNTS_FILE, async () => {
    const accounts = await loadStoredAccounts();
    const index = accounts.findIndex(
      (item) => item.userId === userId && item.provider === input.provider && item.externalId === input.externalId,
    );
    if (index >= 0) {
      accounts[index] = {
        ...accounts[index],
        handle: input.handle,
        displayName: input.displayName,
        status: "connected",
        token: input.token,
      };
      await writeJson(ACCOUNTS_FILE, accounts);
      return { ok: true, value: publicAccount(accounts[index]) };
    }
    const mine = accounts.filter((item) => item.userId === userId);
    if (mine.length >= maxAccounts) {
      return {
        ok: false,
        status: 403,
        code: "plan-limit",
        message: `Your plan connects ${maxAccounts} channel${maxAccounts === 1 ? "" : "s"}. Remove one or upgrade to Pro.`,
      };
    }
    const account: StoredAccount = {
      id: uid("acct"),
      userId,
      provider: input.provider,
      handle: input.handle,
      displayName: input.displayName,
      status: "connected",
      externalId: input.externalId,
      token: input.token,
      createdAt: Date.now(),
    };
    accounts.push(account);
    await writeJson(ACCOUNTS_FILE, accounts);
    return { ok: true, value: publicAccount(account) };
  });
}

export async function removeAccount(userId: string, accountId: string): Promise<Result<{ removed: true }>> {
  const schedules = await readJson<ScheduleRecord[]>(SCHEDULES_FILE, []);
  const upcoming = schedules.find(
    (item) => item.userId === userId && item.accountIds.includes(accountId) && (item.status === "scheduled" || item.status === "processing"),
  );
  if (upcoming) {
    return {
      ok: false,
      status: 409,
      code: "in-use",
      message: "This account has upcoming scheduled posts. Cancel them in the calendar first.",
    };
  }
  return withLock(ACCOUNTS_FILE, async () => {
    const accounts = await loadStoredAccounts();
    const next = accounts.filter((item) => !(item.id === accountId && item.userId === userId));
    if (next.length === accounts.length) return { ok: false, status: 404, code: "missing", message: "Account not found." };
    await writeJson(ACCOUNTS_FILE, next);
    return { ok: true as const, value: { removed: true as const } };
  });
}

export async function listSchedules(userId: string): Promise<ScheduleRecord[]> {
  const schedules = await readJson<ScheduleRecord[]>(SCHEDULES_FILE, []);
  return schedules.filter((item) => item.userId === userId).sort((a, b) => a.scheduledFor - b.scheduledFor);
}

export async function createSchedule(userId: string, input: ScheduleInput, now = Date.now()): Promise<Result<ScheduleRecord>> {
  const validation = validateScheduleInput(input, now);
  if (!validation.ok) return { ok: false, status: 400, code: "invalid", message: validation.error };
  const value = validation.value;
  const clip = await getLibraryItem(userId, value.clipId);
  if (!clip) return { ok: false, status: 404, code: "missing-clip", message: "That clip is not in your library." };
  const accounts = (await loadStoredAccounts()).filter((item) => item.userId === userId);
  const chosen = value.accountIds.map((id) => accounts.find((account) => account.id === id));
  if (chosen.some((account) => !account)) {
    return { ok: false, status: 400, code: "missing-account", message: "One of the chosen accounts is not connected to your profile." };
  }
  return withLock(SCHEDULES_FILE, async () => {
    const schedules = await readJson<ScheduleRecord[]>(SCHEDULES_FILE, []);
    const record: ScheduleRecord = {
      id: uid("sch"),
      userId,
      clipId: clip.id,
      clipTitle: clip.title,
      clipUrl: clip.url,
      clipFile: clip.file,
      title: value.title,
      description: value.description,
      privacy: value.privacy,
      scheduledFor: value.scheduledFor,
      accountIds: value.accountIds,
      status: "scheduled",
      results: [],
      createdAt: now,
      updatedAt: now,
    };
    schedules.push(record);
    await writeJson(SCHEDULES_FILE, schedules);
    return { ok: true, value: record };
  });
}

export async function cancelSchedule(userId: string, id: string): Promise<Result<ScheduleRecord>> {
  return withLock(SCHEDULES_FILE, async () => {
    const schedules = await readJson<ScheduleRecord[]>(SCHEDULES_FILE, []);
    const index = schedules.findIndex((item) => item.id === id && item.userId === userId);
    if (index < 0) return { ok: false, status: 404, code: "missing", message: "Scheduled post not found." };
    if (schedules[index].status !== "scheduled") {
      return { ok: false, status: 409, code: "locked", message: "Only posts that have not started publishing can be cancelled." };
    }
    schedules[index] = { ...schedules[index], status: "cancelled", updatedAt: Date.now() };
    await writeJson(SCHEDULES_FILE, schedules);
    return { ok: true, value: schedules[index] };
  });
}

const runnerState = globalThis as unknown as { __cutsroomPublishRunning?: boolean };

/** Publishes every due post: direct upload to connected YouTube channels, ready-to-post for manual accounts. */
export async function runDueSchedules(now = Date.now()): Promise<{ processed: number }> {
  if (runnerState.__cutsroomPublishRunning) return { processed: 0 };
  runnerState.__cutsroomPublishRunning = true;
  try {
    const due = (await readJson<ScheduleRecord[]>(SCHEDULES_FILE, [])).filter(
      (item) => item.status === "scheduled" && item.scheduledFor <= now,
    );
    let processed = 0;
    for (const schedule of due) {
      await withLock(SCHEDULES_FILE, async () => {
        const schedules = await readJson<ScheduleRecord[]>(SCHEDULES_FILE, []);
        const index = schedules.findIndex((item) => item.id === schedule.id);
        if (index < 0 || schedules[index].status !== "scheduled") return;
        schedules[index] = { ...schedules[index], status: "processing", updatedAt: Date.now() };
        await writeJson(SCHEDULES_FILE, schedules);
      });
      const accounts = await loadStoredAccounts();
      const results: AccountResult[] = [];
      for (const accountId of schedule.accountIds) {
        const account = accounts.find((item) => item.id === accountId && item.userId === schedule.userId);
        results.push(await publishToAccount(schedule, account));
      }
      await withLock(SCHEDULES_FILE, async () => {
        const schedules = await readJson<ScheduleRecord[]>(SCHEDULES_FILE, []);
        const index = schedules.findIndex((item) => item.id === schedule.id);
        if (index < 0) return;
        schedules[index] = {
          ...schedules[index],
          status: aggregateScheduleStatus(results),
          results,
          updatedAt: Date.now(),
        };
        await writeJson(SCHEDULES_FILE, schedules);
      });
      processed += 1;
    }
    return { processed };
  } finally {
    runnerState.__cutsroomPublishRunning = false;
  }
}

async function publishToAccount(schedule: ScheduleRecord, account: StoredAccount | undefined): Promise<AccountResult> {
  const now = Date.now();
  if (!account) {
    return { accountId: "", provider: "youtube", status: "failed", message: "The account was disconnected.", updatedAt: now };
  }
  const base = { accountId: account.id, provider: account.provider, updatedAt: now };
  if (account.status === "connected" && account.provider === "youtube" && account.token) {
    try {
      const published = await publishYouTubeShort({
        token: account.token,
        clipFile: schedule.clipFile,
        title: schedule.title,
        description: schedule.description,
        privacy: schedule.privacy,
      });
      if (published.token) {
        await withLock(ACCOUNTS_FILE, async () => {
          const all = await loadStoredAccounts();
          const index = all.findIndex((item) => item.id === account.id);
          if (index >= 0) {
            all[index] = { ...all[index], token: published.token };
            await writeJson(ACCOUNTS_FILE, all);
          }
        });
      }
      return { ...base, status: "published", postUrl: published.postUrl, message: "Published to YouTube." };
    } catch (error) {
      return {
        ...base,
        status: "failed",
        message: error instanceof Error ? error.message : "YouTube upload failed.",
      };
    }
  }
  return {
    ...base,
    status: "ready",
    message: `Ready to post — download the clip and upload it to ${providerLabel(account.provider)} ${account.handle}.`,
  };
}
