# 03 — Product Spec: what we build and why it's different

_Status: **DRAFT for team decision** — nothing is built yet. Working name below is `TopSpot` (placeholder; pick a real brand + domain before build). Items marked **[DECIDE]** need a call from the team._

---

## 1. The honest starting point

From `01-reverse-engineering.md` and `02-competitor-landscape.md`:

- The idea is **proven**: outbid.lol did ~$270k in ~3 months from a side project.
- The moment is **fading**: outbid.lol now does ≈$10/day and ≈214 visitors/day. 230+ clones exist; nearly all earned < $2k.
- The money came from **one viral spike + a few big buyers** ($10k–$17k each) who used the board as a stunt and posted ROI threads.
- Nobody built a **retention loop** (outbid alerts, owner dashboards, recurring formats) or served **non-US markets** (local currency, UPI) — only **2 of 518** boards take INR/UPI.
- 518 boards exist; the **median clone has made $20.94**. The ones that made real money after outbid tied the bid to a **story, audience or object** (hyrox.marclou.com ~$112k, lamborghini.lol $25k, brandmymac.com ~$9.7k) or to a **language/region** (premierdelaclasse.lol, French, claims €83k).

**So: launching clone #231 with the same rules is the weakest option.** We should launch a board that is (a) better for buyers, (b) has recurring reasons to pay, and (c) has a distribution story of its own.

---

## 2. Positioning options [DECIDE]

| Option | What it is | Upside | Risk |
|---|---|---|---|
| **A. Better global board** | outbid-style board + everything outbid lacks (alerts, dashboards, analytics, formats) | Fastest to build (2–4 weeks), clear story "the board that tells you your ROI" | Must still win attention in a crowded, cooling niche |
| **B. India-first / regional boards** | Same engine, INR pricing, **UPI** + cards, city boards (Jaipur, Bengaluru, Mumbai…), Indian startup/D2C/creator categories | Under-served market, cheap entry prices (₹99) feel accessible, local press angle ("India's pay-to-rank board"), jaipur.lol shows demand exists | Lower ticket sizes; needs local marketing |
| **C. Board-as-a-Service platform** | Anyone (newsletter, community, directory, event, college fest) spins up **their own** bid board on a subdomain/custom domain in 2 minutes; we take a % fee | 230+ people already built boards by hand — they're the market; recurring platform revenue; every board markets us ("Powered by TopSpot") | More product surface (multi-tenant, payouts/Connect, abuse) |

**Recommendation:** build the engine **multi-tenant from day one** (cheap to do now, expensive to retrofit), **launch Option A + B as our own flagship board(s)**, then open **Option C** in Phase 3 once the flagship proves the engine. This document specifies A+B in detail and C at a high level.

---

## 3. Core concepts

