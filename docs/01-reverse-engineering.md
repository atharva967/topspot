# 01 — Reverse Engineering: outbid.lol, puremoney.lol, dotlol.lol

_Researched 30 Nov 2026. Sources: live pages, HTTP headers, public JS bundles, public JSON endpoints, robots/sitemap/llms.txt, Rules/FAQ/Terms pages. Nothing was purchased or submitted. "Observed" = seen directly. "Inferred" = our best reading of the evidence._

---

## TL;DR

| | **outbid.lol** (the original) | **puremoney.lol** (small clone) | **dotlol.lol** (directory of clones) |
|---|---|---|---|
| Launched | 19 Aug 2026, 11:08 PM | ~Sep 2026 | ~Sep 2026 |
| Founder | Jonathan Wilke (DE), maker of supastarter.dev | "MarkZofMarkZ" (X) / fivetoclose.cloud | unknown (WordPress plugin `madein-lol`) |
| Revenue (public) | **$269,556** (from `/api/revenue`) | **$219** | n/a (self-reported "collected" totals of others) |
| Listings | **3,256** | 31 | 406 boards listed |
| Traffic | **1.71M visitors since launch**, 240k last 90 days, **214 last 24h** | tiny | 76k total |
| Top bid | $17,001 (see.io) | $28 | — |
| Min / increment | $10 min, +$1 to raise, **+$5 to take #1** | $1 first listing, **+$1 over the leader** | $1 |
| Ranking | Cumulative spend; All-time + Today + Daily archive + category boards | Bid amount; single board | Cumulative paid per board |
| Payments | **Dodo Payments** (merchant of record) | **Stripe Checkout + X Money + crypto (SOL/BTC/ETH)** | Stripe |
| Stack | **Next.js (App Router, RSC, Turbopack) on Vercel**, Tailwind, Redis | Custom Node(?) server behind **nginx**, plain HTML + vanilla JS | **WordPress** on **SiteGround**, Yoast SEO, Site Kit |
| Analytics | datafa.st (public share link) + Vemetric (public) | Google Analytics 4 + isyourtrafficreal.com + launchdock.cloud affiliate pixel | Google Site Kit (GA) |

**Key strategic finding:** the pay-to-rank wave was a viral moment (Aug–Oct 2026). outbid.lol earned ~$270k, mostly in the first weeks (the top 10 ranks were all bought "2–3 months ago"). Today it does **~$10/day revenue and ~214 visitors/day**. 230+ copycats launched; most made < $1k. **A pure clone launched now enters a saturated, cooling market.** Our edge must come from distribution and a meaningfully different product (see `03-product-spec.md`).

---

## 1. outbid.lol — the original

### 1.1 Concept
"No ads, no API keys, no revenue sharing. Just claim #1." A public product leaderboard where **rank is what you pay — nothing else.** Pitched as "take #1 when this site goes viral." It worked: buyers posted ROI threads on X (CrowdReply: $12.7k spend → 6,550 clicks, 1,800 signups; MakerThrive: $42 → claimed 64k visitors; Outrank: $12k → 53 extra trials), which fed more virality.

### 1.2 Rules (observed, `/rules`, `/faq`)
- **List:** a product website **or an X @handle**. One listing per normalized URL/handle ("identity key", e.g. `website:see.io`).
- **Price:** whole USD, **$10 min, $999,999 max**, $1 steps.
- **Taking #1:** must pay **≥ $5 more** than current #1. Paying less still lists you at whatever rank the amount buys.
- **Ties:** equal amounts → older listing ranks higher.
- **Raising:** re-enter the same URL/handle; new total must be ≥ $1 above current; **checkout charges only the difference**. Others cannot take your spot by paying the difference — they pay their own full total.
- **Rank is assigned when payment is confirmed** (webhook), not when checkout starts — if someone outbids you mid-checkout, you still land, just lower.
- **Boards (one payment counts on all):**
  - **All-time** – cumulative spend, never expires (main board).
  - **Today** – spend since 00:00 UTC; resets daily. Today's #1 = +$5 over today's top.
  - **Daily** – archive; one frozen board per UTC day since 21 Aug 2026.
  - **Category boards** – ~32 categories, each with own All-time + Today. Existing listings were **auto-categorized by AI**.
  - **Seasonal boards** – e.g. "Black Friday Deals" (`/deals`).
