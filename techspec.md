# Tech Spec — TopSpot (Global + India pay-to-rank boards)

| | |
|---|---|
| **Status** | v1.0 for MVP (Phase 1) · 30 Nov 2026 |
| **Implements** | `prd.md` features F-01 → F-31 (P0); designed so P1/P2 need no rewrite |
| **Flows** | `appflow.md` |
| **Background** | `docs/04-architecture.md` (rationale), `docs/01-reverse-engineering.md` (how competitors do it) |

---

## 1. Stack

| Concern | Choice | Version / notes |
|---|---|---|
| Language | TypeScript (strict) | Node 22+ runtime (dev machine has Node 24) |
| Framework | Next.js App Router | v16, React 19, Server Components, Server Actions, Turbopack |
| Styling | Tailwind CSS v4 + shadcn/ui + lucide icons | `next-themes` light/dark |
| Animation | Motion (Framer Motion) | rank-change animations only |
| Database | PostgreSQL 16 | **Neon** (region `aws-ap-south-1` Mumbai), pooled connections |
| ORM / migrations | Drizzle ORM + drizzle-kit | SQL migrations committed |
| Cache / realtime / rate-limit | Upstash Redis | `@upstash/redis`, `@upstash/ratelimit` |
| Auth | Better Auth | email magic link; roles `owner`, `admin`; admin 2FA (TOTP) |
| Payments | **Dodo Payments** (Merchant of Record) | `dodopayments` SDK; pay-what-you-want products; Standard Webhooks |
| Email | Resend + React Email | |
| Background jobs | Inngest (or Upstash QStash) + Vercel Cron | retries, fan-out, scheduled jobs |
| Storage | Cloudflare R2 (S3 API) | cached logos, OG images, certificates |
| AI | Anthropic API — `claude-haiku-5-5` | categorize, tagline cleanup, moderation |
| URL safety | Google Web Risk Lookup API (`uris:search`) — commercial version of Safe Browsing (Safe Browsing v4 is non-commercial only) | Free up to 100k lookups/month |
| Geo | Vercel `x-vercel-ip-country` header | region auto-select |
| Analytics | Umami or Plausible (public dashboard) + Vercel Analytics | cookie-less → simpler consent |
| Errors / logs | Sentry + Vercel logs | |
| Testing | Vitest, Playwright, MSW | |
| Hosting | Vercel (functions region `bom1` Mumbai) + Vercel Firewall/BotID | Cloudflare DNS |
| CI | GitHub Actions | typecheck, lint, unit, e2e on preview |

---

## 2. Repository layout

```
app/
  package.json  next.config.ts  drizzle.config.ts  tsconfig.json  .env.example
  src/
    app/
      (public)/
        page.tsx                       → redirects/streams region home (/ = auto region)
        [region]/page.tsx              → /global, /in   (All-time board)
        [region]/today/page.tsx
        [region]/week/page.tsx         (P1)
        [region]/c/[category]/page.tsx
        in/city/[city]/page.tsx
        [region]/day/[date]/page.tsx   (daily archive)
        p/[slug]/page.tsx              (listing page)
        claim/page.tsx                 (claim form, also used by retake links)
        success/page.tsx
        ledger/page.tsx  about/page.tsx  rules/page.tsx  faq/page.tsx
        terms/page.tsx  privacy/page.tsx  refunds/page.tsx  search/page.tsx
      dashboard/...                    (owner, auth required)
      admin/...                        (admin, auth + 2FA)
      api/
        claim-preview/route.ts
        favicon/route.ts
        stats/route.ts
        stream/route.ts                (SSE)
        webhooks/dodo/route.ts
        cron/[job]/route.ts
        auth/[...all]/route.ts         (Better Auth)
        v1/...                         (public read API, P1)
      go/[slug]/route.ts               (click redirect)
      badge/[slug]/route.ts            (SVG badge)
      sitemap.ts  robots.ts  llms.txt/route.ts  opengraph-image.tsx
    components/                        (ui/, board/, claim/, listing/, dashboard/, admin/)
    server/                            (domain logic, no React)
      config/regions.ts                (region + pricing rules)
      ranking/                         (rules.ts, scores.ts, preview.ts, windows.ts, cache.ts)
      listings/                        (identity.ts, metadata.ts, moderation.ts, slug.ts)
      payments/                        (provider.ts, dodo.ts, apply-payment.ts, refunds.ts)
      alerts/                          (detect.ts, dispatch.ts, retake-link.ts)
      clicks/                          (track.ts, rollup.ts)
      events/                          (feed.ts, publish.ts)
      auth/  ai/  safety/  money.ts
    db/  schema.ts  migrations/  seed.ts
    emails/  (Receipt, Outbid, MagicLink, WeeklyReport)
  tests/  unit/  integration/  e2e/
```

