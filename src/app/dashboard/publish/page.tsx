import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PublishClient } from "@/components/publish/PublishClient";
import { getServerUser } from "@/lib/server/auth";
import { getBilling, getEffectiveLimits, stripeConfigured, stripeWebhookConfigured } from "@/lib/server/billing";
import { getUsageRecord } from "@/lib/server/export-queue";
import { listLibrary } from "@/lib/server/library";
import { listAccounts, listSchedules, runDueSchedules } from "@/lib/server/publish";
import { quotaStatus, utcDay } from "@/lib/usage";

export const metadata: Metadata = {
  title: "Publish & calendar — Cutsroom",
};

export const dynamic = "force-dynamic";

const OAUTH_NOTICES: Record<string, { tone: "success" | "error"; text: string }> = {
  connected: { tone: "success", text: "YouTube connected. Scheduled clips will upload straight to your channel." },
  unconfigured: {
    tone: "error",
    text: "Direct YouTube publishing needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET set on this server.",
  },
  unsupported: { tone: "error", text: "That platform only supports manual channels for now. Add it under Add a channel." },
  state: { tone: "error", text: "The sign-in check expired. Try connecting YouTube again." },
  denied: { tone: "error", text: "Google sign-in was cancelled, so no channel was connected." },
  token: { tone: "error", text: "Google did not return an access token. Try connecting YouTube again." },
  channel: { tone: "error", text: "No YouTube channel was found for that Google account." },
  limit: { tone: "error", text: "You have reached your plan's connected account limit." },
  save: { tone: "error", text: "The channel could not be saved. Try again." },
  error: { tone: "error", text: "YouTube could not be connected. Try again in a moment." },
};

const BILLING_NOTICE = {
  tone: "success" as const,
  text: "Payment received. Pro limits unlock as soon as Stripe confirms the subscription.",
};

export default async function PublishPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; clip?: string; oauth?: string; billing?: string }>;
}) {
  const user = await getServerUser();
  if (!user) redirect("/sign-in?next=/dashboard/publish");
  const params = await searchParams;
  await runDueSchedules().catch(() => undefined);
  const [clips, accounts, schedules, billing, effective, usageRecord] = await Promise.all([
    listLibrary(user.id),
    listAccounts(user.id),
    listSchedules(user.id),
    getBilling(user.id),
    getEffectiveLimits(user.id),
    getUsageRecord(user.id),
  ]);
  const now = Date.now();
  const usage = quotaStatus(usageRecord ?? { day: utcDay(now), exports: 0, seconds: 0 }, effective.limits, now);
  const notice = params.oauth
    ? OAUTH_NOTICES[params.oauth] || { tone: "error" as const, text: "YouTube could not be connected. Try again." }
    : params.billing === "success"
      ? BILLING_NOTICE
      : null;
  const tabParam = params.tab;
  const initialTab =
    tabParam === "library" || tabParam === "accounts" || tabParam === "billing" || tabParam === "calendar"
      ? tabParam
      : "calendar";

  return (
    <PublishClient
      userName={user.name}
      userEmail={user.email}
      initialClips={clips}
      initialAccounts={accounts}
      initialSchedules={schedules}
      plan={effective.plan}
      limits={effective.limits}
      usage={usage}
      stripeConfigured={stripeConfigured()}
      webhookConfigured={stripeWebhookConfigured()}
      hasCustomer={Boolean(billing.stripeCustomerId)}
      oauthConfigured={Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)}
      initialTab={initialTab}
      initialClipId={params.clip || ""}
      notice={notice}
    />
  );
}
