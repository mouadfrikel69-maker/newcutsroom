# Cutsroom — Phase 1 plan

## Goal and users
Cutsroom turns long footage into short, vertical clips. This phase ships a public
landing page, a sign-up/sign-in flow and a usable clip studio for creators who
edit on a phone or laptop and want posts out without a timeline session.
"Working" means a visitor can understand the product, create a local demo
account, open the studio, add footage, detect moments, render clips and download
them.

## Design brief
- **Who:** solo creators, podcasters and small social teams.
- **One job per screen:** landing explains the cut; auth opens the cutting room;
  the studio turns one video into downloadable vertical clips.
- **Mood:** nocturnal, precise, electric.
- **Direction:** Night Cut — near-black stage, warm white type, coral accent,
  Bricolage Grotesque display face with Instrument Sans body, editorial rhythm.
- **Memorable moment:** the landing hero is a live cutting-room panel; on auth the
  hanging lamp cord switches the room through five light colours.

## Scope
**In this phase**
- Landing page with animated hero demo, how-it-works, feature story, use cases,
  stat band and final call to action.
- Sign-up and sign-in pages with inline validation, password visibility, local
  accounts, loading/error states and a lamp-cord light switcher.
- Studio dashboard: auth guard, sample footage and local upload, clip length and
  count, moment detection, vertical rendering, preview, download and sign-out.
- Real rendering through the Cutsroom ffmpeg pipeline copied from the upstream
  repository.

**Out of scope for this phase**
- Server-side accounts, password reset, email verification and billing.
- Social publishing, YouTube import, automatic speech captions and team spaces.
- A full multi-track timeline editor.

## Architecture
- **Next.js 16 App Router + React 19 + TypeScript** — already supplied by the
  unpacked starter; server routes handle media and ffmpeg, client handles UI.
- **Tailwind CSS 4 + CSS variables** — one token file in `src/app/globals.css`
  drives colour, type, spacing, radii and shadows across every screen.
- **Framer Motion + CSS keyframes** — reveal and stage motion with a
  `prefers-reduced-motion` fallback; only transform and opacity animate.
- **Fontsource variable fonts** — Bricolage Grotesque (display) and Instrument
  Sans (text), self-hosted so builds do not depend on a font CDN.
- **Auth:** server-backed accounts under `.data/auth` (scrypt-hashed passwords,
  httpOnly session cookie, email verification and password-reset tokens). Email
  goes through Resend when `RESEND_API_KEY` is set; locally the verify / reset
  link is returned to the page so the flow works without a mail provider.
  `/api/auth/demo` still opens the shared demo workspace.
- **Captions:** `POST /api/captions/transcribe` runs `scripts/transcribe.py`
  (faster-whisper, model cached under `.data/models`); caption lines and style
  are editable in the studio and burned into renders by `src/lib/server/render-clip.ts`.
- **Projects:** saved per user under `.data/projects/<userId>`; the studio
  autosaves changes, flushes a pending save on unload, and reopens the most
  recent project on load.
- **Export queue:** `.data/exports` holds rendered files and job records; a
  per-user daily quota (5 exports / 180 s per UTC day) is enforced and shown in
  the studio, with renders running one at a time.
- **Media:** `POST /api/media` stores uploads under `.data/media`; the sample
  reel in `public/demo` is uploaded the same way. `POST /api/shorts/plan` detects
  scene and audio peaks; `POST /api/shorts/render` renders 1080×1920 MP4s with
  ffmpeg; jobs are polled via `/api/jobs/[id]`; exports download via
  `/api/exports/[file]`.
- **Hosting:** local or Node host with a persistent `.data` directory for media.

## Risks and assumptions
- The linked sign-in reference page loads no bundle, so its auth design is
  reconstructed from its metadata (dark room, hanging lamp cord, five light
  colours) and the selected Night Cut palette.
- Local accounts are a Phase 1 demo, not production authentication. Passwords
  are never sent anywhere; accounts exist only in the browser that created them.
- ffmpeg ships through `ffmpeg-static`; rendering speed depends on the host CPU.
- Captions, YouTube import and server accounts are shown as later-phase work,
  not as working controls.

## Phase 1: Landing, auth and working clip studio
Goal: a visitor can go from the landing page to a rendered vertical clip.

- [x] Unpack the `nexus/strata` starter, keep its stack, and replace its content
      and assets with Cutsroom's Night Cut system.
- [x] Build the landing page with hero, animated cutting-room demo, three-step
      explanation, feature story, stat band and call to action.
- [x] Build sign-up and sign-in pages with lamp-cord colour switching, inline
      validation, local account persistence and redirect into the studio.
- [x] Build the studio dashboard with auth guard, sample reel and upload,
      loading/empty/error/success states, clip planning, rendering and download.
- [x] Verify production build, unit tests and browser flows at 360, 768 and
      1280 px.

Acceptance: opening the preview shows the landing page; "Start cutting free"
leads through sign-up to the studio; "Try the sample reel" produces playable
vertical clips that download; signing out protects the studio route again.

## Phase 2: Captions and real accounts
Goal: production identity and speech captions.

- [x] Move accounts to a server-backed auth provider with verified email and reset.
- [x] Enable Whisper transcription, editable caption styles and burned-in captions.
- [x] Persist projects per user and add a usage-aware export queue.

Acceptance: a returning user signs in from another device and exports a captioned clip.

## Phase 3: Publishing and growth
Goal: get finished clips to their destination.

- [x] Add a content calendar, clip library and direct scheduling for connected accounts.
- [x] Add YouTube link import with clear ownership safeguards.
- [x] Add plan limits and billing through Stripe.

Acceptance: an approved clip can be scheduled and its status is visible in the studio.