---

## 3. Regions & pricing configuration

```ts
// src/server/config/regions.ts
export const REGIONS = {
  global: {
    code: "global", path: "/global", currency: "USD", minorPerUnit: 100,
    timezone: "UTC",
    minBidUnits: 5,            // $5
    raiseStepUnits: 1,         // +$1
    takeFirstAbsUnits: 5,      // +$5
    takeFirstPct: 0.05,        // or +5%, whichever is larger
    maxBidUnits: 999_999,
    dodoProductId: env.DODO_PRODUCT_USD,
  },
  in: {
    code: "in", path: "/in", currency: "INR", minorPerUnit: 100,
    timezone: "Asia/Kolkata",
    minBidUnits: 199, raiseStepUnits: 50, takeFirstAbsUnits: 200, takeFirstPct: 0.05,
    maxBidUnits: 9_999_999,
    dodoProductId: env.DODO_PRODUCT_INR,
    cities: ["bengaluru","mumbai","delhi-ncr","pune","hyderabad","chennai","jaipur","ahmedabad","kolkata","other"],
  },
} as const;
```

- Bids are **whole units** (dollars / rupees). Stored as **minor units** (cents / paise) as `bigint`.
- Rules live in DB table `region_settings` (seeded from this file) so admin can change them without a deploy; the file is the default.
- Region auto-select: `x-vercel-ip-country === "IN"` → `/in`, else `/global`; choice saved in a cookie; switcher always visible.

---

## 4. Data model (Drizzle / Postgres)