- **URL hygiene:** query params stripped (no affiliate/UTM), link shorteners resolved to final URL, App Store/Play/GitHub keyed by path, chat/invite links (Telegram, WhatsApp, Discord…) banned, NSFW banned, **must show valid company details** (EU legal requirement — they're in Germany).
- **No refunds.** Terms checkbox required before checkout. 18+.

### 1.3 Pages / information architecture (observed)
| Route | Purpose |
|---|---|
| `/` | Hero "Claim #1 for $X" with −/+ stepper, URL/handle input with live favicon, category select, live "Places you #N today" preview; top-10 cards; sidebar with Deals + Today boards; "Latest activity" feed |
| `/today`, `/daily`, `/deals` | Time-window boards |
| `/categories`, `/category/[slug]` | Category index and boards |
| `/product/[domain]` | **SEO page per listing**: title, description, category rank "#1 of 174", overall rank "#1 of 3,256", clicks, times raised, FAQ block ("How do I outrank X?" → price) — very SEO/GEO-friendly |
| `/about` | Live stats (visitors, revenue, top rank, products, products added today, revenue today) + testimonial tweets — **social proof engine** |
| `/rules`, `/faq`, `/terms`, `/privacy`, `/impressum` | Legal/trust |
| `/success` | Post-checkout (disallowed in robots) |
| `/search`, `/newsletter` | Search + email capture (disallowed in robots) |
| `opengraph-image`, `twitter-image` | Dynamic OG images (Next.js `ImageResponse`) |

### 1.4 Public API endpoints (observed)
| Endpoint | Returns |
|---|---|
| `GET /api/revenue` | `{"revenueCents":26955651}` — powers the revenue counter |
| `GET /api/visitors` | `{liveVisitorCount, visitorsLast90Days, visitorsSinceLaunch, visitorsLast24Hours}` |
| `GET /api/favicon?domain=vercel.com` | Favicon proxy (so the input shows the logo as you type) |
| `GET /api/claim-context?board=all-time&identityKey=…&amountCents=…` | `{topAmountCents, topIdentityKey, allTimeTopAmountCents, boardStandingCents, allTimeStandingCents, claimRank, allTimeRank, todayRank, dealsRank, categoryRank, placementCategorySlug, categoryTopOtherCents}` — **live "what rank will this amount buy me" preview, per board** |
| Checkout | Next.js **Server Actions** (no `/api/checkout` route visible) → Dodo Payments hosted checkout → webhook confirms → rank assigned |

Money is stored **in integer cents**; rank queries are per-board; identity keys are namespaced (`website:`, presumably `x:`).

### 1.5 Tech stack (evidence)
| Layer | Choice | Evidence |
|---|---|---|
| Framework | **Next.js App Router, React Server Components, Turbopack build** | `/_next/static/immutable/chunks/turbopack-*.js`, `self.__next_f.push` RSC payloads, `?_rsc=` prefetches |
| Hosting | **Vercel** (Mumbai edge seen) + **Vercel Firewall bot challenge** | `Server: Vercel`, `X-Vercel-Mitigated: challenge` on curl |
| Styling | **Tailwind CSS**, light/dark theme (`next-themes` script), `@bprogress` top loader, custom webfonts via `next/font` | class names `mx-auto flex w-full max-w-5xl`, `bprogress` CSS |
| Data | Postgres (inferred — supastarter defaults to Prisma/Drizzle + Postgres) + **Redis** (string "Redis" in client bundle; likely Upstash for live counters/caching) | bundle grep |
| Payments | **Dodo Payments** (Merchant of Record → handles global VAT/sales tax, payouts to a German sole trader) | Terms: "Checkout is processed by Dodo Payments" |
| Analytics | **datafa.st** (public share link in header) — previously **Vemetric** ("had to switch my analytics provider" after traffic broke it) | header links |
| Boilerplate | Very likely **supastarter** (the founder's own Next.js SaaS starter) | footer link + author |
| SEO | JSON-LD `WebSite`, canonical, full OG/Twitter meta, `robots` index/follow, sitemap, per-listing pages | `<script type="application/ld+json">`, meta tags |
| Affiliate | Creem affiliate link in footer (monetizing the traffic) | footer |

### 1.6 Growth mechanics we should learn from
1. **Public revenue counter + live visitors** → FOMO and press ("$269k side project").
2. **ROI testimonials from buyers** → each big buyer markets the board for free (they want to justify the spend publicly).
3. **Per-listing SEO pages with FAQ** ("How do I outrank X? → $17,006") → long-tail search + AI-search citations, and listing owners share their page.
4. **"Claim #1 for $X" as the hero CTA** — one number, one button.
5. **Today board** → gives small budgets a daily shot at #1 (resets) — keeps revenue flowing after the all-time top gets too expensive.
6. **Live claim preview** ("Places you #1 today") → removes uncertainty before checkout.
7. **Click counts on every row** with `?utm_source=outbid` appended → advertisers see the traffic in their own analytics.
8. **Seasonal boards** (Black Friday) → reasons to come back.

### 1.7 Weaknesses / gaps
- Revenue collapsed after the wave (≈$10/day now) — **no retention loop**: no outbid alerts, no owner dashboard, no recurring reason to pay.
- $10 minimum + $17k #1 = huge gap; mid-board listings get little visibility (3,256 listings, only the top ~10 get real clicks).
- Category corrections require DMing the founder on X — no self-serve owner accounts.
- No refunds at all; no verification of ownership beyond Terms.
- English/USD only; no local payment methods (UPI, etc.).

---

## 2. puremoney.lol — a minimalist clone

### 2.1 Concept
"Public record of who paid for rank." A **ledger** framing: one board, a table of who paid what.

### 2.2 Rules (observed, `/how`, `/rules`)
- First listing **$1**. To take #1 pay **$1 more than the current leader**. Lower bids still list at their rank.
- **Time held at #1 counts up** (e.g. "held 86 days") — a nice status metric.
- Raise by re-entering the same site/handle; pay only the difference.
- Outbound links are **`rel="nofollow sponsored"`** (Google-compliant paid links).
- Each listing gets a crawlable page at `/l/[slug]` with rank, bid, outbound clicks, **CPC** (bid ÷ clicks), "claim this seat: $29".

### 2.3 Payments (observed in `/puremoney-app.js`)
Three rails, all through one endpoint `POST /api/outbid {input, amount, method?, coin?}`:
1. **Card → Stripe Checkout** (client verifies the returned URL starts with `https://checkout.stripe.com/` before redirecting). Return URL `?paid=1&session_id=…` → `GET /api/checkout/confirm?session_id=…`.
2. **X Money** → server returns `{handle, amount, note (e.g. PM-000123), steps, profileUrl}`; user sends money on X with the note; `POST /api/xmoney/confirm {ref, handle, email}` → **manual validation** ("Nothing is live yet… we email you").
3. **Crypto (SOL/BTC/ETH)** → server quotes exact coin amount + address + unique memo + wallet URI; `POST /api/crypto/confirm {ref}` → confirmation (on-chain watcher inferred).

Plus `POST /api/hello` (visit ping), `come-back.js` (cookie-based "welcome back / return visitor" nudges), and a **launchdock.cloud affiliate pixel** (`ldSale(amount)` on purchase) — i.e. they buy traffic from an affiliate network and track sales.

### 2.4 Tech stack (evidence)
| Layer | Choice | Evidence |
|---|---|---|
| Server | Custom app (Node inferred) behind **nginx**, server-rendered HTML, **no framework** on client | `Server: nginx`, inline CSS, vanilla `puremoney-app.js` |
| Security headers | `x-frame-options: DENY`, HSTS, `permissions-policy`, `cache-control: no-store` | headers |
| Design | Dark theme, **Bebas Neue + Barlow** (Google Fonts), amber "signal" accent | CSS vars |
| SEO | `llms.txt` with the full current board, sitemap with every `/l/` page, canonical, OG | files |
| Analytics / traffic | GA4, isyourtrafficreal.com (bot-traffic checker), launchdock affiliate pixel | scripts |

### 2.5 Takeaways
- **Good ideas:** CPC per listing, "held #1 for N days", `llms.txt` with live board, crypto + alternative rails, $1 entry.
- **Bad results:** 31 listings / $219 total — proves that **a clone without distribution earns nothing**, even with more payment options.

---

## 3. dotlol.lol — the directory of the clone wave

### 3.1 Concept
"The .lol internet, ranked." A **pay-to-rank directory of .lol sites**, mostly outbid clones. It is itself a bid board (first place from $1), with categories: Websites & products, AI tools & agents, X accounts, Ads & billboards, Crypto & tokens, Games & clips, Directories of bid sites, Regional & other currencies.

### 3.2 What it tells us about the market (observed on its board)
- **406 projects** listed; it credits **outoutbid.lol** (CC BY 4.0) for initial data, and lists **bidfeed.lol** — "the complete directory of outbid.lol and all **230+ copycat clone** leaderboards".
- Self-reported money "collected" by boards: outbid.lol $269.5k, biddir.lol $267k, lamborghini.lol $25k, lowestbid.lol $20k, warmap.lol $5.6k, outbids.lol ~$4.4k, topapp.lol $2.9k, 1012.lol $2.5k — then a long tail **under $2k**. ⚠️ **Several of these are wrong**: biddir.lol's live board has 24 listings and a $1 top bid (the $267k was scraped from outbid's row in its feed), and lowestbid.lol's own page shows $6 total volume. See `02-competitor-landscape.md §0`.
- Variants worth noting: Harberger-style "steal for 1.5×" (warmap.lol), **bid decay over time** (rankwars.lol), **24h clock on #1** (takefirst.lol), skyline visualization (outbuilt.lol), physical billboard (lamborghini.lol), capped boards (1012.lol), vertical boards (iOS apps, templates, newsletters, SEO agencies, AI models), **regional boards (jaipur.lol)**. Detailed in `02-competitor-landscape.md`.

### 3.3 Tech stack (evidence)
| Layer | Choice | Evidence |
|---|---|---|
| CMS | **WordPress** + custom plugin `madein-lol` (board logic, Inter font) | `wp-content/plugins/madein-lol` |
| Hosting | **SiteGround** (nginx, SG Optimizer combined CSS/JS, `SG-F-Cache`) | headers |
| SEO | **Yoast SEO** (also generates `llms.txt`), Google Site Kit | robots.txt, generator meta |
| Payments | **Stripe** — "A new project is created privately before checkout and published automatically only after Stripe confirms the payment" | homepage copy |

### 3.4 Takeaways
- Pattern to copy: **create listing in `pending` state → publish only on payment webhook.**
- A directory-of-boards proves there is demand **from board operators** (230+ people wanted their own bid board) — an opening for a **"create your own bid board" platform** (see product spec).

---

## 4. Common anatomy of a pay-to-rank site (what we must build at minimum)

1. **Identity normalization** — URL → canonical key (strip query/UTM, resolve shorteners, lowercase host, strip `www`, path-key for app stores/GitHub), X handle → `x:handle`.
2. **Metadata fetch** — title, description, favicon/logo, OG image from the URL (plus a favicon proxy for the live input preview).
3. **Pricing engine** — min bid, increment rules, "+N to take #1", raise-pays-difference, ties by time.
4. **Rank preview API** — given (board, identity, amount) → resulting rank on each board.
5. **Checkout** — hosted checkout (Stripe / Dodo / etc.), metadata carries `listingId + boardContext + amountCents`; listing is `pending` until webhook.
6. **Webhook ledger** — idempotent, append-only `payments` table; rank = SUM(amount) per listing per window; never trust the client.
7. **Boards** — all-time, today (UTC), daily archive, categories, seasonal.
8. **Click redirect** — `/go/[id]` counts clicks then 302s with `?utm_source=<brand>`; `rel="sponsored nofollow"`.
9. **SEO surfaces** — per-listing page, category pages, sitemap, JSON-LD, dynamic OG images, `llms.txt`.
10. **Social proof** — live revenue/visitor counters, activity feed, testimonials.
11. **Moderation** — banned link types, NSFW, company-details requirement, admin takedown.
12. **Legal** — Terms (no refunds, paid placement ≠ endorsement), Privacy, Rules, cookie consent, imprint where required.
