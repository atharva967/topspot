# 04 — Technical Architecture

_Status: **PROPOSAL**. Mirrors the stack that already carried outbid.lol through 1.7M visitors and $270k of payments, plus what we need for alerts, dashboards, INR/UPI and multi-tenancy._

---

## 1. Stack at a glance

| Layer | Choice | Why |
|---|---|---|
| Framework | **Next.js 16 (App Router, RSC, Server Actions), TypeScript strict** | Same as outbid; SSR/ISR pages are perfect for SEO listing pages; one codebase for UI + API |
| UI | **Tailwind CSS v4 + shadcn/ui**, `next-themes` (light/dark), `next/font`, Framer Motion for rank-change animations | Fast to build, looks premium |
| Database | **PostgreSQL** (Neon or Supabase, Mumbai/Singapore region) | Ledger needs transactions + SUM/window queries; Postgres is ideal |
| ORM | **Drizzle ORM** + drizzle-kit migrations | Typed SQL, easy window functions, light |
| Cache / realtime counters | **Upstash Redis** (rank cache, live visitor count, rate limits, idempotency keys) | Serverless-friendly; outbid also uses Redis |
| Realtime UI | **Server-Sent Events** endpoint backed by Redis pub/sub (fallback: 10-s polling via SWR) | Live "someone just took #1" without a websocket server |
| Payments | **Payment-provider adapter** with: **Dodo Payments** (MoR, cards worldwide + UPI/RuPay in INR) as default; **Razorpay** and **Stripe** adapters optional | See §6 |
| Auth | **Better Auth** — email **magic link** for listing owners; admin role | No passwords; buyers don't need an account to pay |
| Email | **Resend** + React Email templates | Receipts, outbid alerts, magic links |
| Messaging (Phase 2) | WhatsApp Cloud API / Telegram Bot / X API | Outbid alerts & auto-posts |
| Jobs / cron | **Vercel Cron** + **Inngest** (or QStash) for retries | Daily board close, metadata refresh, alert fan-out, social posts |
| File storage | **Cloudflare R2 / Vercel Blob** | Cached logos/OG images |
| OG images | `next/og` `ImageResponse` | Dynamic share cards per listing/board |
| AI | **Claude Haiku** (`claude-haiku-5-5`) via Anthropic SDK | Auto-category, tagline cleanup, content moderation of listings |
| URL safety | Google Web Risk API (commercial Safe Browsing) + own blocklist | Block malware/phishing listings |
| Analytics | **Plausible / Umami / DataFast** (public dashboard link like outbid) + PostHog (product analytics, optional) | Public stats = social proof |
| Errors | **Sentry** | |
| Hosting | **Vercel** (bom1 region close to India) + Vercel Firewall / BotID; Cloudflare DNS | Same as outbid, scales automatically for a viral spike |
| Testing | Vitest (unit), Playwright (e2e), provider webhook fixtures | |
| CI | GitHub Actions: typecheck, lint, test, Playwright on preview deploys | |

---

## 2. System diagram

```
               ┌───────────────────────────── Vercel ─────────────────────────────┐
 Browser ───▶  │ Next.js App Router                                               │
 (SSR/RSC)     │  ├─ Pages: /, /today, /c/[cat], /p/[slug], /dashboard, /admin   │
               │  ├─ Server Actions: startClaim(), raise(), updateListing()      │
               │  ├─ Route handlers: /api/claim-preview, /api/favicon,           │
               │  │   /api/stats, /api/stream (SSE), /go/[slug] (click redirect),│
               │  │   /api/webhooks/{dodo,razorpay,stripe}, /badge/[slug].svg    │
               │  └─ Cron: /api/cron/{close-day, refresh-meta, digest}           │
               └──────┬──────────────┬───────────────┬──────────────┬─────────────┘
                      │              │               │              │
                 Postgres        Upstash Redis   Payment provider  Resend / WhatsApp / X
              (ledger, listings) (cache, pubsub,  (hosted checkout  (alerts, receipts,
                                  rate limits)     + webhooks)       auto-posts)
```

---

## 3. Data model (Drizzle / Postgres)

Money is always **integer minor units** + currency, plus a normalized `usd_cents` (or `base_cents`) used for ranking on mixed-currency boards.