```sql
-- Multi-tenant ready (Phase 3). MVP has one tenant row: 'topspot'.
tenants(id uuid pk, slug text unique, name text, created_at timestamptz)

categories(id uuid pk, tenant_id, slug text, name text, emoji text, sort int,
           unique(tenant_id, slug))

listings(
  id uuid pk, tenant_id uuid,
  identity_key text not null,            -- 'web:acme.com' | 'x:acme' | 'ios:123' | 'android:com.acme' | 'gh:acme/repo' | 'ig:acme' | 'li:company/acme'
  kind text not null,                    -- web|x|ios|android|github|instagram|linkedin
  url text not null,                     -- canonical outbound URL (no query)
  slug text not null unique,             -- 'acme-com'
  title text not null, tagline text, description text,
  logo_url text, og_image_url text,
  category_id uuid references categories,
  city text null,                        -- India only
  status text not null default 'pending',-- pending|live|hidden|rejected
  moderation jsonb,                      -- {ai:{label,score}, safeBrowsing:..., flags:[]}
  owner_email citext not null,
  owner_user_id text null,               -- Better Auth user id once they log in
  verified_at timestamptz null,          -- P1
  free_via_post_url text null,           -- F-16
  created_at, updated_at,
  unique(tenant_id, identity_key)
)

-- Running totals per listing per region (all-time), updated inside the payment transaction
listing_region_totals(
  listing_id uuid, region text,
  total_minor bigint not null default 0,
  reached_at timestamptz not null,       -- when the current total was reached (tie-break: earlier wins)
  first_paid_at timestamptz, last_paid_at timestamptz,
  times_raised int not null default 0,
  first_place_count int not null default 0,   -- "defended/took #1 N times"
  first_place_seconds bigint not null default 0,
  primary key(listing_id, region)
)

payments(                                -- append-only ledger
  id uuid pk, tenant_id, listing_id uuid, region text,
  provider text not null default 'dodo',
  provider_checkout_id text unique, provider_payment_id text unique null,
  amount_minor bigint not null, currency text not null,
  kind text not null,                    -- new|raise|retake|free_post
  status text not null,                  -- created|succeeded|failed|expired|refunded|disputed
  email citext not null, terms_accepted_at timestamptz not null,
  intent jsonb,                          -- {targetBoard, targetRank, previewRanks}
  ip_hash text, ua_hash text,
  ledger_ref text unique null,           -- public hash shown on /ledger = sha256(provider_payment_id + secret)[:12]
  created_at timestamptz, succeeded_at timestamptz null
)
index payments(region, status, succeeded_at)
index payments(listing_id, region, status)

rank_snapshots(id bigserial pk, board_key text, listing_id uuid, rank int,
               score_minor bigint, cause_payment_id uuid, created_at timestamptz)
index rank_snapshots(listing_id, board_key, created_at)

events(id bigserial pk, tenant_id, region text, type text,   -- claim|raise|took_first|lost_first|new_listing|day_closed
       listing_id uuid, other_listing_id uuid null, board_key text,
       amount_minor bigint null, payload jsonb, created_at timestamptz)

clicks(id bigserial pk, listing_id uuid, board_key text null, region text,
       ts timestamptz, referrer_host text, country text, ua_hash text, is_bot bool)
clicks_daily(listing_id uuid, day date, region text, clicks int, primary key(listing_id, day, region))

alert_subscriptions(id uuid pk, listing_id uuid, channel text,   -- email|whatsapp|telegram|webhook
                    target text, rules jsonb,                     -- {lostFirst:true, leftTop:3, todayCrown:true}
                    verified_at timestamptz, muted_until timestamptz)
alert_log(id bigserial pk, subscription_id uuid, event_id bigint, sent_at, status)

webhook_events(id text pk,               -- Standard Webhooks 'webhook-id' header → idempotency
               provider text, type text, payload jsonb,
               received_at timestamptz, processed_at timestamptz null, error text null)

reports(id uuid pk, listing_id uuid, reason text, details text, reporter_ip_hash text, created_at, resolved_at)
banned_hosts(host text pk, reason text, created_at)
region_settings(region text pk, settings jsonb, updated_at)
audit_log(id bigserial pk, actor text, action text, target text, data jsonb, created_at)
-- + Better Auth tables: user, session, account, verification (user.role, user.twoFactorEnabled)
```

### Board keys
A board is not a table row; it is a **key** derived from region + window + scope:

| Key | Meaning |
|---|---|
| `in:all` / `global:all` | All-time |
| `in:today:2026-12-15` | Today (local date of the region) |
| `in:week:2026-W51` | Week (P1) |
| `in:cat:saas:all`, `in:cat:saas:today:2026-12-15` | Category |
| `in:city:bengaluru:all`, `…:today:…` | City (India only) |

---

## 5. Ranking engine (`src/server/ranking`)

