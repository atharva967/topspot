# 📊 Project Tracker — TopSpot (Global 🌍 + India 🇮🇳)

_Last updated: 1 Dec 2026_

## Overall progress

```mermaid
pie showData title Phase 1 (MVP) — 9 build steps
  "Done" : 8
  "In progress" : 0
  "To do" : 1
```

## Roadmap

```mermaid
gantt
  title TopSpot roadmap
  dateFormat YYYY-MM-DD
  axisFormat %d %b
  section Phase 0 · Plan
  Research & competitor analysis   :done,   p0a, 2026-11-30, 1d
  PRD · Tech spec · App flow       :done,   p0b, 2026-11-30, 1d
  Brand name (TopSpot)             :done,   p0c, 2026-11-30, 1d
  Domain + accounts setup          :active, p0e, 2026-12-01, 5d
  Dodo Payments account + KYC      :active, p0d, 2026-11-30, 7d
  section Phase 1 · MVP
  Foundation (app, DB, rules)      :done,   p1a, 2026-11-30, 1d
  Payments + webhook               :done,   p1b, 2026-11-30, 1d
  Boards + claim UI                :done,   p1c, 2026-11-30, 1d
  Live updates + outbid alerts     :done,   p1d, 2026-11-30, 1d
  Owner dashboard                  :done,   p1d2, 2026-11-30, 1d
  Clicks · badge · ledger · SEO    :done,   p1e, 2026-11-30, 1d
  Admin console + moderation       :done,   p1f1, 2026-11-30, 1d
  Legal pages + privacy            :done,   p1f2, 2026-12-01, 1d
  Launch QA                        :        p1f, after p1f2, 3d
  section Phase 2 · Growth
  Growth features                  :p2, after p1f, 21d
  section Phase 3 · Platform
  Board-as-a-Service              :p3, after p2, 42d
```

## Build steps (Phase 1)

```mermaid
flowchart TB
  classDef done fill:#22c55e,color:#fff,stroke:#15803d
  classDef doing fill:#f59e0b,color:#fff,stroke:#b45309
  classDef todo fill:#e5e7eb,color:#111,stroke:#9ca3af
  classDef row fill:none,stroke:none

  subgraph R1[" "]
    direction LR
    S1[1 · Foundation<br/>app · DB · rules]:::done --> S2[2 · Payments<br/>Dodo + webhook]:::done --> S3[3 · Boards<br/>+ claim UI]:::done --> S4[4 · Live feed<br/>+ alerts]:::done --> S5[5 · Owner<br/>dashboard]:::done
  end
  subgraph R2[" "]
    direction LR
    S6[6 · Badge · ledger<br/>· SEO]:::done --> S7[7 · Admin +<br/>moderation]:::done --> S8[8 · Legal pages]:::done --> S9[9 · E2E · load<br/>· launch 🚀]:::todo
  end
  R1 --> R2
  class R1,R2 row
```

🟩 done · 🟧 in progress · ⬜ to do

## Step 1 · Foundation ✅

| Task | Status |
|---|---|
| Next.js 16 app (`app/`) | 🟩 |
| Dependencies installed | 🟩 |
| Region config (USD/INR rules) + money utils | 🟩 |
| DB schema (16 tables) + migration + seed | 🟩 |
| Ranking rules + day windows (UTC/IST) | 🟩 |
| URL / handle normalizer | 🟩 |
| Unit + DB tests | 🟩 92 passing |
| App runs locally | 🟩 |

## Step 2 · Payments ✅

| Task | Status |
|---|---|
| Dodo Payments adapter (checkout + signed webhooks) | 🟩 |
| Dev payment simulator (works without keys) | 🟩 |
| Claim flow: link check · page info · moderation · pricing | 🟩 |
| Webhook → ranks (no double counting, region lock) | 🟩 |
| Refunds · disputes · failed payments | 🟩 |
| Live rank preview API · payment status · expiry job | 🟩 |
| Safe link fetching (blocks private-network tricks) | 🟩 |
| Tested end to end in browser | 🟩 |

```mermaid
flowchart LR
  A[Claim form] --> B[Checks<br/>link · content · price] --> C[Checkout<br/>UPI / card] --> D[Signed webhook] --> E[Ranks updated 🏆]
```

## Step 3 · Leaderboard UI ✅

| Task | Status |
|---|---|
| India 🧡 + Global 💜 boards, auto region by location | 🟩 |
| Podium (gold / silver / bronze) + crown for #1 | 🟩 |
| Live refresh: rows slide, ▲▼ movement, NEW badges, confetti on new #1 | 🟩 |
| Claim box: link preview, live rank preview, amount stepper | 🟩 |
| Today board with countdown · categories · 10 city boards · daily archive | 🟩 |
| Listing pages (ranks, rank history, "how to outrank") | 🟩 |
| Success page: confetti + share to X / LinkedIn / WhatsApp | 🟩 |
| Dark + light mode · mobile · works before JS loads | 🟩 |
| Demo data + "simulate a bid" button (dev only) | 🟩 |

