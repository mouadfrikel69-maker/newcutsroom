import type { CSSProperties } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  Check,
  Download,
  FileVideo,
  Film,
  Gauge,
  Lock,
  Play,
  ScanLine,
  Scissors,
  Smartphone,
  Upload,
} from "lucide-react";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SiteFooter } from "@/components/site/SiteFooter";
import { HeroCutStage } from "@/components/site/HeroCutStage";
import { DemoWorkspaceButton } from "@/components/site/DemoWorkspaceButton";
import { LandingAnalytics } from "@/components/site/LandingAnalytics";

const softwareJsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Cutsroom",
  applicationCategory: "VideoApplication",
  operatingSystem: "Web",
  description:
    "Cutsroom turns one long video into vertical, ready-to-post clips with captions, a clip library, a content calendar and direct YouTube scheduling.",
  offers: [
    { "@type": "Offer", name: "Free", price: "0", priceCurrency: "USD" },
    { "@type": "Offer", name: "Pro", price: "19", priceCurrency: "USD" },
  ],
};

const heroPoints = [
  "Paste a link or upload a file",
  "Cutsroom finds the strongest moments",
  "Export vertical clips in one click",
];

const steps = [
  {
    number: "01",
    kind: "upload",
    icon: Upload,
    title: "Paste a link or upload a file",
    body: "Drop in an MP4, MOV, WebM or MKV up to 250 MB, paste a YouTube link to import, or run the 24-second sample reel. No editor or timeline required.",
    visualLabel: "beach_day.mp4 uploading, 82 percent",
  },
  {
    number: "02",
    kind: "scan",
    icon: ScanLine,
    title: "Cutsroom finds the strongest moments",
    body: "It listens for energy peaks and looks for scene changes, then ranks the best windows at the clip length you choose. You get the shortlist, not a wall of raw tape.",
    visualLabel: "Audio and scene signals forming three ranked moments",
  },
  {
    number: "03",
    kind: "export",
    icon: Download,
    title: "Export vertical clips in one click",
    body: "Each pick renders as a 1080 × 1920 MP4 at 30 fps, framed for vertical with blur fill or centre crop. Preview it, then download straight to your device.",
    visualLabel: "Three vertical clips rendering and downloading",
  },
] as const;

const waveBars = [24, 46, 32, 68, 42, 84, 56, 30, 74, 48, 92, 38, 64, 34, 78, 52, 88, 44, 66, 38, 82, 58, 46, 72, 40, 60, 32, 54, 76, 44, 58, 36, 70, 48, 86, 34];

const radarMarkers = [
  { left: "18%", label: "Scene change" },
  { left: "46%", label: "Audio peak" },
  { left: "72%", label: "Ranked #1" },
];

const useCases = [
  {
    slug: "food",
    tag: "Food & lifestyle",
    image: "/stock/kitchen-chef.jpg",
    width: 853,
    height: 1280,
    alt: "A chef shaping fresh pasta by hand on a steel kitchen counter",
    title: "Recipes, prep and plating — without the 20-minute wait.",
    body: "A full cook-along holds three posts: the sizzle, the tip and the first bite. Pull each one without scrubbing the whole recording.",
  },
  {
    slug: "podcast",
    tag: "Podcasts & interviews",
    image: "/stock/podcast-room.jpg",
    width: 1280,
    height: 720,
    alt: "Two people in conversation on a podcast set, seen behind a camera monitor",
    title: "Two cameras. One long talk. The sharpest exchanges, found.",
    body: "Cutsroom marks the loudest, most animated stretches of the conversation and frames them for the vertical feed.",
  },
  {
    slug: "creator",
    tag: "Talking-head creators",
    image: "/stock/talking-head.jpg",
    width: 853,
    height: 1280,
    alt: "Hands holding a phone horizontally to film a sunset over the water",
    title: "One take on your phone becomes three posts.",
    body: "Get the hook, the point and the close as separate ready-to-post cuts — each one framed tall from the first second.",
  },
];

