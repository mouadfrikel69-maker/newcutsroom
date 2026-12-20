export interface UsageLimits {
  dailyExports: number;
  dailySeconds: number;
}

export interface UsageRecord {
  day: string;
  exports: number;
  seconds: number;
}

export interface ExportRequest {
  seconds: number;
}

export interface QuotaStatus {
  day: string;
  usedExports: number;
  remainingExports: number;
  usedSeconds: number;
  remainingSeconds: number;
  limitExports: number;
  limitSeconds: number;
  resetAt: number;
}

export function limitsFromEnv(env: Record<string, string | undefined> = process.env): UsageLimits {
  const exportsLimit = Number.parseInt(env.EXPORT_DAILY_LIMIT || "", 10);
  const secondsLimit = Number.parseInt(env.EXPORT_DAILY_SECONDS || "", 10);
  return {
    dailyExports: Number.isFinite(exportsLimit) && exportsLimit > 0 ? exportsLimit : 5,
    dailySeconds: Number.isFinite(secondsLimit) && secondsLimit > 0 ? secondsLimit : 180,
  };
}

export function utcDay(timestamp: number): string {
  return new Date(timestamp).toISOString().slice(0, 10);
}

export function nextUtcMidnight(timestamp: number): number {
  const date = new Date(timestamp);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1);
}

export function emptyUsage(now: number): UsageRecord {
  return { day: utcDay(now), exports: 0, seconds: 0 };
}

export function rollUsage(record: UsageRecord | null, now: number): UsageRecord {
  const day = utcDay(now);
  if (!record || record.day !== day) return { day, exports: 0, seconds: 0 };
  return record;
}

export function quotaStatus(record: UsageRecord, limits: UsageLimits, now: number): QuotaStatus {
  const current = rollUsage(record, now);
  return {
    day: current.day,
    usedExports: current.exports,
    remainingExports: Math.max(0, limits.dailyExports - current.exports),
    usedSeconds: Math.round(current.seconds * 10) / 10,
    remainingSeconds: Math.max(0, Math.round((limits.dailySeconds - current.seconds) * 10) / 10),
    limitExports: limits.dailyExports,
    limitSeconds: limits.dailySeconds,
    resetAt: nextUtcMidnight(now),
  };
}

export type QuotaDecision =
  | { ok: true; usage: UsageRecord; status: QuotaStatus }
  | { ok: false; code: "export-limit" | "second-limit" | "invalid"; message: string; status: QuotaStatus };

export function reserveQuota(
  record: UsageRecord | null,
  limits: UsageLimits,
  request: ExportRequest,
  now: number,
): QuotaDecision {
  const usage = rollUsage(record, now);
  const status = quotaStatus(usage, limits, now);
  const seconds = Math.max(0, Math.round(request.seconds * 10) / 10);
  if (!Number.isFinite(seconds) || request.seconds <= 0) {
    return { ok: false, code: "invalid", message: "The clip length is not valid.", status };
  }
  if (status.remainingExports <= 0) {
    return {
      ok: false,
      code: "export-limit",
      message: `You have used all ${limits.dailyExports} exports for today. Your allowance resets at ${new Date(status.resetAt).toISOString()}.`,
      status,
    };
  }
  if (seconds > status.remainingSeconds) {
    return {
      ok: false,
      code: "second-limit",
      message: `This ${seconds.toFixed(1)}s clip would go past your ${limits.dailySeconds}s daily export allowance (${status.remainingSeconds.toFixed(1)}s left). Shorten the clip or wait for the reset.`,
      status,
    };
  }
  const updated: UsageRecord = {
    day: usage.day,
    exports: usage.exports + 1,
    seconds: Math.round((usage.seconds + seconds) * 10) / 10,
  };
  return { ok: true, usage: updated, status: quotaStatus(updated, limits, now) };
}