```
tenants            id, slug, name, domain, base_currency, settings_json, created_at
                   -- our flagship board(s) are tenants too → Board-as-a-Service later is free

boards             id, tenant_id, slug, title, scope (global|category|city|event),
                   window (all_time|day|week|season|custom), tz, starts_at, ends_at,
                   category_id NULL, min_bid_minor, raise_step_minor,
                   take_first_abs_minor, take_first_pct, is_active

categories         id, tenant_id, slug, name, emoji, sort

listings           id, tenant_id, identity_key UNIQUE(tenant_id, identity_key),
                   kind (web|x|ios|android|github|ig|linkedin), url, display_url,
                   slug, title, tagline, description, logo_url, og_image_url,
                   category_id, status (pending|live|hidden|rejected),
                   owner_user_id NULL, owner_email, verified_at NULL,
                   company_name NULL, country NULL, city NULL,
                   click_count, created_at, updated_at

payments (ledger)  id, tenant_id, listing_id, provider, provider_payment_id UNIQUE,
                   provider_checkout_id, amount_minor, currency, base_cents,
                   status (created|succeeded|failed|refunded|disputed),
                   intent_board_id, intent_target_rank, email,
                   terms_accepted_at, ip_hash, created_at, succeeded_at
                   -- append-only; refunds are new rows or status changes with audit log

rank_snapshots     board_id, listing_id, rank, score_cents, taken_at
                   -- written on every successful payment → rank history charts,
                   -- "held #1 for", rivalries, outbid alert detection

clicks             id, listing_id, board_id NULL, ts, referrer_host, country, ua_hash
                   -- raw (partition by month) + daily rollup table clicks_daily

alert_subscriptions id, listing_id, channel (email|whatsapp|telegram|webhook),
                   target, rules_json (lost_first|left_top3|any_drop), verified_at

events             id, tenant_id, type (claim|raise|took_first|lost_first|new_listing),
                   listing_id, other_listing_id, board_id, amount_cents, created_at
                   -- powers activity feed + social posts + alerts

users              Better Auth tables (user, session, account, verification) + role

webhook_events     provider, event_id UNIQUE, payload_json, processed_at, error
                   -- idempotency + replay
```

**Board score query** (all-time / today are just different time filters):

```sql
SELECT l.id, SUM(p.base_cents) AS score, MIN(p.succeeded_at) AS first_paid
FROM payments p JOIN listings l ON l.id = p.listing_id
WHERE p.tenant_id = $1 AND p.status = 'succeeded' AND l.status = 'live'
  AND p.succeeded_at >= $windowStart AND p.succeeded_at < $windowEnd
  AND ($categoryId IS NULL OR l.category_id = $categoryId)
GROUP BY l.id
ORDER BY score DESC, first_paid ASC;  -- ties: earlier payer wins
```

Cache the ordered result per board in Redis (sorted set `board:{id}` with score; tiebreak encoded) and **update incrementally in the webhook** (`ZINCRBY`) so reads are O(log n). Rebuild from Postgres on cache miss / nightly.

---

## 4. Critical flows