```mermaid
flowchart LR
  V[Visitor] --> B[Board<br/>podium + rows] --> C[Claim box<br/>live preview] --> P[Pay] --> S[🎉 Success<br/>share] --> L[Listing page]
  B -. every 8s .-> R[Live refresh<br/>animations]
```

## Step 4 · Outbid alerts + instant updates ✅

| Task | Status |
|---|---|
| Boards update instantly when anyone bids (live push) | 🟩 |
| Receipt email after every payment | 🟩 |
| Outbid alert: lost #1 · lost today's #1 · dropped out of top 3 | 🟩 |
| One-tap "Retake" link with live price (72 h, can't be forged) | 🟩 |
| Max 1 alert per board per 10 min (no spam) | 🟩 |
| One-click unsubscribe (works in Gmail/Outlook too) | 🟩 |
| Success page leads with your best rank ("#1 in Bengaluru") | 🟩 |
| Dev mailbox to read every email locally | 🟩 |

```mermaid
flowchart LR
  A[Rival pays] --> B[Board updates<br/>instantly] --> C[📧 Outbid alert<br/>to you] --> D[Tap Retake<br/>live price] --> E[Pay] --> F[You're #1 again 🏆]
```

## Step 5 · Owner dashboard ✅

| Task | Status |
|---|---|
| Log in with an email link (no password · single use · 15 min) | 🟩 |
| "My listings": clicks 7d / 30d / all-time · ranks · cost per click | 🟩 |
| Listing stats: rank history · 30-day click chart · top sites · countries | 🟩 |
| Edit listing (owner only · checked by moderation · logged) | 🟩 |
| Outbid alert settings: which alerts · top 3 / 10 · pause 24 h · off | 🟩 |
| Payments list (other payers' emails never shown) | 🟩 |
| Click counting on every board link (bots + repeat clicks skipped) | 🟩 |
| Fonts self-hosted (no Google Fonts outages) | 🟩 |
| Tested end to end in browser | 🟩 |

```mermaid
flowchart LR
  A[Enter email] --> B[📧 Login link] --> C[My listings<br/>clicks · ranks · CPC] --> D[Listing stats<br/>charts] --> E[Edit listing<br/>+ alert settings]
```

## Step 6 · Clicks · badge · ledger · SEO ✅

| Task | Status |
|---|---|
| Public clicks + cost per click on every board row and listing page | 🟩 |
| Nightly click totals job (catches up if a night is missed) | 🟩 |
| Live rank badge for makers' sites + copy-paste code (HTML / Markdown) | 🟩 |
| Public ledger: every payment, totals = board counters, CSV download | 🟩 |
| Sitemap · robots.txt · llms.txt (top 50 per board for AI search) | 🟩 |
| Share images for boards + listings (live top 3 / rank, ₹ and $) | 🟩 |
| Google-friendly data: canonical links, India/Global language tags, structured data | 🟩 |
| Tested end to end in browser | 🟩 |

```mermaid
flowchart LR
  A[Visitor clicks<br/>a listing] --> B[Counted<br/>bots skipped] --> C[Clicks + CPC<br/>on the board] --> D[Owner adds<br/>rank badge 🏷️] --> E[More visitors<br/>+ backlinks]
  P[Every payment] --> L[Public ledger<br/>+ CSV] --> T[Totals on<br/>the board]
```

## Step 7 · Admin + moderation ✅

| Task | Status |
|---|---|
| Admin login with email link + authenticator-app code (2FA, every 12 h) | 🟩 |
| Overview: today's revenue, open reports, stuck payments, disputes, errors | 🟩 |
| "Report" button on every listing → moderation queue | 🟩 |
| Approve · hide · restore · remove (+ full refund) · ban a domain | 🟩 |
| Owner emailed when a listing is hidden or removed | 🟩 |
| Payments: search + refund (ranks update when the provider confirms) | 🟩 |
| Change board prices live (min, raise, take-#1, max) — no deploy | 🟩 |
| Edit categories · fix listing text · full audit log | 🟩 |
| Tested end to end in browser | 🟩 |

```mermaid
flowchart LR
  R[🚩 Report] --> Q[Moderation<br/>queue]
  F[Auto-flag] --> Q
  Q --> A[✅ Approve]
  Q --> H[🙈 Hide<br/>owner emailed]
  Q --> X[🗑️ Remove<br/>+ refund]
  Q --> B[⛔ Ban domain]
  H & X & B --> L[📜 Audit log]
```

## ⚡ Speed + mobile pass ✅

```mermaid
xychart-beta
  title "Time to load a section (ms, lower is better)"
  x-axis ["Dev · first visit", "Dev · warm", "Preview (production)"]
  y-axis 0 --> 4000
  bar [3500, 400, 70]
```

| Task | Status |
|---|---|
| `npm run preview` — fast production version on your PC, still with test payments + dev mailbox | 🟩 |
| Test on a real phone/tablet over Wi-Fi (address printed for you) | 🟩 |
| `npm run dev` pre-compiles every section in the background (no 3–4 s first click) | 🟩 |
| Loading bar on every click (instant feedback) | 🟩 |
| Fewer database round trips on boards + listing pages | 🟩 |
| Live board skips re-drawing when nothing changed | 🟩 |
| Phone layouts: compact podium, account icon in header, ledger + payments as cards, no iPhone zoom on forms | 🟩 |
| Checked on phone (375 px), tablet (768 px) and desktop | 🟩 |

## Step 8 · Legal pages + privacy ✅

| Task | Status |
|---|---|
| Rules page with live prices (follows the admin settings) | 🟩 |
| FAQ (16 answers) · About (live totals) · Contact | 🟩 |
| Terms of Service: paid placement ≠ endorsement, Dodo as merchant of record | 🟩 |
| Privacy Policy: India DPDP Act + GDPR, providers, cookies table, grievance officer | 🟩 |
| Refund Policy: no refund if outbid, full refund if we remove a rule-abiding listing | 🟩 |
| Cookie notice with equal "Accept all" / "Reject all" + "Cookie settings" link | 🟩 |
| "Your data" in the dashboard: download (JSON) + delete account | 🟩 |
| Claim checkbox links to Rules + Terms; footer links on every page | 🟩 |
| Company details come from settings — production won't start without them | 🟩 |
| Tested on phone + desktop | 🟩 |

```mermaid
flowchart LR
  V[Visitor] --> C{Cookie notice}
  C -->|Accept all| A[Board choice remembered]
  C -->|Reject all| R[Essential cookies only]
  O[Owner dashboard] --> D[⬇ Download my data]
  O --> X[🗑 Delete my account]
  X --> K[Payments kept · tax law]
```

> ⚖️ The legal text is a careful draft written for TopSpot — have a lawyer review it before launch.

## ⏭️ Up next

```mermaid
flowchart TB
  classDef next fill:#f59e0b,color:#fff,stroke:#b45309
  classDef later fill:#e5e7eb,color:#111,stroke:#9ca3af

  N9["9 · Launch QA 🚀<br/>end-to-end tests · load test · security review · go live on Vercel + Neon"]:::next
```

| After MVP | What |
|---|---|
| Phase 2 · Growth (~3 weeks) | Weekly crown · 24h throne · seasonal boards · WhatsApp/Telegram alerts · auto posts on X · verified badge · AI moderation (Claude) · merge duplicate listings · feature flags |
| Phase 3 · Platform (~6 weeks) | Anyone can create their own bid board · referral credit · more regions |

## Quality

```mermaid
xychart-beta
  title "Automated tests"
  x-axis ["Step 1", "Step 2", "Step 3", "Step 4", "Step 5", "Step 6", "Step 7", "Speed", "Step 8"]
  y-axis 0 --> 250
  bar [92, 132, 151, 171, 184, 207, 234, 237, 244]
```

## Waiting on you 🙋

Step-by-step guide: `docs/07-go-live-setup.md`

```mermaid
flowchart LR
  classDef done fill:#22c55e,color:#fff,stroke:#15803d
  classDef todo fill:#e5e7eb,color:#111,stroke:#9ca3af
  N[Brand: TopSpot ✓]:::done --> D[Dodo account ✓]:::done --> A[Domain]:::todo --> G[GitHub]:::todo --> NE[Neon DB]:::todo --> R[Resend email]:::todo --> V[Vercel Pro]:::todo --> K[Dodo verification<br/>→ live mode]:::todo
```

| Item | Status | Needed by |
|---|---|---|
| Brand name | 🟩 **TopSpot** | — |
| Dodo Payments account | 🟩 created — next: 2 products, test API key, verification | Testing on the live site |
| Domain (e.g. topspot.in) | ⬜ | Email sending + launch |
| GitHub repository (private) | ⬜ | Deploying |
| Neon Postgres (Singapore) | ⬜ | Deploying |
| Resend account + verified domain | ⬜ | Deploying (emails) |
| Vercel (Pro plan) | ⬜ | Deploying |
| Admin emails for the team | ⬜ | Deploying |
| Company details for the legal pages (legal name, address, support email, grievance officer) | ⬜ | Deploying |
| Lawyer review of Terms / Privacy / Refunds | ⬜ | Launch |
| Google Safe Browsing key | optional | Launch |
| Anthropic API key (AI moderation) | optional | Phase 2 |