function StepVisual({ kind, label }: { kind: (typeof steps)[number]["kind"]; label: string }) {
  if (kind === "upload") {
    return (
      <div className="step-visual step-visual--upload" role="img" aria-label={label}>
        <div className="step-upload__tray">
          <span className="step-upload__icon">
            <Upload size={22} aria-hidden="true" />
          </span>
          <span className="step-upload__file">
            <FileVideo size={15} aria-hidden="true" />
            beach_day.mp4
          </span>
        </div>
        <div className="step-upload__bar">
          <span />
        </div>
        <div className="step-upload__meta">
          <span>Reading footage</span>
          <span className="tabular">82%</span>
        </div>
      </div>
    );
  }

  if (kind === "scan") {
    return (
      <div className="step-visual step-visual--scan" role="img" aria-label={label}>
        <div className="step-scan__wave" aria-hidden="true">
          {Array.from({ length: 28 }, (_, index) => (
            <span key={index} style={{ "--i": index, "--h": `${28 + ((index * 37) % 68)}%` } as CSSProperties} />
          ))}
        </div>
        <span className="step-scan__line" aria-hidden="true" />
        <span className="step-scan__pill step-scan__pill--a">01 · strongest</span>
        <span className="step-scan__pill step-scan__pill--b">02</span>
        <span className="step-scan__pill step-scan__pill--c">03</span>
      </div>
    );
  }

  return (
    <div className="step-visual step-visual--export" role="img" aria-label={label}>
      {[0, 1, 2].map((index) => (
        <div key={index} className="step-export__phone" style={{ "--n": index } as CSSProperties}>
          <span className="step-export__frame">
            <span className="step-export__play">
              <Play size={12} fill="currentColor" aria-hidden="true" />
            </span>
          </span>
          <span className="step-export__bar" />
          <span className="step-export__bar step-export__bar--short" />
        </div>
      ))}
    </div>
  );
}