### 4.1 Claim / raise
1. Client: `GET /api/claim-preview?board&identity&amount` → normalized identity, current score, resulting ranks on all boards, minimum to take #1.
2. Server Action `startClaim({input, amount, categoryId, email, termsAccepted})`:
   - Normalize identity (§5), fetch/refresh metadata, moderation check (blocklist + Safe Browsing + Haiku classifier).
   - Upsert listing as `pending` (or reuse existing live listing).
   - Validate amount against board rules (min, step; raising = delta ≥ step; take-#1 rule is advisory — any amount ≥ min is accepted, rank is decided on confirmation).
   - Create `payments` row `created` with an idempotency key; create provider checkout with metadata `{paymentId, listingId, tenantId}`; return redirect URL.
3. Provider hosted checkout (cards / UPI / Apple Pay / net-banking).
4. **Webhook** `/api/webhooks/{provider}`: verify signature → insert `webhook_events` (unique → idempotent) → in one DB transaction: mark payment `succeeded`, set listing `live`, compute new ranks, write `rank_snapshots` + `events` → after commit: update Redis sorted sets, publish SSE message, enqueue outbid alerts for anyone displaced, enqueue social post if #1 changed.
5. `/success?pid=` polls payment status (webhook may lag) → share card + alert opt-in.

### 4.2 Outbid alerts (D1)
- After each successful payment, diff previous vs new rank per board for affected listings (only those whose rank changed and who crossed a threshold: lost #1, left top 3, left top 10).
- Fan out via queue with per-listing throttle (max 1 alert / 15 min per board) and a **signed one-click "retake" link** → `/claim?listing=…&target=1&sig=…` that pre-fills the amount needed.

### 4.3 Click tracking
`/go/[slug]?b=[boardId]` → rate-limited by IP hash + UA (bot filter) → `INSERT clicks` (async) → `302` to listing URL with `utm_source=<brand>&utm_medium=leaderboard`. Outbound anchors use `rel="sponsored noopener"`.

### 4.4 Daily close
Cron at window end (UTC or IST): freeze day board into archive (`rank_snapshots` with `final=true`), post "Today's winner" to socials, send daily digest emails.

---

## 5. Identity normalization rules
- Lowercase host, strip `www.`, strip trailing slash, drop query + fragment.
- Resolve shorteners (bit.ly, t.co, lnkd.in, …) by following redirects server-side (max 5 hops, timeout 3 s) and use the final URL.
- Path-keyed platforms: `apps.apple.com/.../id123` → `ios:123`; Play `id=` → `android:pkg`; `github.com/org/repo` → `github:org/repo`; `x.com/handle` or `@handle` → `x:handle`; Instagram/LinkedIn similarly.
- Everything else keys by registrable domain + first path segment only if the domain is a known multi-tenant host (e.g. `*.vercel.app`, `substack.com/@x`, `notion.site`).
- Reject: chat/invite hosts, adult, IP literals, localhost, known malware.

---

## 6. Payments — provider decision [DECIDE]

| Provider | Cards (global) | UPI / INR | Merchant of Record (handles GST/VAT/sales tax) | Notes |
|---|---|---|---|---|
| **Dodo Payments** | ✅ | ✅ UPI, RuPay, Indian cards (min ₹5) | ✅ | Used by outbid.lol. Indian-founded, onboards Indian businesses, one integration for both markets. **Recommended default.** |
| Razorpay | ✅ (international needs approval) | ✅ best UPI UX | ❌ (we handle GST) | Best if we have an Indian entity and India-only board |
| Stripe | ✅ | Limited | ❌ (Stripe Tax add-on) | Stripe India onboarding is restricted — verify availability for our entity |
| Crypto gateway (NOWPayments / Coinbase Commerce) | — | — | ❌ | Phase 3 only, after legal review |

Implementation: `PaymentProvider` interface → `createCheckout()`, `verifyWebhook()`, `parseEvent()`, `refund()`. Provider chosen per tenant/currency.

---

## 7. Security, abuse & compliance
- **Never trust the client:** amounts, ranks and listing state are decided server-side; webhooks are the only thing that makes a payment real.
- Webhook signature verification + idempotency table; reconcile job compares provider payments vs ledger nightly.
- Rate limiting (Upstash) on preview, startClaim, /go; Vercel BotID/Firewall on checkout routes.
- Chargeback handling: dispute webhook → listing flagged, score excluded until resolved.
- Content moderation: blocklist + Safe Browsing + AI classification; admin queue for borderline; report button on every listing.
- Legal pages: Terms (paid placement disclosure, no-refund rules + our removal-refund exception, 18+), Privacy (DPDP Act 2023 for India, GDPR for EU visitors), cookie consent with reject-all, Rules, Grievance officer contact (Indian IT Rules), imprint if we target the EU.
- Paid links are `rel="sponsored"` (Google link-spam policy compliant).
- Secrets in Vercel env; least-privilege DB roles; daily Postgres backups (PITR on Neon).

---

## 8. SEO / GEO surfaces
- ISR pages: `/`, `/today`, `/c/[category]`, `/p/[slug]`, `/day/[yyyy-mm-dd]`, `/city/[city]` — revalidate on webhook via `revalidateTag`.
- JSON-LD: `WebSite`, `ItemList` for boards, `Product`/`Organization` + `FAQPage` on listing pages.
- `sitemap.xml` (chunked), `robots.txt`, `llms.txt` (live top-50 + rules), RSS/JSON feed of events.
- Dynamic OG images per page; share cards on success.

---

## 9. Performance & scale targets
- Board page TTFB < 200 ms from cache; LCP < 1.5 s on 4G.
- Survive a viral spike of 50k concurrent visitors: everything public is ISR/edge-cached; only preview/checkout/webhooks hit the DB.
- Webhook → board updated on screen < 3 s.

---

## 10. Repository layout (when we build)

```
app/                      Next.js app (the product)
  src/app/                routes (marketing, boards, listing pages, dashboard, admin, api)
  src/components/         UI (shadcn-based)
  src/server/             domain logic — no React here
    ranking/              score + rank engine, claim preview, rules
    payments/             provider adapters (dodo, razorpay, stripe) + webhook handlers
    listings/             identity normalization, metadata fetch, moderation
    alerts/               outbid detection, fan-out, channels
    clicks/               redirect + rollups
  src/db/                 drizzle schema, migrations, seed
  src/emails/             React Email templates
  tests/                  vitest unit + playwright e2e
docs/                     these documents
agent-teams/              team prompts for building with Claude Code Agent Teams
```
