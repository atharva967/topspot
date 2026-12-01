# TopSpot app

Next.js 16 app for the Global (USD) + India (INR/UPI) pay-to-rank boards. Specs: `../prd.md`, `../techspec.md`, `../appflow.md`. Progress: `../tracker.md`.

## Run locally

```powershell
cd app
npm install
npm run db:setup   # creates the local embedded database (../.data/pglite) and seeds it
npm run db:demo    # optional: fictional demo listings + bids for both boards
npm run dev        # http://localhost:3000
```

No database install needed: with `DATABASE_URL` empty the app uses PGlite (Postgres in WASM, stored in `../.data/pglite`). Set `DATABASE_URL=postgres://…` (Neon) to use a real server.

## Watch the board move (dev)

`npm run db:demo` loads fictional listings for both boards. On any board, the **"Simulate a bid (dev)"** button (bottom right) sends a fake payment through the real pipeline, so you can watch rows slide, ▲/▼ markers and the #1 confetti.

## Outbid alerts & live updates (step 4)

- **Live board:** `/api/stream?region=in` pushes "something changed" over Server-Sent Events; boards refetch instantly (polling remains as a fallback).
- **Emails:** every payment sends a receipt and subscribes the payer to outbid alerts. When a payment pushes someone down (lost #1, lost today's #1, dropped out of the top 3), they get an email with a signed **Retake** link (`/claim?t=…`, valid 72 h, price recalculated live) and a one-click unsubscribe. Max one alert per board per 10 minutes.
- **No real emails in dev:** without `RESEND_API_KEY`, emails are only stored. Read them at **http://localhost:3000/dev/mail**.

## Owner dashboard (step 5)

- **Log in:** `/login` → enter the email used at checkout → a one-time link (15 min) arrives by email (in dev: **/dev/mail**). No passwords. Sessions last 30 days (`ts_session` cookie, only the hash is stored).
- **My listings** (`/dashboard`): clicks (7d / 30d / all-time), rank and "today" rank per board, cost per click, Raise button.
- **Listing page** (`/dashboard/[slug]`): rank history, 30-day click chart, top referrers and countries, payments (other payers' emails are never shown), **edit listing** (owner only: title, tagline, description, logo, category, city; checked by moderation and audit-logged), **outbid alert settings** (which alerts, top 3/10, pause 24 h, off).
- **Owner vs supporter:** the email that first listed it can edit; anyone else who paid for it only sees stats and alerts.
- **Click counting:** every board link goes through `/go/[slug]` (302 with `utm_source=topspot`). Bots and link previewers are skipped; repeat clicks from the same visitor within 30 min count once. Only a hash of IP + browser is stored.
- Demo owner after `npm run db:demo`: `owner@ledgerly.in`.

## Clicks, badge, ledger, SEO (step 6)

- **Public clicks + cost per click** on every board row and listing page. Click totals = finished UTC days from `clicks_daily` + raw clicks since. The nightly job `GET /api/cron/rollup-clicks` (00:15 UTC, `Authorization: Bearer $CRON_SECRET`) fills `clicks_daily` and catches up if a night was missed. Raw clicks are kept for owner charts.
- **Rank badge:** `/badge/<slug>.svg` (`?region=in|global`, `?theme=light`) — live SVG, cached 5 min, always returns an image. Owners copy HTML/Markdown embed code from the dashboard or the success page.
- **Public ledger:** `/ledger` (filters, pages) and `/ledger.csv`. Totals are the same numbers as the board counters. Refunds stay listed, crossed out; hidden listings show as "Hidden listing"; no emails.
- **SEO:** `/sitemap.xml`, `/robots.txt`, `/llms.txt`, canonical + hreflang (`/in` = en-IN, `/global` = en), Open Graph/Twitter text on every public page, share images (`opengraph-image`) for the site, boards and listings, JSON-LD (ItemList, WebSite, Organization, FAQPage, BreadcrumbList, Dataset).
- Share images use Inter (OFL) from `assets/fonts/` — no network needed to render them.

## Admin console (step 7)

- **Become an admin:** `npm run admin:grant -- you@company.com` (or list emails in `ADMIN_EMAILS`). Log in at `/admin` with the normal email link, then set up an authenticator app (QR code, TOTP). Each session asks for a 6-digit code every 12 h; 5 wrong codes lock 2FA for 10 min. Non-admins get a 404.
- **Overview:** revenue today per board, open reports, flagged listings, payments stuck > 5 min, disputes, webhook errors, failed emails.
- **Moderation:** reported + auto-flagged listings. Approve · Hide (off the boards, money kept, owner emailed) · Restore · Remove (+ optional full refund, prd F-31) · Ban domain (blocks new claims, hides its live listings). Public **Report** button on every listing page (rate-limited).
- **Payments:** search by email / listing / ledger ref / provider id; refund (ranks change only when the provider's refund webhook arrives).
- **Listings:** search, fix text, hide/restore/remove. **Settings:** board prices per region (min, raise, take-#1, max — live, no deploy) and categories. **Audit log:** every admin action, owner edit and 2FA attempt.
- Every admin page and action re-checks admin + 2FA on the server. Env: `ADMIN_EMAILS`, `TOTP_ENCRYPTION_KEY` (required in production).

## Legal pages + privacy (step 8)

- **Pages:** `/rules` (live prices from the admin settings), `/faq`, `/terms`, `/privacy` (DPDP + GDPR), `/refunds`, `/about` (live totals), `/contact` (grievance officer). Linked from every footer and from the claim checkbox.
- **Company details** come from `LEGAL_COMPANY_NAME`, `LEGAL_ADDRESS`, `CONTACT_EMAIL`, `GRIEVANCE_OFFICER_NAME` (+ optional `LEGAL_JURISDICTION`). Locally the pages show `[placeholders]` and a dev notice; production refuses to start without them.
- **Cookie notice** with equal "Accept all" / "Reject all", reopened by "Cookie settings" in the footer. Only optional cookie: `ts_region` (remembering India/Global), set by `proxy.ts` only after "Accept all".
- **Your data** (dashboard): download everything as JSON (`/api/account/export`) or delete the account (removes login, sessions, alerts, email copies; keeps payment records and public listings, as the Privacy Policy explains).
- The text is a careful draft — have a lawyer review it before launch.

## Try the payment flow without Dodo keys

Open http://localhost:3000/dev/claim. Paste a URL, choose an amount and submit. You land on the **simulated checkout** (`/dev/checkout`), where "Pay with UPI" sends a **signed** Dodo-style webhook to `/api/webhooks/fake`. That's the same verify → apply code path real Dodo payments use. Dev-only pages are disabled in production.

## Payment flow (step 2)

```
claim form → startClaim (identity · metadata · moderation · pricing rules) → payments row "created"
   → provider checkout (Dodo / simulator) → webhook (signature verified, idempotent)
   → applyProviderEvent: region lock → totals → ranks → rank_snapshots + events → /success
```
Refunds and disputes remove the money from every board. A won dispute puts it back.

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | dev server + background pre-compile of the main pages (`dev:plain` = without) |
| `npm run preview` | production build on this machine with the payment simulator + dev mailbox; prints a Wi-Fi address for phones (`-- --port N`, `-- --no-build`) |
| `npm run build` / `start` | Next.js |
| `npm run check` | typecheck + lint + tests (same gate the agent-team hook enforces) |
| `npm run test` | Vitest (unit + integration on in-memory Postgres) |
| `npm run db:generate` | new SQL migration from `src/db/schema.ts` |
| `npm run db:migrate` / `db:seed` | apply migrations / seed reference data |
| `npm run admin:grant -- email` | make a user an admin |

## Code map

| Path | Contents |
|---|---|
| `src/server/config/` | regions (pricing, timezones, cities), categories |
| `src/server/ranking/` | `rules.ts` (min bid, raise, take-#1), `standings.ts` (ordering, ties, Redis score), `windows.ts` (UTC/IST days, board keys) |
| `src/server/listings/identity.ts` | URL / @handle → listing identity |
| `src/server/money.ts` | units ↔ minor, ₹ lakh/crore + $ formatting |
| `src/server/claims/start-claim.ts` | claim → checkout |
| `src/server/payments/` | provider interface, Dodo adapter, dev simulator, `apply-payment.ts` (webhook → ranks), expiry, status |
| `src/server/listings/` | short-link resolution, page metadata, moderation |
| `src/server/net/safe-fetch.ts` | SSRF-safe fetching of user URLs |
| `src/server/ranking/board-query.ts`, `preview.ts` | board standings from Postgres, live rank preview |
| `src/app/api/` | webhooks, claim-preview, boards (live refresh), resolve (link preview), payment status, cron |
| `src/app/[region]/…` | boards: `/in`, `/global`, `/today`, `/c/[category]`, `/city/[city]`, `/day/[date]` |
| `src/app/p/[slug]`, `src/app/success` | listing page, success page |
| `src/server/boards/` | board / activity / listing read models for the UI |
| `src/components/board/` | live board provider, podium + rows, stat tiles, activity feed, tabs |
| `src/components/claim/claim-box.tsx` | hero claim box with live preview and payment panel |
| `src/server/auth/` | magic-link login (`magic-link.ts`), session cookie helpers (`session.ts`), admin 2FA codes (`totp.ts`) |
| `src/server/admin/` | access + 2FA (`access.ts`, `guard.ts`), moderation + reports, payments + health tiles, settings / listings / audit |
| `src/server/config/region-rules.ts` | live board prices (DB overrides of the code defaults) |
| `src/app/admin/…`, `src/app/actions/admin.ts` | admin console pages + server actions |
| `src/server/dashboard/` | owner dashboard read model (`view.ts`) and edits (`mutations.ts`) |
| `src/server/clicks/` | `track.ts` click counting (bot filter, 30-min dedupe), `stats.ts` totals + CPC, `rollup.ts` nightly rollup |
| `src/server/badge/`, `src/app/badge/[slug]` | live SVG rank badge + embed snippets |
| `src/server/ledger/`, `src/app/ledger`, `src/app/ledger.csv` | public payment ledger + CSV |
| `src/server/seo/`, `src/app/{sitemap,robots}.ts`, `src/app/llms.txt`, `**/opengraph-image.tsx` | SEO surfaces and share images |
| `src/app/login`, `src/app/auth/verify`, `src/app/dashboard/…` | login + owner dashboard pages |
| `src/proxy.ts` | `/` → `/in` or `/global` by saved choice, country or browser language; `/dashboard` → `/login` without a session |
| `src/db/` | Drizzle schema, migrations, client, seed |
| `tests/` | unit + integration tests |