export function LandingPage() {
  return (
    <>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <SiteHeader />

      <main id="main">
        {/* HERO */}
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero__wash" aria-hidden="true" />
          <div className="hero__gridlines" aria-hidden="true" />
          <div className="wrap hero__grid">
            <div className="hero__copy">
              <p className="eyebrow hero__eyebrow">The cutting room</p>
              <h1 id="hero-title" className="hero__title">
                Long footage in.
                <br />
                <span className="hero__title-accent">Sharp clips</span> out.
              </h1>
              <p className="hero__lead">
                Drop a full video into Cutsroom and get clean, captioned cuts ready to post in minutes — no timeline
                gymnastics.
              </p>
              <div className="hero__actions">
                <a href="/sign-up" className="btn btn-primary btn-lg">
                  Start cutting free
                  <ArrowUpRight size={19} aria-hidden="true" />
                </a>
                <a href="/sign-in" className="btn btn-secondary btn-lg">
                  Sign in
                  <ArrowRight size={18} aria-hidden="true" />
                </a>
                <DemoWorkspaceButton />
              </div>
              <ul className="hero__points" aria-label="Cutsroom essentials">
                {heroPoints.map((point) => (
                  <li key={point}>
                    <span className="hero__tick" aria-hidden="true">
                      <Check size={13} strokeWidth={3} />
                    </span>
                    {point}
                  </li>
                ))}
              </ul>
            </div>

            <div className="hero__stage">
              <HeroCutStage />
            </div>
          </div>
        </section>

        {/* SPEC STRIP */}
        <div className="spec-strip" aria-label="Export specifications">
          <div className="wrap spec-strip__grid">
            <div className="spec-strip__item">
              <Smartphone size={18} aria-hidden="true" />
              <span>
                <strong className="tabular">1080 × 1920</strong> vertical MP4
              </span>
            </div>
            <div className="spec-strip__item">
              <Gauge size={18} aria-hidden="true" />
              <span>
                <strong className="tabular">30 fps</strong> H.264
              </span>
            </div>
            <div className="spec-strip__item">
              <Film size={18} aria-hidden="true" />
              <span>
                <strong>1–5 clips</strong> from one pass
              </span>
            </div>
            <div className="spec-strip__item">
              <Lock size={18} aria-hidden="true" />
              <span>
                <strong>Local-first</strong> rendering
              </span>
            </div>
          </div>
        </div>

        {/* HOW IT WORKS */}
        <section id="how" className="section how" aria-labelledby="how-title">
          <div className="wrap how__grid">
            <div className="how__intro" data-reveal>
              <p className="eyebrow">How it works</p>
              <h2 id="how-title" className="section-title">
                Three moves from raw footage to ready to post.
              </h2>
              <p className="section-lead">
                No timeline. No plug-ins. No render queue on someone else&rsquo;s server. Cutsroom does one job well:
                find the moments worth watching, then cut them for the feed.
              </p>
              <div className="how__callout">
                <Scissors size={18} aria-hidden="true" />
                <p>
                  <strong>One pass, three decisions.</strong> Choose length, count and framing before the scan. Everything
                  else is automatic.
                </p>
              </div>
              <a href="/sign-up" className="text-link">
                Open the studio
                <ArrowUpRight size={16} aria-hidden="true" />
              </a>
            </div>

            <ol className="steps">
              {steps.map((step) => {
                const Icon = step.icon;
                return (
                  <li key={step.number} className="step" data-reveal>
                    <div className="step__head">
                      <span className="step__number tabular" aria-hidden="true">
                        {step.number}
                      </span>
                      <span className="step__icon" aria-hidden="true">
                        <Icon size={22} />
                      </span>
                    </div>
                    <div className="step__copy">
                      <h3 className="step__title">{step.title}</h3>
                      <p className="step__body">{step.body}</p>
                    </div>
                    <StepVisual kind={step.kind} label={step.visualLabel} />
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        {/* INSIDE THE CUT */}
        <section id="inside" className="section inside" aria-labelledby="inside-title">
          <div className="inside__texture" aria-hidden="true" />
          <div className="wrap">
            <div className="inside__head" data-reveal>
              <div>
                <p className="eyebrow">Inside the cut</p>
                <h2 id="inside-title" className="section-title">
                  Built to find the frame that matters.
                </h2>
              </div>
              <p className="section-lead">
                Cutsroom is not a random slicer. It reads the two signals that make short video work — what the ear
                notices and where the picture changes — then builds every export for a vertical screen.
              </p>
            </div>

            <div className="bento">
              <article className="bento__card bento__card--radar" data-reveal>
                <div className="bento__top">
                  <span className="bento__icon" aria-hidden="true">
                    <AudioLines size={20} />
                  </span>
                  <span className="bento__kicker">Moment radar</span>
                </div>
                <h3>It hears the peak and sees the cut.</h3>
                <p>
                  Audio energy and scene changes become one ranked shortlist. You pick the clip length; Cutsroom finds
                  the windows that carry momentum, then orders them by signal strength.
                </p>
                <div className="radar" role="img" aria-label="A waveform with three detected markers: scene change, audio peak and top-ranked moment.">
                  <div className="radar__grid" aria-hidden="true" />
                  <div className="radar__wave" aria-hidden="true">
                    {waveBars.map((height, index) => (
                      <span key={index} style={{ "--h": `${height}%`, "--i": index } as CSSProperties} />
                    ))}
                  </div>
                  {radarMarkers.map((marker) => (
                    <span key={marker.label} className="radar__pin" style={{ left: marker.left }}>
                      <i aria-hidden="true" />
                      <em>{marker.label}</em>
                    </span>
                  ))}
                  <span className="radar__scan" aria-hidden="true" />
                </div>
                <div className="bento__foot">
                  <span className="chip chip--accent">Audio peaks</span>
                  <span className="chip">Scene changes</span>
                  <span className="chip">Ranked shortlist</span>
                </div>
              </article>

              <article className="bento__card bento__card--vertical" data-reveal>
                <div className="bento__top">
                  <span className="bento__icon" aria-hidden="true">
                    <Smartphone size={20} />
                  </span>
                  <span className="bento__kicker">Vertical by default</span>
                </div>
                <h3>Tall from the first frame.</h3>
                <p>
                  No resize step after the fact. Every render is built for the phone screen, with two ways to fit the
                  picture.
                </p>
                <div className="vertical-mock" role="img" aria-label="A horizontal frame fitting into a vertical phone canvas.">
                  <div className="vertical-mock__phone" aria-hidden="true">
                    <div className="vertical-mock__notch" />
                    <div className="vertical-mock__canvas">
                      <span className="vertical-mock__frame" />
                      <span className="vertical-mock__play">
                        <Play size={14} fill="currentColor" />
                      </span>
                      <span className="vertical-mock__caption">WAIT FOR IT</span>
                    </div>
                  </div>
                  <div className="vertical-mock__stats" aria-hidden="true">
                    <span>
                      <strong className="tabular">9:16</strong>
                      canvas
                    </span>
                    <span>
                      <strong className="tabular">1080p</strong>
                      height
                    </span>
                    <span>
                      <strong className="tabular">30</strong>
                      fps
                    </span>
                  </div>
                </div>
                <ul className="vertical-mock__list">
                  <li>
                    <Check size={15} aria-hidden="true" /> Blur-fill or centre-crop framing
                  </li>
                  <li>
                    <Check size={15} aria-hidden="true" /> 10, 15, 20 or 30 second clips
                  </li>
                  <li>
                    <Check size={15} aria-hidden="true" /> Ready-to-share H.264 MP4
                  </li>
                </ul>
              </article>

              <article className="bento__card bento__card--local" data-reveal>
                <div className="bento__copy">
                  <div className="bento__top">
                    <span className="bento__icon" aria-hidden="true">
                      <Lock size={20} />
                    </span>
                    <span className="bento__kicker">Local-first pipeline</span>
                  </div>
                  <h3>Your footage stays in your cutting room.</h3>
                  <p>
                    Analysis and rendering happen on the same machine that runs your studio. Originals are not sent to
                    a third-party editing cloud, and exports land straight on your device.
                  </p>
                </div>
                <div className="pipeline" role="img" aria-label="Pipeline: footage, moments, render, MP4.">
                  {["Footage", "Moments", "Render", "MP4"].map((node, index) => (
                    <div key={node} className="pipeline__node" style={{ "--n": index } as CSSProperties}>
                      <span className="pipeline__dot" aria-hidden="true" />
                      <span>{node}</span>
                    </div>
                  ))}
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* USE CASES */}
        <section id="use-cases" className="section cases-section" aria-labelledby="cases-title">
          <div className="wrap">
            <div className="cases-section__head" data-reveal>
              <div>
                <p className="eyebrow">Made for your kind of footage</p>
                <h2 id="cases-title" className="section-title">
                  If it runs long, it has a short in it.
                </h2>
              </div>
              <p className="section-lead">
                Any video with moments worth keeping is a Cutsroom candidate. These are the three we built it for.
              </p>
            </div>

            <div className="cases">
              {useCases.map((item, index) => (
                <article key={item.slug} className={`case case--${item.slug}`} data-reveal>
                  <img
                    className="case__img"
                    src={item.image}
                    alt={item.alt}
                    width={item.width}
                    height={item.height}
                    loading="lazy"
                    decoding="async"
                  />
                  <span className="case__veil" aria-hidden="true" />
                  <span className="case__num tabular" aria-hidden="true">
                    0{index + 1}
                  </span>
                  <div className="case__content">
                    <span className="case__tag">{item.tag}</span>
                    <h3>{item.title}</h3>
                    <p>{item.body}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* STAT BAND */}
        <section className="stat-band" aria-labelledby="stat-title">
          <div className="wrap stat-band__inner">
            <div className="stat-band__lead" data-reveal>
              <p className="eyebrow eyebrow--ink">The short version</p>
              <h2 id="stat-title">
                One upload.
                <br />
                A week of posts.
              </h2>
            </div>
            <dl className="stat-band__stats">
              <div data-reveal>
                <dd className="tabular">3</dd>
                <dt>cuts per pass</dt>
                <p>Ranked by signal strength. Adjustable from one to five before the scan.</p>
              </div>
              <div data-reveal>
                <dd className="tabular">
                  1080<span>×</span>1920
                </dd>
                <dt>pixels per export</dt>
                <p>Vertical H.264 MP4 at 30 fps, framed for the feed.</p>
              </div>
              <div data-reveal>
                <dd className="tabular">
                  10<span>–</span>30s
                </dd>
                <dt>clip lengths</dt>
                <p>Pick the pace. Cutsroom fits the best moments to it.</p>
              </div>
            </dl>
          </div>
        </section>

        {/* FINAL CTA */}
        <section className="section final-cta" aria-labelledby="final-title">
          <div className="final-cta__glow" aria-hidden="true" />
          <div className="wrap final-cta__inner">
            <div className="final-cta__copy" data-reveal>
              <p className="eyebrow">Your turn in the chair</p>
              <h2 id="final-title" className="section-title">
                Your next post is already in the footage.
              </h2>
              <p className="section-lead">
                Create your cutting room, drop in one long video and walk out with the clips. Start free, or sign in if
                your room is already set up.
              </p>
              <div className="final-cta__actions">
                <a href="/sign-up" className="btn btn-primary btn-lg">
                  Start cutting free
                  <ArrowUpRight size={19} aria-hidden="true" />
                </a>
                <a href="/sign-in" className="btn btn-secondary btn-lg">
                  Sign in
                  <ArrowRight size={18} aria-hidden="true" />
                </a>
              </div>
              <p className="final-cta__note">
                <Lock size={14} aria-hidden="true" />
                No card needed. Your account and demo workspace stay in this browser for now.
              </p>
            </div>
            <div className="final-cta__reel" aria-hidden="true">
              <div className="reel">
                <span className="reel__ring reel__ring--outer" />
                <span className="reel__ring reel__ring--mid" />
                <span className="reel__ring reel__ring--inner" />
                <span className="reel__hole reel__hole--a" />
                <span className="reel__hole reel__hole--b" />
                <span className="reel__hole reel__hole--c" />
                <span className="reel__core">
                  <Scissors size={34} />
                </span>
              </div>
              <span className="final-cta__stamp">Room open</span>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
      <LandingAnalytics />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(softwareJsonLd) }} />
    </>
  );
}