| Term | Meaning |
|---|---|
| **Board** | A ranked list. Has a *scope* (global / category / city / event) and a *window* (all-time / today / week / season / custom). |
| **Listing** | One product website, app-store link, or X/Instagram/LinkedIn handle, identified by a normalized **identity key** (`web:example.com`, `x:handle`, `ios:id123`). One listing can appear on many boards. |
| **Bid / Payment** | An immutable ledger row (amount in minor units + currency + FX-normalized USD cents). A listing's score on a board = SUM of its payments inside that board's window. |
| **Claim** | The act of paying to reach a target rank. |
| **Seat** | A rank position (#1, #2…). "Throne" = #1. |

---

## 4. Feature list

### 4.1 MVP (must have at launch) — parity with the best of the market

**Board & ranking**
- All-time board (cumulative spend, never expires), **Today** board (UTC or IST — [DECIDE], we suggest the market's local midnight), Daily archive.
- Categories (~25, AI-assisted auto-categorization on submit, editable by owner).
- Ranking rules (defaults, all admin-configurable per board):
  - Min new listing: **$5 / ₹199** [DECIDE]; whole-unit steps.
  - Take #1: **≥ current #1 + max($5, 5%)** — % rule keeps late #1 battles meaningful. [DECIDE]
  - Raise: pay only the difference; ≥ +1 unit.
  - Ties: earlier payment wins.
  - Rank assigned on confirmed payment (webhook), never on checkout start.
- **Live claim preview**: "₹2,500 puts you #3 today, #41 all-time, #1 in SEO".

**Submit & checkout flow** (single screen, < 30 s)
1. Paste URL or @handle → favicon, title, description, OG image auto-fetched; shorteners resolved; query params stripped.
2. Pick category (AI pre-selects).
3. Choose amount with −/+ stepper and quick chips (+₹100, +$5, "Take #1").
4. Email (for receipt + alerts) + Terms checkbox.
5. Hosted checkout → back to `/success` with a share card.

**Listing page** `/p/[slug]` (SEO + share)
- Logo, title, tagline, link (rel=`sponsored`), category, ranks on every board ("#3 of 412 in AI Agents"), total spend, clicks, **CPC**, times raised, **time held at #1**, FAQ block ("How much to outrank X?"), JSON-LD, dynamic OG image.

**Social proof & SEO**
- Live counters: revenue, visitors online, listings, top bid.
- Activity feed ("X raised to #4 · 3 min ago").
- `/about` with stats + buyer testimonials.
- sitemap.xml, robots, `llms.txt` (live top-50), JSON-LD, dynamic OG images for every page.

**Trust & safety**
- Banned: chat/invite links, adult, gambling, scams, malware (Google Safe Browsing check), hate.
- Admin can hide/unlist; policy-based **refund-on-removal** for our own mistakes (we differ from "no refunds ever").
- Rate limits + bot protection on submit/checkout; Terms acceptance logged.

**Admin**
- Listings (approve/hide/edit/category), payments ledger, refunds, board config (min bid, increments, window), banned domains, feature flags, manual "pending" payment confirmation (for bank/UPI edge cases).

### 4.2 Our differentiators (what nobody else does well)

| # | Feature | Why it matters | Phase |
|---|---|---|---|
| D1 | **Outbid alerts** — instant email (+ optional WhatsApp/Telegram/X DM/webhook) "You lost #1 to X. Retake for ₹Y" with a **one-click re-raise link** (pre-filled checkout) | Turns one-time buyers into repeat buyers — the retention loop outbid never built. This is the #1 revenue lever. | MVP |
| D2 | **Owner dashboard** (magic-link login, no password) — clicks over time, rank history chart, CPC, referrers, rank-drop alerts settings, edit tagline/logo/category | Buyers can prove ROI → spend more; self-serve edits remove founder DMs | MVP |
| D3 | **ROI transparency** on every row: clicks, CTR, CPC, "held #1 for 3d 4h" | Turns "bragging" into "advertising"; attracts rational buyers | MVP |
| D4 | **Local money**: INR pricing + **UPI**, cards, net-banking, plus USD for global; prices shown in viewer's currency | Nobody serves India; UPI is the default way Indians pay | MVP (B) |
| D5 | **Formats beyond all-time** — Weekly crown, **"King of the Hill" 24h seat** (#1 resets every 24h; highest bid in the window wins tomorrow's throne), seasonal boards (Diwali sale, Black Friday, Product Hunt launch day) | Gives small budgets regular shots at #1 → steady daily revenue instead of one spike | Phase 2 |
| D6 | **Embeddable live rank badge** (`<img src=/badge/[slug].svg>` "#3 on TopSpot") + "Featured on" widgets | Backlinks + free distribution from every buyer's site | MVP |
| D7 | **Auto social posts** — bot posts to X/LinkedIn/Telegram channel when #1 changes, daily winners, weekly recap image | Every bid becomes content → virality without paid ads | Phase 2 |
| D8 | **Verified badge** — DNS TXT / meta tag / X bio verification of ownership | Trust for viewers; stops people listing competitors' domains | Phase 2 |
| D9 | **Rivalries & bid wars page** — head-to-head history when two listings trade #1 | Drama = attention = more bids | Phase 2 |
| D10 | **Public API + RSS + `llms.txt`** | AI search engines and aggregators (dotlol, bidfeed) cite us | Phase 2 |
| D11 | **Referral / affiliate** — 10% credit for referring a buyer | Growth loop among indie hackers | Phase 3 |
| D12 | **Board-as-a-Service** — create your own board (subdomain/custom domain, own categories, own pricing), payouts via Stripe Connect / Razorpay Route / Dodo; we take 10% | Turns competitors into customers | Phase 3 |
| D14 | **Verified public ledger** — every bid shown with date, amount and a provider-payment reference hash; revenue counter computed from it | The category's numbers are unreliable (`02 §0`); a provably honest board gets cited by aggregators and press | MVP |
| D15 | **"₹X to overtake" chaser on every row** + "defended #1 N times" (seen on premierdelaclasse.lol, the best regional board) | Shows each viewer the exact price of action → more claims | MVP |
| D16 | **Value for the outbid bidder** — permanent hall of fame (every past #1 with dates), downloadable certificate, owner number | Losing a bid still leaves something to share → less regret, more bidders | Phase 2 |
| D17 | **Premium scarce inventory** next to the open board — banner slots between rows (monthly subscription, like takefirst.lol), "protected rank" windows (can't be passed for 7–30 days), seasonal header takeover | Recurring revenue that doesn't depend on bid wars | Phase 2 |
| D18 | **Free listing for a public post** (X/LinkedIn post mentioning us → listed at ₹0 below paid rows) | Cheapest acquisition channel used by outbig.bid / biddir; fills the board at launch | MVP |
| D19 | **Story/object drops** — limited, time-boxed "bid for X" events (e.g. our team's laptop stickers, a sponsored stall at a startup event, a creator's video shout-out) with refund-if-goal-not-met | The only boards that made real money after outbid tied bids to a story/object (`02 §0`) | Phase 2 |
| D13 | **Crypto rail** (USDC on Solana/Base via a gateway) | Crypto audience is a big segment of buyers (orynth, etc.) | Phase 3 [DECIDE — legal/tax review needed in India] |

### 4.3 Explicitly NOT doing (at least at first)
- Pixel grids / million-dollar-homepage style (different product, heavy UI).
- Physical billboards as a core product (but see D19 for one-off object drops).
- Bid decay / Harberger taxes — evict.site (1 of 400 plots sold) and rankwars.lol (empty board) show complex mechanics kill conversion.
- Competing on the lowest price — lowestbid.lol made $6 total.
- Selling "dofollow DR backlinks" — violates Google's link-spam policy; we use `rel=sponsored`.
- User-generated reviews/upvotes (we are a paid board, not Product Hunt).

---

## 5. Pricing & monetization model

| Revenue line | Detail |
|---|---|
| Bids (main) | 100% of bid amount is revenue (minus payment fees ~2–4%, MoR fee if used). |
| Highlight add-ons (Phase 2) | Animated border / "NEW" tag / pinned in category for 24h — small fixed prices (₹99–₹499 / $2–$10). |
| Seasonal takeovers (Phase 2) | Sponsor the whole board header for a day (fixed-price auction). |
| Platform fee (Phase 3) | 10% of bids on hosted third-party boards. |

Illustrative unit economics (Option A+B, conservative, after launch spike): 30 paying bids/day × ₹600 avg ≈ ₹18k/day ≈ ₹5.4L/month. Spike week could be 10–50×. Infra cost at this scale: < $100/month.

---

## 6. User journeys

1. **First-time buyer (mobile, from X/WhatsApp link):** lands on board → sees "Take #1 for ₹2,600" → taps → pastes URL → preview shows logo + "puts you #1 today" → UPI → success page with share card + "We'll alert you if someone outbids you" → shares on X/WhatsApp.
2. **Outbid buyer:** gets email/WhatsApp "You lost #1 today to Acme. Retake for ₹2,750" → one tap → pre-filled checkout → paid in 20 s.
3. **Owner:** magic link → dashboard → sees 412 clicks this week, CPC ₹6 → raises to stay top-3 → embeds badge on own site.
4. **Visitor:** browses categories → clicks listings (tracked) → maybe lists their own product (CTA on every listing page: "List yours from ₹199").
5. **Admin:** reviews flagged listings, handles refunds, configures seasonal board.

---

## 7. Success metrics
- North star: **bid revenue / week**.
- Repeat-buyer rate (target > 30% — the alert loop is meant to move this).
- Outbid-alert → re-raise conversion (target > 10%).
- Paid listings, avg bid, #1 turnover count / week, clicks delivered to listings (we must deliver value), share-card shares.

---

## 8. Open questions for the team [DECIDE]
1. Option A only, A+B, or A+B with C later? (recommendation: A+B, engine multi-tenant)
2. Brand + domain (a `.lol` name rides the meme; a neutral `.com/.in` reads more trustworthy for Indian SMBs — or one of each).
3. Timezone for "Today" (UTC like outbid, or IST for an India board).
4. Min bid and "take #1" increment.
5. Refund policy (we propose: no refunds for being outbid; full refund if *we* remove a listing that didn't break rules, or a payment lands for a listing that's rejected in review).
6. Payment providers (see `04-architecture.md §6`) — depends on the legal entity (India Pvt Ltd/LLP vs. foreign entity).
7. Crypto: yes/no.
