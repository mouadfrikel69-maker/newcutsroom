import assert from "node:assert/strict";
import test from "node:test";
import {
  limitsFromEnv,
  quotaStatus,
  reserveQuota,
  rollUsage,
  utcDay,
  type UsageLimits,
  type UsageRecord,
} from "../src/lib/usage.ts";

const LIMITS: UsageLimits = { dailyExports: 3, dailySeconds: 60 };

test("limitsFromEnv falls back to the free defaults and accepts overrides", () => {
  assert.deepEqual(limitsFromEnv({}), { dailyExports: 5, dailySeconds: 180 });
  assert.deepEqual(limitsFromEnv({ EXPORT_DAILY_LIMIT: "8", EXPORT_DAILY_SECONDS: "300" }), {
    dailyExports: 8,
    dailySeconds: 300,
  });
  assert.deepEqual(limitsFromEnv({ EXPORT_DAILY_LIMIT: "-1", EXPORT_DAILY_SECONDS: "abc" }), {
    dailyExports: 5,
    dailySeconds: 180,
  });
});

test("usage rolls over at UTC midnight", () => {
  const now = Date.UTC(2026, 11, 19, 23, 59, 0);
  const record: UsageRecord = { day: utcDay(now), exports: 2, seconds: 40 };
  assert.deepEqual(rollUsage(record, now), record);
  const tomorrow = now + 2 * 60 * 1000;
  assert.deepEqual(rollUsage(record, tomorrow), { day: "2026-12-20", exports: 0, seconds: 0 });
});

test("reserveQuota counts each export and its seconds until both limits are hit", () => {
  const now = Date.UTC(2026, 11, 19, 12, 0, 0);
  let record: UsageRecord | null = null;
  const seconds = [20, 25, 15];
  for (const length of seconds) {
    const decision = reserveQuota(record, LIMITS, { seconds: length }, now);
    assert.equal(decision.ok, true);
    if (decision.ok) record = decision.usage;
  }
  assert.deepEqual(record, { day: "2026-12-19", exports: 3, seconds: 60 });

  const fourth = reserveQuota(record, LIMITS, { seconds: 1 }, now);
  assert.equal(fourth.ok, false);
  if (!fourth.ok) {
    assert.equal(fourth.code, "export-limit");
    assert.equal(fourth.status.remainingExports, 0);
    assert.equal(fourth.status.remainingSeconds, 0);
    assert.equal(fourth.status.resetAt, Date.UTC(2026, 11, 20, 0, 0, 0));
  }
});

test("reserveQuota refuses a clip longer than the remaining seconds and leaves usage untouched", () => {
  const now = Date.UTC(2026, 11, 19, 12, 0, 0);
  const record: UsageRecord = { day: "2026-12-19", exports: 1, seconds: 50 };
  const decision = reserveQuota(record, LIMITS, { seconds: 15 }, now);
  assert.equal(decision.ok, false);
  if (!decision.ok) {
    assert.equal(decision.code, "second-limit");
    assert.equal(decision.status.usedExports, 1);
    assert.equal(decision.status.usedSeconds, 50);
    assert.equal(decision.status.remainingSeconds, 10);
  }
});

test("quotaStatus reports what is left for the current day", () => {
  const now = Date.UTC(2026, 11, 19, 8, 30, 0);
  const status = quotaStatus({ day: "2026-12-19", exports: 1, seconds: 12.5 }, LIMITS, now);
  assert.equal(status.remainingExports, 2);
  assert.equal(status.remainingSeconds, 47.5);
  assert.equal(status.limitExports, 3);
  assert.equal(status.limitSeconds, 60);
});
