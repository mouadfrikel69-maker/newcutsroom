import test from "node:test";
import assert from "node:assert/strict";
import {
  aggregateScheduleStatus,
  monthGrid,
  summarizeClipSchedules,
  validateScheduleInput,
} from "../src/lib/publish.ts";
import { limitsForPlan, usagePercent } from "../src/lib/plans.ts";
import {
  normalizeChannelName,
  parseYouTubeUrl,
  validateOwnership,
} from "../src/lib/youtube-import.ts";
import { createHmac } from "node:crypto";
import { checkoutParams, planFromSubscription, verifyStripeSignature } from "../src/lib/stripe.ts";

test("plan limits: free versus pro", () => {
  assert.deepEqual(limitsForPlan("free"), { dailyExports: 5, dailySeconds: 180, libraryClips: 12, connectedAccounts: 1 });
  assert.deepEqual(limitsForPlan("pro"), { dailyExports: 100, dailySeconds: 3600, libraryClips: 500, connectedAccounts: 10 });
  assert.equal(usagePercent(50, 100), 50);
  assert.equal(usagePercent(0, 0), 0);
  assert.equal(usagePercent(200, 100), 100);
});

test("schedule input validation: happy path and rejections", () => {
  const now = Date.UTC(2026, 0, 10, 12, 0, 0);
  const ok = validateScheduleInput(
    {
      clipId: "clip_1",
      title: "  My   hook  ",
      description: "#shorts",
      privacy: "unlisted",
      scheduledFor: now + 3600_000,
      accountIds: ["acct_1", "acct_1", "acct_2"],
    },
    now,
  );
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.value.title, "My hook");
    assert.deepEqual(ok.value.accountIds, ["acct_1", "acct_2"]);
    assert.equal(ok.value.privacy, "unlisted");
  }
  assert.equal(validateScheduleInput({ clipId: "", title: "x", scheduledFor: now + 1000, accountIds: ["a"] }, now).ok, false);
  assert.equal(validateScheduleInput({ clipId: "c", title: "", scheduledFor: now + 1000, accountIds: ["a"] }, now).ok, false);
  assert.equal(validateScheduleInput({ clipId: "c", title: "x".repeat(101), scheduledFor: now + 1000, accountIds: ["a"] }, now).ok, false);
  assert.equal(validateScheduleInput({ clipId: "c", title: "t", scheduledFor: now - 3600_000, accountIds: ["a"] }, now).ok, false);
  assert.equal(validateScheduleInput({ clipId: "c", title: "t", scheduledFor: now + 1000, accountIds: [] }, now).ok, false);
  const defaults = validateScheduleInput({ clipId: "c", title: "t", scheduledFor: now + 1000, accountIds: ["a"], privacy: "bogus" }, now);
  assert.equal(defaults.ok, true);
  if (defaults.ok) assert.equal(defaults.value.privacy, "public");
});

test("aggregate schedule status", () => {
  const at = 1;
  assert.equal(aggregateScheduleStatus([{ accountId: "a", provider: "youtube", status: "published", updatedAt: at }]), "published");
  assert.equal(aggregateScheduleStatus([{ accountId: "a", provider: "tiktok", status: "ready", updatedAt: at }]), "ready");
  assert.equal(
    aggregateScheduleStatus([
      { accountId: "a", provider: "youtube", status: "published", updatedAt: at },
      { accountId: "b", provider: "tiktok", status: "ready", updatedAt: at },
    ]),
    "partial",
  );
  assert.equal(
    aggregateScheduleStatus([
      { accountId: "a", provider: "youtube", status: "failed", updatedAt: at },
      { accountId: "b", provider: "tiktok", status: "failed", updatedAt: at },
    ]),
    "failed",
  );
});

test("clip schedule summary drives the studio badge", () => {
  const now = 1_700_000_000_000;
  assert.equal(summarizeClipSchedules([], "clip_1").status, "none");
  const scheduled = summarizeClipSchedules(
    [
      { clipId: "clip_1", status: "cancelled", scheduledFor: now },
      { clipId: "clip_1", status: "scheduled", scheduledFor: now + 2000 },
      { clipId: "clip_1", status: "scheduled", scheduledFor: now + 1000 },
    ],
    "clip_1",
  );
  assert.equal(scheduled.status, "scheduled");
  assert.equal(scheduled.count, 2);
  assert.equal(scheduled.nextFor, now + 1000);
  const published = summarizeClipSchedules([{ clipId: "clip_1", status: "published", scheduledFor: now }], "clip_1");
  assert.equal(published.label, "Published");
});

