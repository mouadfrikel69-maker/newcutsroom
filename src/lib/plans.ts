export type PlanId = "free" | "pro";

export interface PlanLimits {
  dailyExports: number;
  dailySeconds: number;
  libraryClips: number;
  connectedAccounts: number;
}

export interface PlanDefinition {
  id: PlanId;
  name: string;
  tagline: string;
  priceMonthly: number;
  priceYearly: number;
  limits: PlanLimits;
  features: string[];
}

export const PLANS: Record<PlanId, PlanDefinition> = {
  free: {
    id: "free",
    name: "Free",
    tagline: "Try the full cut on a short session every day.",
    priceMonthly: 0,
    priceYearly: 0,
    limits: { dailyExports: 5, dailySeconds: 180, libraryClips: 12, connectedAccounts: 1 },
    features: [
      "5 exports a day, 180 seconds of rendered clips",
      "Vertical 1080 × 1920 MP4 with burned-in captions",
      "Whisper captions and the editor",
      "12 clips in the clip library, 1 connected channel",
      "YouTube link import with ownership check",
    ],
  },
  pro: {
    id: "pro",
    name: "Pro",
    tagline: "For creators shipping shorts every day across channels.",
    priceMonthly: 19,
    priceYearly: 190,
    limits: { dailyExports: 100, dailySeconds: 3600, libraryClips: 500, connectedAccounts: 10 },
    features: [
      "100 exports a day, 60 minutes of rendered clips",
      "500 clips in the clip library, 10 connected channels",
      "Content calendar with direct YouTube scheduling",
      "Priority export queue",
      "Email support from the Cutsroom team",
    ],
  },
};

export const PLAN_LIST: PlanDefinition[] = [PLANS.free, PLANS.pro];

export const FREE_LIMITS: PlanLimits = PLANS.free.limits;
export const PRO_LIMITS: PlanLimits = PLANS.pro.limits;

export function isPlanId(value: unknown): value is PlanId {
  return value === "free" || value === "pro";
}

export function limitsForPlan(plan: PlanId): PlanLimits {
  return plan === "pro" ? PRO_LIMITS : FREE_LIMITS;
}

export function planName(plan: PlanId): string {
  return PLANS[plan].name;
}

export function usagePercent(used: number, limit: number): number {
  if (!Number.isFinite(limit) || limit <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((used / limit) * 100)));
}
