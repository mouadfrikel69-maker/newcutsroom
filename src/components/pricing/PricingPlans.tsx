"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, Check, CircleAlert } from "lucide-react";
import { PLANS, type PlanId } from "@/lib/plans";

export function PricingPlans({
  signedIn,
  currentPlan,
  stripeConfigured,
}: {
  signedIn: boolean;
  currentPlan: PlanId;
  stripeConfigured: boolean;
}) {
  const [interval, setInterval] = useState<"monthly" | "yearly">("monthly");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const startCheckout = async () => {
    setError("");
    setBusy(true);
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
      setBusy(false);
    }
  };

  return (
    <div className="pricing-plans">
      <div className="interval-toggle pricing-interval" role="group" aria-label="Billing interval">
        <button
          type="button"
          className={`interval-toggle__btn${interval === "monthly" ? " interval-toggle__btn--active" : ""}`}
          onClick={() => setInterval("monthly")}
        >
          Monthly
        </button>
        <button
          type="button"
          className={`interval-toggle__btn${interval === "yearly" ? " interval-toggle__btn--active" : ""}`}
          onClick={() => setInterval("yearly")}
        >
          Yearly · save ${PLANS.pro.priceMonthly * 12 - PLANS.pro.priceYearly}
        </button>
      </div>

      {error && (
        <div className="inline-banner inline-banner--error" role="alert">
          <CircleAlert size={18} aria-hidden="true" />
          <div>
            <p>{error}</p>
          </div>
        </div>
      )}

      <div className="pricing-grid">
        {(["free", "pro"] as const).map((id) => {
          const plan = PLANS[id];
          const isCurrent = signedIn && currentPlan === id;
          const price = id === "free" ? 0 : interval === "yearly" ? plan.priceYearly : plan.priceMonthly;
          return (
            <article key={id} className={`price-card${id === "pro" ? " price-card--featured" : ""}`}>
              <p className="price-card__eyebrow">{id === "pro" ? "Most creators" : "Start here"}</p>
              <h2>{plan.name}</h2>
              <p className="price-card__tagline">{plan.tagline}</p>
              <p className="price-card__price">
                <span className="tabular">${price}</span>
                <small>{id === "free" ? "forever" : interval === "yearly" ? "per year" : "per month"}</small>
              </p>
              <ul className="price-card__features">
                {plan.features.map((feature) => (
                  <li key={feature}>
                    <Check size={16} aria-hidden="true" />
                    {feature}
                  </li>
                ))}
              </ul>
              {id === "free" ? (
                isCurrent ? (
                  <span className="btn btn-ghost btn-block" aria-disabled="true">
                    Your current plan
                  </span>
                ) : (
                  <Link href={signedIn ? "/dashboard" : "/sign-up"} className="btn btn-ghost btn-block">
                    {signedIn ? "Open the Studio" : "Start free"}
                    <ArrowRight size={17} aria-hidden="true" />
                  </Link>
                )
              ) : isCurrent ? (
                <span className="btn btn-primary btn-block" aria-disabled="true">
                  Your current plan
                </span>
              ) : signedIn ? (
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  onClick={() => void startCheckout()}
                  disabled={busy || !stripeConfigured}
                >
                  {busy ? (
                    <>
                      <span className="spinner" aria-hidden="true" />
                      Opening Stripe…
                    </>
                  ) : (
                    <>
                      Upgrade to Pro
                      <ArrowRight size={17} aria-hidden="true" />
                    </>
                  )}
                </button>
              ) : (
                <Link href="/sign-up" className="btn btn-primary btn-block">
                  Create an account to upgrade
                  <ArrowRight size={17} aria-hidden="true" />
                </Link>
              )}
              {id === "pro" && signedIn && !stripeConfigured && (
                <p className="price-card__note">
                  Billing is not connected on this server yet. Set <code>STRIPE_SECRET_KEY</code> and the two Pro price
                  IDs to enable checkout.
                </p>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