### 5.1 Score
- **All-time score** = `listing_region_totals.total_minor`.
- **Window score** (today/week/day) = `SUM(amount_minor)` of `succeeded` payments with `succeeded_at` in the window (window boundaries computed in the region's timezone).
- Only listings with `status = 'live'`; refunded/disputed payments excluded.
- **Order:** `score DESC, reached_at ASC` (who reached that total first wins ties). For window boards, `reached_at` = time of the last payment in the window.

### 5.2 Cache
- Redis ZSET per active board key: `zs:{boardKey}` → member `listingId`, score = `units + (1 − (reachedAtSec − EPOCH_2026)/1e9)` (keeps the tie-break inside one double; units ≤ 1e7 so precision holds).
- Updated **after commit** of a payment (`ZADD`), TTL for day keys = 3 days. Full rebuild from Postgres on miss and nightly (`cron/rebuild-cache`).
- Board page reads: `ZREVRANGE … WITHSCORES` (top 100) + `MGET` listing cards (cached JSON per listing, `lst:{id}`).

### 5.3 Rules (`rules.ts`) — pure functions, 100% unit-tested
```ts
minToTakeFirst(region, currentTopUnits)  = max(currentTop + takeFirstAbs, ceil(currentTop * (1 + takeFirstPct)))
validateNewBid(region, units)            : units >= minBid && units <= maxBid && Number.isInteger(units)
validateRaise(region, currentUnits, newTotalUnits) : newTotal - current >= raiseStep  → charge = newTotal - current
rankForAmount(boardKey, totalUnits, now) : 1 + count(score > total) (+ ties reached earlier)
```
"Take #1" is advisory: any valid amount is accepted; the rank is whatever the amount reaches at confirmation time.

### 5.4 Claim preview (`preview.ts`)
`previewClaim({region, identityKey?, amountUnits, categorySlug?, city?})` → current totals for that identity, resulting rank on all-time / today / category / city, `minToTakeFirst` for each, and charge (difference if raising). Served by `GET /api/claim-preview`, Redis-backed, < 50 ms.

---

## 6. Listing intake (`src/server/listings`)

### 6.1 Identity normalization (`identity.ts`)
1. Trim; if it starts with `@` or is an X/IG/LinkedIn profile URL → social identity (`x:handle` lowercase).
2. Else parse URL (add `https://` if missing); reject non-http(s), IP literals, `localhost`, private ranges.
3. **Resolve shorteners** (bit.ly, t.co, tinyurl, lnkd.in, goo.gl, rebrand.ly, …): server-side `HEAD`/`GET` with redirect follow, max 5 hops, 3 s timeout, **SSRF guard** (resolve DNS, block private/link-local IPs on every hop).
4. Lowercase host, strip `www.`, drop query + fragment + trailing slash.
5. Platform keys: `apps.apple.com/*/id123` → `ios:123`; `play.google.com/...?id=pkg` → `android:pkg`; `github.com/o/r` → `gh:o/r`.
6. Multi-tenant hosts (`*.vercel.app`, `*.netlify.app`, `*.pages.dev`, `*.notion.site`, `*.substack.com`, `*.framer.website`, `*.webflow.io`, `*.github.io`) key by full subdomain.
7. Else key `web:<host>` (+ first path segment only for known path-hosts like `substack.com/@x`).
8. Blocklist: chat/invite hosts (t.me, wa.me, chat.whatsapp.com, discord.gg, m.me, signal.group…), `banned_hosts`, adult TLD/keywords.

### 6.2 Metadata (`metadata.ts`)
Fetch HTML (SSRF-guarded, 4 s timeout, 1 MB cap, our own UA) → `og:title`/`<title>`, `og:description`/`meta description`, `og:image`, icons (`apple-touch-icon` > `icon` > `/favicon.ico`) → logo copied to R2 (sized 128/256 WebP). X/IG handles: avatar via unavatar.io (cached to R2) and display name when available. Cache 7 days; refreshed weekly by cron.

### 6.3 Moderation (`moderation.ts`)
1. Blocklist + Safe Browsing lookup → hard reject.
2. Claude Haiku classifier on title/description/visible text sample → JSON `{category, cleanTagline, risk: "ok"|"review"|"reject", reasons[]}` (prompt + schema in `src/server/ai/classify.ts`; temperature 0; timeout 5 s; on failure → `review`).
3. `ok` → listing becomes `live` on payment; `review` → payment still accepted, listing `live` but appears in admin queue; `reject` → no checkout is created (error shown).

---

## 7. Payments (`src/server/payments`)

### 7.1 Provider interface
```ts
interface PaymentProvider {
  createCheckout(input: { paymentId: string; region: RegionCode; amountMinor: bigint; currency: "USD"|"INR";
                          email: string; productName: string; returnUrl: string }): Promise<{ checkoutId: string; url: string }>;
  verifyAndParseWebhook(rawBody: string, headers: Headers): Promise<ProviderEvent>;   // throws on bad signature
  refund(providerPaymentId: string, amountMinor?: bigint, reason?: string): Promise<void>;
}
type ProviderEvent =
  | { type: "payment.succeeded"; providerPaymentId: string; checkoutId?: string; metadata: Record<string,string>; amountMinor: bigint; currency: string }
  | { type: "payment.failed" | "refund.succeeded" | "dispute.opened" | "dispute.won" | "dispute.lost"; ... };
```

### 7.2 Dodo Payments setup
- Two **pay-what-you-want** one-time products: "TopSpot rank — USD" and "TopSpot rank — INR" (min price = region minimum; INR enables UPI/RuPay automatically for Indian customers).
- `client.checkoutSessions.create({ product_cart: [{ product_id, quantity: 1, amount: amountMinor }], customer: { email }, return_url: ${APP_URL}/success?pid=${paymentId}, metadata: { paymentId, region } })`.
- Store `checkout_id`; redirect browser to `checkout_url`. Only allow redirects to the Dodo checkout host (allow-list check, like puremoney does for Stripe).
- Webhooks: `POST /api/webhooks/dodo`, verified with the **Standard Webhooks** headers (`webhook-id`, `webhook-timestamp`, `webhook-signature`) using `DODO_PAYMENTS_WEBHOOK_KEY` against the **raw body**. Subscribe to `payment.succeeded`, `payment.failed`, `refund.succeeded`, `dispute.*`.
- ⚠️ To verify during integration: that checkout-session `metadata` is echoed on the payment webhook. Fallback: look up our payment by `provider_checkout_id`.
- Test mode (`environment: "test_mode"`) for local + preview deployments.

### 7.3 Applying a payment (`apply-payment.ts`) — the most important function
```
POST /api/webhooks/dodo
 1. verify signature (400 on failure)
 2. INSERT webhook_events(id = webhook-id) ON CONFLICT DO NOTHING → if 0 rows: already processed → 200
 3. switch(event.type)
    payment.succeeded:
      BEGIN
        SELECT pg_advisory_xact_lock(hashtext(region))          -- serialize per region: simple, correct, low volume
        payment := SELECT … FOR UPDATE WHERE id = metadata.paymentId (or by checkout id)
        if payment.status = 'succeeded' → COMMIT, return           -- idempotent
        assert amount/currency match what we created               -- else flag + alert admin
        beforeRanks := top ranks for affected board keys (all, today, cat, city)
        UPDATE payments SET status='succeeded', provider_payment_id, succeeded_at=now(), ledger_ref
        UPSERT listing_region_totals (total += amount, reached_at = now(), times_raised += kind<>'new')
        UPDATE listings SET status='live' WHERE status='pending'
        afterRanks := recompute for affected board keys
        INSERT rank_snapshots for changed ranks
        INSERT events (claim|raise, took_first, lost_first for displaced #1)
        update first_place bookkeeping (count, seconds held for the dethroned)
      COMMIT
      after commit (Inngest event "payment/applied"):
        - ZADD Redis boards, refresh lst:{id} card cache
        - publish SSE message on channel `region:{code}`
        - revalidateTag('board:{key}'), revalidateTag('listing:{id}')
        - send receipt email
        - alerts.detect(beforeRanks, afterRanks) → fan-out
    payment.failed  → status 'failed'
    refund.succeeded → status 'refunded', subtract from totals (same lock), re-rank, audit_log
    dispute.opened  → status 'disputed', exclude from totals, admin notification
 4. UPDATE webhook_events SET processed_at; return 200 (errors → 500 so the provider retries)
```
- **Reconciliation cron** (hourly): list provider payments for the last 48 h and compare with ledger; any `succeeded` missing locally is re-applied; mismatches alert admins.
- **Expiry cron**: `created` payments older than 2 h → `expired`; their `pending` listings with no successful payments are deleted after 7 days.

### 7.4 Refunds
Admin action → `provider.refund()` → wait for `refund.succeeded` webhook to change totals (never adjust totals optimistically).

---

## 8. Alerts (`src/server/alerts`)

- `detect(before, after)`: for each board key, for each listing whose rank worsened, match against its subscriptions' rules: `lostFirst`, `leftTop: N`, `todayCrownLost`. Default subscription (created at checkout with the buyer's email): `{lostFirst: true, leftTop: 3, todayCrownLost: true}`.
- Throttle: max 1 alert per listing per board key per 15 min (Redis `SET NX EX`).
- **Retake link**: `/claim?l={listingId}&b={boardKey}&t=1&exp={unix}&sig={hmac}` — HMAC-SHA256 with `RETAKE_LINK_SECRET`, valid 72 h. The claim page recomputes the live amount needed (never trusts the link's amount).
- Channels: email (Resend) in MVP; WhatsApp Cloud API template message + Telegram bot in P1; webhook (POST JSON, signed) in P1.
- Unsubscribe link in every alert (one click, signed).

---

## 9. Click tracking (`/go/[slug]`)
1. Route handler (Edge/Node) → lookup listing (cache).
2. Bot filter (known bot UAs, Vercel bot header, no-JS prefetch) → still redirect but `is_bot = true`.
3. Rate-limit per `ip_hash + listing` (1 counted click / 30 min).
4. Async insert (Inngest/`waitUntil`) into `clicks`; `INCR` Redis counter `clk:{listingId}:{day}`.
5. `302` to `url` + `utm_source=topspot&utm_medium=leaderboard&utm_campaign={region}`.
6. Board links render `<a href="/go/acme-com?b=in:all" rel="sponsored noopener" target="_blank">`.
- Nightly rollup into `clicks_daily`; CPC = total paid ÷ non-bot clicks.

---

## 10. Realtime
- `GET /api/stream?region=in` — SSE (`text/event-stream`), 25 s heartbeat, closes after 5 min (client auto-reconnects).
- Source: Redis pub/sub channel `region:{code}` (Upstash REST subscribe) — fallback: client polls `/api/stats` + board JSON every 10 s when SSE fails.
- Message types: `rank_update` (board key + changed rows), `event` (activity feed item), `stats` (visitors online, total raised).
- "Visitors online" = Redis HyperLogLog/ZSET of session ids with 60 s expiry, updated by a lightweight `POST /api/ping` every 30 s.

---

## 11. API surface

### 11.1 Server Actions (POST, CSRF-protected by Next.js)
| Action | Input (Zod) | Output | Notes |
|---|---|---|---|
| `resolveListing` | `{input: string, region}` | `{identityKey, kind, title, tagline, logoUrl, suggestedCategory, existing?: {slug, totals}}` or error | Used while typing (debounced 500 ms) |
| `startClaim` | `{input, region, amountUnits:int, categorySlug, city?, email, termsAccepted: literal(true), retakeSig?}` | `{checkoutUrl}` | Rate-limited 5/min/IP; runs identity → metadata → moderation → rules → payment row → provider checkout |
| `updateListing` | `{listingId, tagline?, logo?, categorySlug?, city?}` | `{ok}` | Owner only |
| `updateAlerts` | `{listingId, rules, channels}` | `{ok}` | Owner only |
| `reportListing` | `{listingId, reason, details?}` | `{ok}` | Rate-limited |
| `admin.*` | hide, reject, refund, banHost, setRegionSettings, editCategory | — | Admin + 2FA, audit-logged |

### 11.2 Route handlers
| Route | Purpose | Cache |
|---|---|---|
| `GET /api/claim-preview?region&identity&amount&category&city` | rank preview (§5.4) | no-store |
| `GET /api/favicon?domain=` | favicon proxy for live input | 1 day |
| `GET /api/stats?region=` | `{raisedMinor, listings, topBidMinor, online, visitors24h}` | 10 s |
| `GET /api/stream?region=` | SSE | — |
| `POST /api/ping` | presence | — |
| `POST /api/webhooks/dodo` | payments | — |
| `GET /api/cron/{close-day, rebuild-cache, reconcile, expire-payments, refresh-metadata, rollup-clicks, weekly-report}` | Vercel Cron, `Authorization: Bearer CRON_SECRET` | — |
| `GET /go/[slug]` | click redirect | — |
| `GET /badge/[slug].svg?region=` | live rank badge | 5 min |
| `GET /llms.txt`, `/sitemap.xml`, `/robots.txt` | SEO | 1 h |
| `GET /api/v1/boards/:key`, `/api/v1/listings/:slug` | public read API (P1) | 30 s |

### 11.3 Payment status polling
`/success?pid=` server-renders the payment; client polls `GET /api/payments/{pid}/status` (returns only `status`, `rank`, `boardKey` — no PII) every 1.5 s up to 60 s, then shows "We'll email you when it's confirmed".

---

## 12. Scheduled jobs (Vercel Cron → Inngest functions)

| Job | Schedule | Work |
|---|---|---|
| `close-day:global` | 00:00 UTC | freeze `global:today:{yesterday}` → `rank_snapshots(final)`, `events(day_closed)`, winner social post (P1), daily digest |
| `close-day:in` | 18:30 UTC (= 00:00 IST) | same for India |
| `rebuild-cache` | 03:00 UTC | rebuild Redis ZSETs from Postgres |
| `reconcile` | hourly | provider vs ledger (§7.3) |
| `expire-payments` | every 15 min | expire stale `created` payments |
| `refresh-metadata` | daily, batch 200 | refetch titles/logos older than 7 days |
| `rollup-clicks` | 00:15 UTC | `clicks` → `clicks_daily` |
| `weekly-report` | Mon 04:30 UTC | owner email: clicks, CPC, rank changes |
| `first-place-tick` | every 5 min | accumulate `first_place_seconds` for current #1s |

---

## 13. Security & abuse

| Threat | Control |
|---|---|
| Forged payment / client tampering | Ranks and amounts only change via verified webhook; server recomputes amounts; checkout URL host allow-list |
| Webhook replay / duplicates | `webhook_events` PK on `webhook-id`; payment row lock; idempotent status checks |
| Race between concurrent payments | per-region advisory lock in the apply transaction |
| SSRF via URL fetch / shortener resolution | DNS resolve + private-IP block on every hop, timeouts, size caps, no credentials |
| XSS via titles/taglines | React escaping, length limits, strip control chars/zero-width, no HTML stored |
| Open redirect via `/go` | only redirects to the stored listing URL |
| Spam submissions / card testing | Upstash rate limits, Vercel BotID on claim page, provider 3DS/risk, minimum bid |
| Account takeover | magic-link tokens 15 min single-use; admin TOTP 2FA; session rotation |
| Retake link abuse | HMAC signed, expiring, recomputes live price |
| Data privacy | emails never public; `ip_hash` = salted SHA-256; DPDP/GDPR export & delete endpoints for owners |
| Secrets | Vercel encrypted env; separate test/live Dodo keys; least-privilege DB role for app |

Security headers: CSP (self + Dodo checkout + analytics), HSTS, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`.

---

## 14. SEO implementation
- ISR with tag revalidation (`board:{key}`, `listing:{id}`); `generateMetadata` for every route; canonical URLs; `hreflang` (`en-IN` for `/in`, `en` for `/global`).
- JSON-LD: `WebSite` + `SearchAction` (home), `ItemList` (boards), `Organization`/`Product` + `FAQPage` (listing pages), `Dataset` (ledger).
- `opengraph-image.tsx` per board/listing/success (rank + logo + amount).
- `llms.txt`: rules + top 50 per region + links; regenerated hourly.
- Sitemap index split by type (boards, listings, days), max 50k URLs each.

---

## 15. Performance budget
| Item | Budget |
|---|---|
| Board page (cached) TTFB | < 200 ms |
| LCP (4G, mid Android) | < 1.5 s |
| JS on board page | < 120 kB gzipped |
| claim-preview p95 | < 80 ms |
| webhook → board visible | < 3 s p95 |
| Load test | 50k concurrent viewers, 20 payments/s burst |

---

## 16. Environment variables (`.env.example`)
```
APP_URL=
DATABASE_URL=                      # Neon pooled
DATABASE_URL_UNPOOLED=             # migrations
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=
BETTER_AUTH_SECRET=
BETTER_AUTH_URL=
RESEND_API_KEY=
EMAIL_FROM=
DODO_PAYMENTS_API_KEY=
DODO_PAYMENTS_WEBHOOK_KEY=
DODO_PAYMENTS_ENV=test_mode        # live_mode in production
DODO_PRODUCT_USD=
DODO_PRODUCT_INR=
ANTHROPIC_API_KEY=
GOOGLE_WEB_RISK_KEY=
R2_ACCOUNT_ID=  R2_ACCESS_KEY_ID=  R2_SECRET_ACCESS_KEY=  R2_BUCKET=  R2_PUBLIC_URL=
INNGEST_EVENT_KEY=  INNGEST_SIGNING_KEY=
CRON_SECRET=
RETAKE_LINK_SECRET=
IP_HASH_SALT=
LEDGER_REF_SECRET=
SENTRY_DSN=
NEXT_PUBLIC_ANALYTICS_ID=
```

---

## 17. Testing strategy

| Layer | What | Tool |
|---|---|---|
| Unit | `rules.ts` (min bid, raise diff, take-#1 %, ties, max), window boundaries in UTC/IST incl. midnight edges, identity normalization (100+ URL cases), retake-link signing, money formatting (₹ lakh/crore grouping) | Vitest |
| Integration | `apply-payment` against a real Postgres (Neon branch / Docker): idempotency (same webhook ×3), concurrent payments on same board, refund & dispute paths, alert detection | Vitest + testcontainers |
| Contract | Dodo webhook fixtures signed with a test key; invalid signature → 400 | Vitest |
| E2E | visitor sees board → claim → Dodo **test-mode** checkout → webhook → rank on board → outbid by second buyer → alert email (captured) → retake link | Playwright |
| Load | board pages + claim-preview + webhook burst | k6 |
| Gates | `typecheck`, `lint`, `test` must pass (enforced by `.claude/hooks/task-gate.mjs` for agent teams and by CI) | |

---

## 18. Deployment & environments
| Env | URL | Payments | DB |
|---|---|---|---|
| Local | `localhost:3000` | Dodo test mode, webhooks via tunnel (cloudflared, already installed) | Neon dev branch |
| Preview | Vercel preview per PR | test mode | Neon branch per PR |
| Production | apex domain | live mode | Neon main (PITR 7 days) |

Release: PR → CI green → preview e2e → merge to `main` → Vercel production deploy → migration step (`drizzle-kit migrate`) runs before traffic switch. Rollback = Vercel instant rollback (migrations are additive/backward-compatible).

---

## 19. Observability
- Sentry (errors + performance) with `paymentId`/`listingId` tags (no emails).
- Structured logs for every webhook (`webhook_id`, type, latency, result).
- Admin dashboard tiles: revenue today per region, payments pending > 5 min, failed webhooks, reconcile mismatches, alert send failures.
- Alerts to the team (email/Slack): webhook failure rate > 2%, reconcile mismatch, 5xx spike, checkout conversion drop.

---

## 20. Build order (maps to `agent-teams/prompts/01-mvp-build-team.md`)
1. Scaffold, env, DB schema + migrations + seed (categories, cities, region settings).
2. `rules.ts` + windows + identity normalization with tests.
3. Payment provider (Dodo) + `startClaim` + webhook + `apply-payment` + reconcile.
4. Board pages, listing pages, claim UI with preview, success page.
5. Redis cache + SSE + activity feed + counters.
6. Alerts + retake links + owner dashboard (magic link).
7. Clicks + badge + ledger + SEO surfaces.
8. Admin console + moderation + legal pages.
9. E2E, load test, security review (`agent-teams/prompts/02-review-team.md`), launch checklist.
