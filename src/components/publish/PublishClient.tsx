"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CalendarDays,
  CircleCheck,
  Clock3,
  CreditCard,
  Download,
  ExternalLink,
  Film,
  LoaderCircle,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Users,
} from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import {
  dayKey,
  groupByDay,
  monthGrid,
  providerLabel,
  scheduleStatusLabel,
  summarizeClipSchedules,
  type ClipLibraryItem,
  type ConnectedAccount,
  type Provider,
  type ScheduleRecord,
} from "@/lib/publish";
import { PLANS, usagePercent, type PlanId, type PlanLimits } from "@/lib/plans";
import type { QuotaStatus } from "@/lib/usage";

type TabId = "calendar" | "library" | "accounts" | "billing";

interface PublishClientProps {
  userName: string;
  userEmail: string;
  initialClips: ClipLibraryItem[];
  initialAccounts: ConnectedAccount[];
  initialSchedules: ScheduleRecord[];
  plan: PlanId;
  limits: PlanLimits;
  usage: QuotaStatus;
  stripeConfigured: boolean;
  webhookConfigured: boolean;
  hasCustomer: boolean;
  oauthConfigured: boolean;
  initialTab: TabId;
  initialClipId: string;
  notice: { tone: "success" | "error"; text: string } | null;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function formatTimeUtc(ms: number): string {
  const date = new Date(ms);
  return `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())} UTC`;
}

function formatDateUtc(ms: number, withTime = true): string {
  const date = new Date(ms);
  const base = `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()].slice(0, 3)} ${date.getUTCFullYear()}`;
  return withTime ? `${base}, ${formatTimeUtc(ms)}` : base;
}

function toInputValue(ms: number): string {
  const date = new Date(ms);
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}T${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}`;
}

function defaultScheduleValue(): string {
  const next = new Date(Date.now() + 24 * 60 * 60 * 1000);
  next.setUTCMinutes(0, 0, 0);
  next.setUTCHours(10);
  return toInputValue(next.getTime());
}

function statusTone(status: ScheduleRecord["status"]): string {
  if (status === "published") return "ok";
  if (status === "failed") return "bad";
  if (status === "partial" || status === "ready") return "warn";
  if (status === "cancelled") return "muted";
  return "info";
}

function providerBadge(provider: Provider): string {
  if (provider === "youtube") return "YT";
  if (provider === "tiktok") return "TT";
  return "IG";
}

export function PublishClient(props: PublishClientProps) {
  const [tab, setTab] = useState<TabId>(props.initialTab);
  const [clips, setClips] = useState(props.initialClips);
  const [accounts, setAccounts] = useState(props.initialAccounts);
  const [schedules, setSchedules] = useState(props.initialSchedules);
  const [notice, setNotice] = useState(props.notice);
  const [busy, setBusy] = useState<string>("");
  const [error, setError] = useState("");

  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getUTCFullYear());
  const [viewMonth, setViewMonth] = useState(now.getUTCMonth());
  const [selectedDay, setSelectedDay] = useState<string>("");

  const [formClipId, setFormClipId] = useState(props.initialClipId || props.initialClips[0]?.id || "");
  const [formTitle, setFormTitle] = useState(() => {
    const clip = props.initialClips.find((item) => item.id === props.initialClipId) || props.initialClips[0];
    return clip?.title || "";
  });
  const [formDescription, setFormDescription] = useState("");
  const [formWhen, setFormWhen] = useState(defaultScheduleValue);
  const [formPrivacy, setFormPrivacy] = useState<"public" | "unlisted" | "private">("public");
  const [formAccounts, setFormAccounts] = useState<string[]>(() => props.initialAccounts.map((item) => item.id));

  const [manualProvider, setManualProvider] = useState<Provider>("youtube");
  const [manualHandle, setManualHandle] = useState("");
  const [manualName, setManualName] = useState("");

  const [usage, setUsage] = useState(props.usage);
  const [plan, setPlan] = useState(props.plan);
  const [hasCustomer, setHasCustomer] = useState(props.hasCustomer);
  const [interval, setInterval] = useState<"monthly" | "yearly">("monthly");

  const days = useMemo(() => groupByDay(schedules.filter((item) => item.status !== "cancelled")), [schedules]);
  const dayMap = useMemo(() => new Map(days.map((day) => [day.date, day.items])), [days]);
  const cells = useMemo(() => monthGrid(viewYear, viewMonth), [viewYear, viewMonth]);
  const activeAccounts = accounts.filter((item) => formAccounts.includes(item.id));

  const refreshSchedules = async () => {
    const response = await fetch("/api/publish/schedules", { cache: "no-store" });
    const data = (await response.json().catch(() => ({}))) as { schedules?: ScheduleRecord[]; error?: string };
    if (response.ok && data.schedules) setSchedules(data.schedules);
  };

  const refreshStatus = async () => {
    const response = await fetch("/api/billing/status", { cache: "no-store" });
    const data = (await response.json().catch(() => ({}))) as {
      plan?: PlanId;
      usage?: QuotaStatus;
      hasCustomer?: boolean;
    };
    if (response.ok && data.plan) {
      setPlan(data.plan);
      if (data.usage) setUsage(data.usage);
      if (typeof data.hasCustomer === "boolean") setHasCustomer(data.hasCustomer);
    }
  };

  useEffect(() => {
    const timer = window.setInterval(() => {
      void refreshSchedules();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (props.initialTab === "billing") void refreshStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const moveMonth = (delta: number) => {
    const next = new Date(Date.UTC(viewYear, viewMonth + delta, 1));
    setViewYear(next.getUTCFullYear());
    setViewMonth(next.getUTCMonth());
    setSelectedDay("");
  };

  const chooseClip = (clip: ClipLibraryItem) => {
    setFormClipId(clip.id);
    setFormTitle(clip.title);
    setTab("calendar");
    setError("");
  };

  const submitSchedule = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setNotice(null);
    const when = Date.parse(`${formWhen}:00Z`);
    if (!formClipId) {
      setError("Choose a clip from your library first.");
      return;
    }
    if (!formAccounts.length) {
      setError("Connect an account and tick it for this post.");
      return;
    }
    setBusy("schedule");
    try {
      const response = await fetch("/api/publish/schedules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clipId: formClipId,
          title: formTitle,
          description: formDescription,
          scheduledFor: when,
          privacy: formPrivacy,
          accountIds: formAccounts,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { schedule?: ScheduleRecord; error?: string };
      if (!response.ok || !data.schedule) throw new Error(data.error || "The post could not be scheduled.");
      setSchedules((current) => [...current, data.schedule as ScheduleRecord].sort((a, b) => a.scheduledFor - b.scheduledFor));
      setNotice({ tone: "success", text: `Scheduled "${data.schedule.title}" for ${formatDateUtc(data.schedule.scheduledFor)}.` });
      setFormDescription("");
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "The post could not be scheduled.");
    } finally {
      setBusy("");
    }
  };

  const cancelSchedule = async (id: string) => {
    setBusy(id);
    setError("");
    try {
      const response = await fetch(`/api/publish/schedules/${id}`, { method: "DELETE" });
      const data = (await response.json().catch(() => ({}))) as { schedule?: ScheduleRecord; error?: string };
      if (!response.ok || !data.schedule) throw new Error(data.error || "The post could not be cancelled.");
      setSchedules((current) => current.map((item) => (item.id === id ? (data.schedule as ScheduleRecord) : item)));
    } catch (cancelError) {
      setError(cancelError instanceof Error ? cancelError.message : "The post could not be cancelled.");
    } finally {
      setBusy("");
    }
  };

  const runDue = async () => {
    setBusy("run");
    setError("");
    try {
      const response = await fetch("/api/publish/run", { method: "POST" });
      const data = (await response.json().catch(() => ({}))) as {
        schedules?: ScheduleRecord[];
        processed?: number;
        error?: string;
      };
      if (!response.ok) throw new Error(data.error || "Due posts could not be processed.");
      if (data.schedules) setSchedules(data.schedules);
      setNotice({
        tone: "success",
        text: data.processed ? `Processed ${data.processed} due post${data.processed === 1 ? "" : "s"}.` : "No posts are due yet.",
      });
    } catch (runError) {
      setError(runError instanceof Error ? runError.message : "Due posts could not be processed.");
    } finally {
      setBusy("");
    }
  };

  const removeClip = async (clip: ClipLibraryItem) => {
    setBusy(clip.id);
    setError("");
    try {
      const response = await fetch(`/api/publish/library/${clip.id}`, { method: "DELETE" });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(data.error || "The clip could not be removed.");
      setClips((current) => current.filter((item) => item.id !== clip.id));
      if (formClipId === clip.id) {
        const next = clips.find((item) => item.id !== clip.id);
        setFormClipId(next?.id || "");
        setFormTitle(next?.title || "");
      }
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : "The clip could not be removed.");
    } finally {
      setBusy("");
    }
  };

  const addManualAccount = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setBusy("account");
    try {
      const response = await fetch("/api/publish/accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: manualProvider, handle: manualHandle, displayName: manualName }),
      });
      const data = (await response.json().catch(() => ({}))) as { account?: ConnectedAccount; error?: string };
      if (!response.ok || !data.account) throw new Error(data.error || "The channel could not be added.");
      setAccounts((current) => [...current, data.account as ConnectedAccount]);
      setManualHandle("");
      setManualName("");
      setNotice({ tone: "success", text: `${providerLabel(data.account.provider)} ${data.account.handle} added.` });
    } catch (accountError) {
      setError(accountError instanceof Error ? accountError.message : "The channel could not be added.");
    } finally {
      setBusy("");
    }
  };

  const removeAccount = async (account: ConnectedAccount) => {
    setBusy(account.id);
    setError("");
    try {
      const response = await fetch(`/api/publish/accounts/${account.id}`, { method: "DELETE" });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(data.error || "The account could not be removed.");
      setAccounts((current) => current.filter((item) => item.id !== account.id));
      setFormAccounts((current) => current.filter((id) => id !== account.id));
    } catch (accountError) {
      setError(accountError instanceof Error ? accountError.message : "The account could not be removed.");
    } finally {
      setBusy("");
    }
  };

  const startCheckout = async () => {
    setError("");
    setBusy("checkout");
    try {
      const response = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ interval }),
      });
      const data = (await response.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!response.ok || !data.url) throw new Error(data.error || "Checkout could not start.");
      window.location.href = data.url;
    } catch (checkoutError) {
      setError(checkoutError instanceof Error ? checkoutError.message : "Checkout could not start.");
      setBusy("");
    }
  };

  const openPortal = async () => {
    setError("");
    setBusy("portal");
    try {
      const response = await fetch("/api/billing/portal", { method: "POST" });
      const data = (await response.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!response.ok || !data.url) throw new Error(data.error || "The billing portal could not open.");
      window.location.href = data.url;
    } catch (portalError) {
      setError(portalError instanceof Error ? portalError.message : "The billing portal could not open.");
      setBusy("");
    }
  };

  const selectedDayItems = selectedDay ? dayMap.get(selectedDay) || [] : [];

  return (
    <div className="publish-page">
      <header className="studio-top">
        <div className="wrap studio-top__inner">
          <div className="studio-top__left">
            <Logo />
            <span className="studio-top__badge">Publish</span>
          </div>
          <div className="studio-top__right">
            <Link href="/dashboard" className="studio-top__link">
              Studio
            </Link>
            <Link href="/pricing" className="studio-top__link">
              Pricing
            </Link>
            <span className={`publish-plan-chip publish-plan-chip--${plan}`}>{PLANS[plan].name}</span>
          </div>
        </div>
      </header>

      <main className="publish-main">
        <div className="wrap">
          <div className="publish-head">
            <div>
              <p className="eyebrow">Publishing &amp; growth</p>
              <h1>Approve clips, fill the calendar, ship on time.</h1>
            </div>
            <p className="publish-head__lead">
              Signed in as <strong>{props.userName}</strong> ({props.userEmail}). Every post is scheduled in UTC so it
              lands at the same moment wherever you publish from.
            </p>
          </div>

          <nav className="publish-tabs" aria-label="Publish sections">
            {(
              [
                ["calendar", "Calendar", CalendarDays, schedules.filter((item) => item.status === "scheduled").length],
                ["library", "Clip library", Film, clips.length],
                ["accounts", "Accounts", Users, accounts.length],
                ["billing", "Plan & billing", CreditCard, 0],
              ] as const
            ).map(([id, label, Icon, count]) => (
              <button
                key={id}
                type="button"
                className={`publish-tab${tab === id ? " publish-tab--active" : ""}`}
                aria-current={tab === id ? "page" : undefined}
                onClick={() => setTab(id)}
              >
                <Icon size={17} aria-hidden="true" />
                <span>{label}</span>
                {count > 0 && <span className="publish-tab__count tabular">{count}</span>}
              </button>
            ))}
          </nav>

          {notice && (
            <div className={`inline-banner inline-banner--${notice.tone === "success" ? "success" : "error"}`} role="status">
              {notice.tone === "success" ? <CircleCheck size={18} aria-hidden="true" /> : <AlertCircle size={18} aria-hidden="true" />}
              <div>
                <p>{notice.text}</p>
              </div>
            </div>
          )}
          {error && (
            <div className="inline-banner inline-banner--error" role="alert">
              <AlertCircle size={18} aria-hidden="true" />
              <div>
                <p>{error}</p>
              </div>
            </div>
          )}

          {tab === "calendar" && (
            <div className="publish-grid">
              <section className="panel publish-panel" aria-labelledby="new-post-title">
                <div className="panel__head">
                  <div className="panel__title">
                    <span className="panel__step" aria-hidden="true">
                      <Send size={16} />
                    </span>
                    <h2 id="new-post-title">Schedule a post</h2>
                  </div>
                </div>
                {clips.length === 0 ? (
                  <div className="publish-empty">
                    <p className="publish-empty__title">No approved clips yet</p>
                    <p>In the Studio, render clips and press <strong>Approve</strong> on the one you want to publish.</p>
                    <Link href="/dashboard" className="btn btn-primary btn-sm">
                      Open the Studio
                    </Link>
                  </div>
                ) : accounts.length === 0 ? (
                  <div className="publish-empty">
                    <p className="publish-empty__title">Connect a channel first</p>
                    <p>Add the YouTube, TikTok or Instagram account you post to, then come back to schedule.</p>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => setTab("accounts")}>
                      Connect an account
                    </button>
                  </div>
                ) : (
                  <form className="publish-form" onSubmit={(event) => void submitSchedule(event)}>
                    <label className="publish-field">
                      <span>Clip</span>
                      <select
                        value={formClipId}
                        onChange={(event) => {
                          setFormClipId(event.target.value);
                          const clip = clips.find((item) => item.id === event.target.value);
                          if (clip) setFormTitle(clip.title);
                        }}
                        required
                      >
                        {clips.map((clip) => (
                          <option key={clip.id} value={clip.id}>
                            {clip.title} · {Math.round(clip.duration)}s
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="publish-field">
                      <span>Title</span>
                      <input
                        type="text"
                        value={formTitle}
                        maxLength={100}
                        onChange={(event) => setFormTitle(event.target.value)}
                        placeholder="The hook that stops the scroll"
                        required
                      />
                      <small className="tabular">{formTitle.length}/100</small>
                    </label>
                    <label className="publish-field">
                      <span>Description &amp; hashtags</span>
                      <textarea
                        rows={3}
                        value={formDescription}
                        maxLength={5000}
                        onChange={(event) => setFormDescription(event.target.value)}
                        placeholder="#shorts #cutsroom Full video in bio"
                      />
                    </label>
                    <div className="publish-form__row">
                      <label className="publish-field">
                        <span>Date &amp; time (UTC)</span>
                        <input
                          type="datetime-local"
                          value={formWhen}
                          onChange={(event) => setFormWhen(event.target.value)}
                          required
                        />
                      </label>
                      <label className="publish-field">
                        <span>Visibility</span>
                        <select
                          value={formPrivacy}
                          onChange={(event) => setFormPrivacy(event.target.value as "public" | "unlisted" | "private")}
                        >
                          <option value="public">Public</option>
                          <option value="unlisted">Unlisted</option>
                          <option value="private">Private</option>
                        </select>
                      </label>
                    </div>
                    <fieldset className="publish-fieldset">
                      <legend>Post to</legend>
                      <div className="publish-accounts-pick">
                        {accounts.map((account) => (
                          <label key={account.id} className="publish-check">
                            <input
                              type="checkbox"
                              checked={formAccounts.includes(account.id)}
                              onChange={(event) =>
                                setFormAccounts((current) =>
                                  event.target.checked
                                    ? [...current, account.id]
                                    : current.filter((id) => id !== account.id),
                                )
                              }
                            />
                            <span className="provider-dot" data-provider={account.provider}>
                              {providerBadge(account.provider)}
                            </span>
                            <span>
                              {account.displayName} <small>{account.handle}</small>
                            </span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                    <button type="submit" className="btn btn-primary btn-block" disabled={busy === "schedule"}>
                      {busy === "schedule" ? (
                        <>
                          <span className="spinner" aria-hidden="true" />
                          Scheduling…
                        </>
                      ) : (
                        <>
                          <Clock3 size={17} aria-hidden="true" />
                          Schedule {activeAccounts.length ? `to ${activeAccounts.length} account${activeAccounts.length === 1 ? "" : "s"}` : "post"}
                        </>
                      )}
                    </button>
                  </form>
                )}
              </section>

              <section className="panel publish-panel publish-calendar" aria-labelledby="calendar-title">
                <div className="panel__head">
                  <div className="panel__title">
                    <span className="panel__step" aria-hidden="true">
                      <CalendarDays size={16} />
                    </span>
                    <h2 id="calendar-title">Content calendar</h2>
                  </div>
                  <div className="calendar-nav">
                    <button type="button" className="calendar-nav__btn" onClick={() => moveMonth(-1)} aria-label="Previous month">
                      ‹
                    </button>
                    <span className="calendar-nav__label tabular" aria-live="polite">
                      {MONTHS[viewMonth]} {viewYear}
                    </span>
                    <button type="button" className="calendar-nav__btn" onClick={() => moveMonth(1)} aria-label="Next month">
                      ›
                    </button>
                  </div>
                </div>

                <div className="calendar" role="grid" aria-label={`${MONTHS[viewMonth]} ${viewYear}`}>
                  {WEEKDAYS.map((label) => (
                    <div key={label} className="calendar__weekday" role="columnheader">
                      {label.slice(0, 2)}
                    </div>
                  ))}
                  {cells.map((cell) => {
                    const items = dayMap.get(cell.date) || [];
                    const isToday = cell.date === dayKey(Date.now());
                    return (
                      <button
                        key={cell.date}
                        type="button"
                        role="gridcell"
                        className={`calendar__cell${cell.inMonth ? "" : " calendar__cell--outside"}${isToday ? " calendar__cell--today" : ""}${selectedDay === cell.date ? " calendar__cell--selected" : ""}`}
                        onClick={() => setSelectedDay(selectedDay === cell.date ? "" : cell.date)}
                        aria-label={`${formatDateUtc(Date.parse(`${cell.date}T00:00:00Z`), false)}: ${items.length} scheduled`}
                      >
                        <span className="calendar__day tabular">{cell.day}</span>
                        {items.slice(0, 2).map((item) => (
                          <span key={item.id} className={`calendar__chip calendar__chip--${statusTone(item.status)}`}>
                            {formatTimeUtc(item.scheduledFor).slice(0, 5)} {item.title}
                          </span>
                        ))}
                        {items.length > 2 && <span className="calendar__more tabular">+{items.length - 2} more</span>}
                      </button>
                    );
                  })}
                </div>

                {selectedDay && (
                  <div className="calendar__day-panel">
                    <h3>{formatDateUtc(Date.parse(`${selectedDay}T00:00:00Z`), false)}</h3>
                    {selectedDayItems.length === 0 ? (
                      <p className="publish-muted">Nothing scheduled on this day.</p>
                    ) : (
                      <ul className="schedule-list">
                        {selectedDayItems.map((item) => (
                          <ScheduleRow key={item.id} schedule={item} accounts={accounts} onCancel={cancelSchedule} busy={busy === item.id} />
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                <div className="publish-queue">
                  <div className="publish-queue__head">
                    <h3>Scheduled &amp; recent posts</h3>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => void runDue()} disabled={busy === "run"}>
                      {busy === "run" ? <span className="spinner" aria-hidden="true" /> : <RefreshCw size={14} aria-hidden="true" />}
                      Run due posts now
                    </button>
                  </div>
                  {schedules.filter((item) => item.status !== "cancelled").length === 0 ? (
                    <p className="publish-muted">No posts yet. Schedule your first clip to see it here.</p>
                  ) : (
                    <ul className="schedule-list">
                      {schedules
                        .filter((item) => item.status !== "cancelled")
                        .slice()
                        .sort((a, b) => a.scheduledFor - b.scheduledFor)
                        .map((item) => (
                          <ScheduleRow key={item.id} schedule={item} accounts={accounts} onCancel={cancelSchedule} busy={busy === item.id} />
                        ))}
                    </ul>
                  )}
                </div>
              </section>
            </div>
          )}

          {tab === "library" && (
            <section className="panel publish-panel" aria-labelledby="library-title">
              <div className="panel__head">
                <div className="panel__title">
                  <span className="panel__step" aria-hidden="true">
                    <Film size={16} />
                  </span>
                  <h2 id="library-title">Clip library</h2>
                </div>
                <span className="panel__count tabular">
                  {clips.length} / {props.limits.libraryClips} clips
                </span>
              </div>
              {clips.length === 0 ? (
                <div className="publish-empty">
                  <p className="publish-empty__title">Your library is empty</p>
                  <p>Render a cut in the Studio, then press <strong>Approve</strong> on a clip to keep it here for scheduling.</p>
                  <Link href="/dashboard" className="btn btn-primary btn-sm">
                    Open the Studio
                  </Link>
                </div>
              ) : (
                <ul className="library-list">
                  {clips.map((clip) => {
                    const summary = summarizeClipSchedules(schedules, clip.id);
                    return (
                      <li key={clip.id} className="library-card">
                        <div className="library-card__info">
                          <p className="library-card__title">{clip.title}</p>
                          <p className="library-card__meta tabular">
                            {Math.round(clip.duration)}s · saved {formatDateUtc(clip.createdAt, false)}
                            {summary.label ? ` · ${summary.label}` : ""}
                          </p>
                          {clip.hook && <p className="library-card__hook">{clip.hook}</p>}
                        </div>
                        <div className="library-card__actions">
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => chooseClip(clip)}>
                            <CalendarDays size={15} aria-hidden="true" />
                            Schedule
                          </button>
                          <a href={clip.url} className="btn btn-ghost btn-sm" download>
                            <Download size={15} aria-hidden="true" />
                            Download
                          </a>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm publish-danger"
                            onClick={() => void removeClip(clip)}
                            disabled={busy === clip.id}
                            aria-label={`Remove ${clip.title} from the library`}
                          >
                            <Trash2 size={15} aria-hidden="true" />
                            Remove
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}

          {tab === "accounts" && (
            <div className="publish-grid">
              <section className="panel publish-panel" aria-labelledby="connected-title">
                <div className="panel__head">
                  <div className="panel__title">
                    <span className="panel__step" aria-hidden="true">
                      <Users size={16} />
                    </span>
                    <h2 id="connected-title">Connected accounts</h2>
                  </div>
                  <span className="panel__count tabular">
                    {accounts.length} / {props.limits.connectedAccounts}
                  </span>
                </div>
                {accounts.length === 0 ? (
                  <p className="publish-muted">No channels yet. Connect YouTube below, or add a channel you post to by hand.</p>
                ) : (
                  <ul className="account-list">
                    {accounts.map((account) => (
                      <li key={account.id} className="account-card">
                        <span className="provider-dot" data-provider={account.provider}>
                          {providerBadge(account.provider)}
                        </span>
                        <div className="account-card__info">
                          <p className="account-card__name">{account.displayName}</p>
                          <p className="account-card__meta">
                            {providerLabel(account.provider)} · {account.handle} ·{" "}
                            {account.status === "connected" ? (
                              <span className="account-status account-status--direct">Direct publishing</span>
                            ) : (
                              <span className="account-status">Ready-to-post (manual)</span>
                            )}
                          </p>
                        </div>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm publish-danger"
                          onClick={() => void removeAccount(account)}
                          disabled={busy === account.id}
                          aria-label={`Remove ${account.displayName}`}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="account-connect">
                  <h3>Publish directly to YouTube</h3>
                  <p className="publish-muted">
                    Sign in with Google and Cutsroom uploads scheduled clips straight to your channel as Shorts. No
                    download-and-upload step.
                  </p>
                  {props.oauthConfigured ? (
                    <a href="/api/publish/accounts/connect/youtube" className="btn btn-primary">
                      <ShieldCheck size={17} aria-hidden="true" />
                      Connect YouTube
                    </a>
                  ) : (
                    <div className="inline-banner publish-hint">
                      <AlertCircle size={18} aria-hidden="true" />
                      <div>
                        <p>
                          Direct YouTube publishing needs OAuth credentials on this server. Set{" "}
                          <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code>, then reload this page.
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </section>

              <section className="panel publish-panel" aria-labelledby="manual-title">
                <div className="panel__head">
                  <div className="panel__title">
                    <span className="panel__step" aria-hidden="true">
                      <Plus size={16} />
                    </span>
                    <h2 id="manual-title">Add a channel</h2>
                  </div>
                </div>
                <p className="publish-muted">
                  Manual channels get a ready-to-post reminder on the calendar with the clip link; you upload it yourself.
                </p>
                <form className="publish-form" onSubmit={(event) => void addManualAccount(event)}>
                  <label className="publish-field">
                    <span>Platform</span>
                    <select value={manualProvider} onChange={(event) => setManualProvider(event.target.value as Provider)}>
                      <option value="youtube">YouTube</option>
                      <option value="tiktok">TikTok</option>
                      <option value="instagram">Instagram</option>
                    </select>
                  </label>
                  <label className="publish-field">
                    <span>Handle</span>
                    <input
                      type="text"
                      value={manualHandle}
                      onChange={(event) => setManualHandle(event.target.value)}
                      placeholder="@yourchannel"
                      required
                    />
                  </label>
                  <label className="publish-field">
                    <span>Display name (optional)</span>
                    <input
                      type="text"
                      value={manualName}
                      onChange={(event) => setManualName(event.target.value)}
                      placeholder="Behind the scenes"
                    />
                  </label>
                  <button type="submit" className="btn btn-primary btn-block" disabled={busy === "account"}>
                    {busy === "account" ? <span className="spinner" aria-hidden="true" /> : <Plus size={17} aria-hidden="true" />}
                    Add channel
                  </button>
                </form>
              </section>
            </div>
          )}

          {tab === "billing" && (
            <div className="publish-grid">
              <section className="panel publish-panel" aria-labelledby="plan-title">
                <div className="panel__head">
                  <div className="panel__title">
                    <span className="panel__step" aria-hidden="true">
                      <CreditCard size={16} />
                    </span>
                    <h2 id="plan-title">Your plan</h2>
                  </div>
                  <span className={`publish-plan-chip publish-plan-chip--${plan}`}>{PLANS[plan].name}</span>
                </div>
                <p className="publish-muted">{PLANS[plan].tagline}</p>
                <ul className="usage-list">
                  <UsageBar label="Exports today" used={usage.usedExports} limit={usage.limitExports} />
                  <UsageBar label="Seconds rendered today" used={usage.usedSeconds} limit={usage.limitSeconds} />
                  <UsageBar label="Clips in library" used={clips.length} limit={props.limits.libraryClips} />
                  <UsageBar label="Connected accounts" used={accounts.length} limit={props.limits.connectedAccounts} />
                </ul>
                {plan === "pro" && hasCustomer && (
                  <button type="button" className="btn btn-ghost" onClick={() => void openPortal()} disabled={busy === "portal"}>
                    {busy === "portal" ? <span className="spinner" aria-hidden="true" /> : <ExternalLink size={16} aria-hidden="true" />}
                    Manage subscription
                  </button>
                )}
              </section>

              <section className="panel publish-panel" aria-labelledby="upgrade-title">
                <div className="panel__head">
                  <div className="panel__title">
                    <span className="panel__step" aria-hidden="true">
                      <ShieldCheck size={16} />
                    </span>
                    <h2 id="upgrade-title">{plan === "pro" ? "Pro is active" : "Upgrade to Pro"}</h2>
                  </div>
                </div>
                <p className="publish-muted">{PLANS.pro.tagline}</p>
                <ul className="plan-feature-list">
                  {PLANS.pro.features.map((feature) => (
                    <li key={feature}>
                      <CircleCheck size={16} aria-hidden="true" />
                      {feature}
                    </li>
                  ))}
                </ul>
                {plan !== "pro" && (
                  <>
                    <div className="interval-toggle" role="group" aria-label="Billing interval">
                      <button
                        type="button"
                        className={`interval-toggle__btn${interval === "monthly" ? " interval-toggle__btn--active" : ""}`}
                        onClick={() => setInterval("monthly")}
                      >
                        Monthly · ${PLANS.pro.priceMonthly}
                      </button>
                      <button
                        type="button"
                        className={`interval-toggle__btn${interval === "yearly" ? " interval-toggle__btn--active" : ""}`}
                        onClick={() => setInterval("yearly")}
                      >
                        Yearly · ${PLANS.pro.priceYearly}
                      </button>
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-block"
                      onClick={() => void startCheckout()}
                      disabled={busy === "checkout" || !props.stripeConfigured}
                    >
                      {busy === "checkout" ? (
                        <>
                          <span className="spinner" aria-hidden="true" />
                          Opening Stripe…
                        </>
                      ) : (
                        <>
                          <CreditCard size={17} aria-hidden="true" />
                          Upgrade to Pro — ${interval === "yearly" ? PLANS.pro.priceYearly : PLANS.pro.priceMonthly}
                          {interval === "yearly" ? "/yr" : "/mo"}
                        </>
                      )}
                    </button>
                    {!props.stripeConfigured && (
                      <div className="inline-banner publish-hint">
                        <AlertCircle size={18} aria-hidden="true" />
                        <div>
                          <p>
                            Billing is not connected on this server yet. Set <code>STRIPE_SECRET_KEY</code>,{" "}
                            <code>STRIPE_PRICE_PRO_MONTHLY</code> and <code>STRIPE_PRICE_PRO_YEARLY</code> to enable
                            checkout.
                          </p>
                        </div>
                      </div>
                    )}
                    {props.stripeConfigured && !props.webhookConfigured && (
                      <div className="inline-banner publish-hint">
                        <AlertCircle size={18} aria-hidden="true" />
                        <div>
                          <p>
                            Set <code>STRIPE_WEBHOOK_SECRET</code> and point Stripe at{" "}
                            <code>/api/billing/webhook</code> so payments switch the plan automatically.
                          </p>
                        </div>
                      </div>
                    )}
                  </>
                )}
                {plan === "pro" && (
                  <p className="publish-muted">You have the full Pro limits. Manage or cancel any time through the Stripe portal.</p>
                )}
              </section>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

function UsageBar({ label, used, limit }: { label: string; used: number; limit: number }) {
  const percent = usagePercent(used, limit);
  return (
    <li className="usage-item">
      <div className="usage-item__head">
        <span>{label}</span>
        <span className="tabular">
          {used} / {limit}
        </span>
      </div>
      <div className="usage-item__track" aria-hidden="true">
        <span style={{ width: `${percent}%` }} />
      </div>
    </li>
  );
}

function ScheduleRow({
  schedule,
  accounts,
  onCancel,
  busy,
}: {
  schedule: ScheduleRecord;
  accounts: ConnectedAccount[];
  onCancel: (id: string) => Promise<void>;
  busy: boolean;
}) {
  return (
    <li className="schedule-row">
      <div className="schedule-row__main">
        <div className="schedule-row__top">
          <span className={`status-pill status-pill--${statusTone(schedule.status)}`}>{scheduleStatusLabel(schedule.status)}</span>
          <span className="schedule-row__time tabular">{formatDateUtc(schedule.scheduledFor)}</span>
        </div>
        <p className="schedule-row__title">{schedule.title}</p>
        <p className="schedule-row__meta">
          {schedule.clipTitle} ·{" "}
          {schedule.accountIds
            .map((id) => {
              const account = accounts.find((item) => item.id === id);
              return account ? `${providerLabel(account.provider)} ${account.handle}` : "Removed account";
            })
            .join(", ")}
        </p>
        {schedule.results.length > 0 && (
          <ul className="schedule-row__results">
            {schedule.results.map((result) => (
              <li key={result.accountId || Math.random()}>
                {result.status === "published" && result.postUrl ? (
                  <a href={result.postUrl} target="_blank" rel="noreferrer">
                    {result.message || "Published"} <ExternalLink size={12} aria-hidden="true" />
                  </a>
                ) : (
                  <span className={result.status === "failed" ? "publish-danger" : ""}>
                    {result.message || result.status}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
      {schedule.status === "scheduled" && (
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => void onCancel(schedule.id)}
          disabled={busy}
        >
          {busy ? <LoaderCircle size={15} aria-hidden="true" /> : "Cancel"}
        </button>
      )}
    </li>
  );
}