test("month grid is six Monday-first weeks containing the month", () => {
  const cells = monthGrid(2026, 11); // December 2026 starts on a Tuesday
  assert.equal(cells.length, 42);
  assert.equal(cells[0].date, "2026-11-30");
  assert.equal(cells[1].date, "2026-12-01");
  assert.equal(cells[1].inMonth, true);
  assert.equal(cells.filter((cell) => cell.inMonth).length, 31);
});

test("YouTube URL parsing", () => {
  assert.deepEqual(parseYouTubeUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30"), {
    videoId: "dQw4w9WgXcQ",
    canonicalUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    kind: "video",
  });
  assert.equal(parseYouTubeUrl("https://youtu.be/dQw4w9WgXcQ")?.videoId, "dQw4w9WgXcQ");
  assert.equal(parseYouTubeUrl("https://youtube.com/shorts/abc123XYZ09")?.kind, "short");
  assert.equal(parseYouTubeUrl("https://example.com/watch?v=dQw4w9WgXcQ"), null);
  assert.equal(parseYouTubeUrl("https://www.youtube.com/watch?v=bad"), null);
  assert.equal(parseYouTubeUrl("https://www.youtube.com/channel/UC123"), null);
});

test("ownership attestation requires both confirmations and the matching channel name", () => {
  const base = { confirmOwnership: true, confirmPermission: true, channelName: "@Cutsroom Studio" };
  assert.equal(normalizeChannelName("@Cutsroom  Studio"), "cutsroom studio");
  assert.equal(validateOwnership(base, "Cutsroom Studio").ok, true);
  assert.equal(validateOwnership({ ...base, confirmOwnership: false }, "Cutsroom Studio").ok, false);
  assert.equal(validateOwnership({ ...base, confirmPermission: false }, "Cutsroom Studio").ok, false);
  assert.equal(validateOwnership({ ...base, channelName: "Someone Else" }, "Cutsroom Studio").ok, false);
  assert.equal(validateOwnership(base, "").ok, false);
  assert.equal(validateOwnership(base, null).ok, false);
});

test("Stripe webhook signature verification", () => {
  const secret = "whsec_test";
  const payload = JSON.stringify({ id: "evt_1", type: "checkout.session.completed", data: { object: {} } });
  const t = 1_700_000_000;
  const sig = createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex");
  assert.equal(verifyStripeSignature(payload, `t=${t},v1=${sig}`, secret, t + 10), true);
  assert.equal(verifyStripeSignature(payload, `t=${t},v1=deadbeef`, secret, t + 10), false);
  assert.equal(verifyStripeSignature(payload, `t=${t},v1=${sig}`, secret, t + 1000), false);
  assert.equal(verifyStripeSignature(payload, null, secret, t), false);
  assert.equal(verifyStripeSignature(payload, `t=${t},v1=${sig}`, "", t), false);
});

test("subscription status maps to plan", () => {
  const now = 1_700_000_000_000;
  assert.equal(planFromSubscription({ status: "active" }, now).plan, "pro");
  assert.equal(planFromSubscription({ status: "trialing" }, now).plan, "pro");
  assert.equal(planFromSubscription({ status: "canceled", current_period_end: now / 1000 + 60 }, now).plan, "pro");
  assert.equal(planFromSubscription({ status: "canceled", current_period_end: now / 1000 - 60 }, now).plan, "free");
  assert.equal(planFromSubscription({ status: "incomplete_expired" }, now).plan, "free");
  assert.equal(planFromSubscription(null, now).plan, "free");
});

test("checkout params carry the user id for webhook matching", () => {
  const params = checkoutParams({
    userId: "user_1",
    priceId: "price_123",
    successUrl: "https://cutsroom.test/dashboard/publish?billing=success",
    cancelUrl: "https://cutsroom.test/pricing",
    customerEmail: "a@b.test",
  });
  assert.equal(params.get("mode"), "subscription");
  assert.equal(params.get("line_items[0][price]"), "price_123");
  assert.equal(params.get("metadata[userId]"), "user_1");
  assert.equal(params.get("subscription_data[metadata][userId]"), "user_1");
  assert.equal(params.get("customer_email"), "a@b.test");
});
