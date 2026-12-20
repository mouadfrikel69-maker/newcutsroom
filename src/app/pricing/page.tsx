import type { Metadata } from "next";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SiteFooter } from "@/components/site/SiteFooter";
import { PricingPlans } from "@/components/pricing/PricingPlans";
import { getServerUser } from "@/lib/server/auth";
import { getEffectiveLimits, stripeConfigured } from "@/lib/server/billing";

const title = "Pricing — Cutsroom";
const description =
  "Cutsroom is free for 5 short exports a day. Pro at $19/month adds 100 exports a day, 60 minutes of rendering, a content calendar and direct YouTube scheduling.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/pricing" },
  openGraph: {
    title,
    description,
    url: "/pricing",
    siteName: "Cutsroom",
    type: "website",
  },
  twitter: { card: "summary_large_image", title, description },
};

export const dynamic = "force-dynamic";

const FAQ = [
  {
    q: "What counts as an export?",
    a: "One rendered vertical MP4 clip. Re-downloading a finished clip does not count again, and the daily count resets at midnight UTC.",
  },
  {
    q: "How does direct YouTube publishing work?",
    a: "Connect your channel with Google sign-in. When a scheduled post is due, Cutsroom uploads the MP4 straight to your channel with its title, description and visibility.",
  },
  {
    q: "Can I cancel Pro?",
    a: "Yes. Open Plan & billing in the app and use the Stripe portal. Pro stays active until the end of the period you paid for.",
  },
  {
    q: "What happens when I downgrade to Free?",
    a: "Your existing clips stay in the library. You keep the Free limits for new exports and can remove clips to get back under the 12-clip cap.",
  },
];

export default async function PricingPage() {
  const user = await getServerUser();
  const effective = user ? await getEffectiveLimits(user.id) : null;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: "Cutsroom",
    description,
    brand: { "@type": "Brand", name: "Cutsroom" },
    offers: [
      { "@type": "Offer", name: "Free", price: "0", priceCurrency: "USD", url: "/sign-up" },
      { "@type": "Offer", name: "Pro", price: "19", priceCurrency: "USD", url: "/pricing" },
    ],
  };

  return (
    <div className="pricing-page">
      <SiteHeader />
      <main>
        <section className="pricing-hero">
          <div className="wrap pricing-hero__inner">
            <p className="eyebrow">Pricing</p>
            <h1>Cut for free. Upgrade when the calendar fills up.</h1>
            <p className="pricing-hero__lead">
              Every plan includes the full editor, Whisper captions, vertical exports and the ownership-checked YouTube
              import. Pro adds volume, more channels and direct scheduling.
            </p>
          </div>
        </section>

        <section className="wrap pricing-body">
          <PricingPlans
            signedIn={Boolean(user)}
            currentPlan={effective?.plan || "free"}
            stripeConfigured={stripeConfigured()}
          />

          <section className="pricing-faq" aria-labelledby="faq-title">
            <h2 id="faq-title">Questions creators ask before upgrading</h2>
            <div className="pricing-faq__grid">
              {FAQ.map((item) => (
                <article key={item.q}>
                  <h3>{item.q}</h3>
                  <p>{item.a}</p>
                </article>
              ))}
            </div>
          </section>
        </section>
      </main>
      <SiteFooter />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
    </div>
  );
}
