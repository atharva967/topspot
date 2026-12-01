# PRD — "Bid for a Top Spot" (working name: **TopSpot**)

| | |
|---|---|
| **Owner** | TechnoTribes |
| **Status** | Approved direction: **Global board + India board** · v1.0 · 30 Nov 2026 |
| **Related** | `techspec.md` (how we build it) · `appflow.md` (screens and flows) · `docs/01`–`05` (research) |
| **Working name** | "TopSpot" is a placeholder until brand + domain are chosen |

---

## 1. Summary

TopSpot is a public, pay-to-rank leaderboard for products, startups and creators. Anyone can list a website, app or social handle and **pay to claim a rank — the more you pay, the higher you sit**. It runs two boards from one platform:

- **🌍 Global board** — priced in **USD**, open to every product in the world, "Today" resets at 00:00 UTC.
- **🇮🇳 India board** — priced in **INR**, paid with **UPI**, RuPay and Indian cards, "Today" resets at 00:00 IST, with city boards (Bengaluru, Mumbai, Delhi NCR, Jaipur, Pune, Hyderabad…).

Unlike the 518 existing clones, TopSpot tells buyers **what their money did** (clicks, cost per click, rank history), **alerts them the moment they're outbid** with a one-click way to win the spot back, and gives Indian makers a board they can actually pay for.

---

## 2. Problem we are solving

### 2.1 For makers and businesses (buyers)
1. **Getting noticed is expensive and slow.** Launch sites (Product Hunt, directories) depend on upvotes, hunters, timing and luck. Paid ads (Google/Meta) are complex, costly per click, and invisible as a status signal.
2. **Existing pay-to-rank boards are a black box.** You pay, you get a row, and you never learn whether it brought you anything. Click numbers are tiny or hidden; nobody reports cost per click.
3. **You lose your spot silently.** On every current board, someone outbids you and you only find out days later — or never. There's no alert and no fast way to respond.
4. **Indian makers are left out.** Only **2 of 518** pay-to-rank boards accept INR/UPI. Many Indian founders don't have an international card, and USD prices ($10–$17,000) don't match local budgets.
5. **Trust is low.** Boards publish made-up revenue numbers, sell "dofollow backlinks" that break Google's rules, and have no moderation — so being listed next to scams hurts your brand.

### 2.2 For visitors (people browsing)
- They want a **fun, live, honest** place to discover new products — and to watch the "who will take #1" drama — without fake numbers or spam.

### 2.3 For us (business problem)
- The original (outbid.lol) proved the model (~$270k in ~3 months) but **revenue collapsed to ~$10/day** after the hype because there is **no reason to come back and pay again**. We need a board with **built-in repeat-purchase loops**, not a one-time spike.

---

## 3. Goals & non-goals

### Goals (first 90 days after launch)
| Goal | Target |
|---|---|
| Bid revenue | ₹10 lakh (~$12k) cumulative across both boards |
| Paying listings | 500+ |
| Repeat-buyer rate (paid ≥ 2 times) | ≥ 30% |
| Outbid-alert → re-bid conversion | ≥ 10% |
| Clicks delivered to listed products | 100,000+ |
| India share of paying listings | ≥ 40% |
| Uptime during launch spike | 99.9%, board updates < 3 s after payment |

### Non-goals (v1)
- Pixel grids, maps or physical billboards as the core product.
- Upvotes, reviews or editorial rankings — rank is **only** money paid.
- Complex mechanics (bid decay, rent/Harberger taxes) — shown by competitors to kill conversion.
- Crypto payments (re-evaluate in Phase 3 after legal review).
- Selling dofollow/SEO backlinks.
- Native mobile apps (the website is mobile-first).

---

## 4. Target audience

### 4.1 Primary personas

| Persona | Who | What they want | Typical spend |
|---|---|---|---|
| **P1 — Indie hacker / SaaS founder (Global)** | Solo founders and small teams on X, Indie Hackers, Product Hunt; already spends on launches and ads | Visibility, a talking point, signups; a public "we're #1" moment | $5 – $500, occasionally $1k+ as a stunt |
| **P2 — Indian startup & D2C founder (India)** | Early-stage startups, D2C brands, SaaS from Bengaluru/Mumbai/Delhi/Jaipur/Pune; active on LinkedIn, X, WhatsApp founder groups | Cheap, local, fun visibility; pay by UPI; be "#1 in Bengaluru" | ₹199 – ₹25,000 |
| **P3 — Agencies & freelancers** | Dev shops, marketing/SEO agencies, designers (India + global) | Lead generation, credibility badge for their site | ₹999 – ₹50,000 / $20 – $1,000 |
| **P4 — Creators & personal brands** | X/Instagram/LinkedIn creators, newsletter writers, course sellers | Followers and subscribers; bragging rights | ₹199 – ₹5,000 / $5 – $100 |
| **P5 — Growth marketers at funded startups** | Marketing leads with a budget who want measurable, novel channels | Clicks with clear CPC and a public stunt that earns press | $500 – $20,000 |

### 4.2 Secondary audiences
- **Visitors / product discoverers** — tech-curious people, early adopters, investors scouting new products, journalists looking for stories.
- **Communities & partners** — founder communities, college E-cells, startup events and newsletters that could run their own board later (Phase 3 "board-as-a-service").

### 4.3 Where they come from
X (Twitter), LinkedIn, Indie Hackers, Reddit (r/SideProject, r/indiehackers, r/developersIndia, r/StartUpIndia), WhatsApp/Telegram founder groups, Product Hunt, startup media (YourStory, Inc42), pay-to-rank directories (dotlol.lol, bidfeed.lol, outoutbid.lol).

---

## 5. Product principles
1. **Rank = money paid. Nothing else.** Transparent and the same rule for everyone.
2. **Show the value.** Every listing shows its clicks and cost per click; owners see full analytics.
3. **Never let a buyer lose silently.** Every displacement triggers an alert with a one-tap retake.
4. **Local by default.** INR + UPI for India, USD for global; the viewer's board is picked automatically.
5. **Honest numbers.** Every rupee/dollar on the site is backed by a real, verified payment.
6. **Under 30 seconds** from "I want #1" to paid.
7. **Brand-safe.** Moderated listings, `rel="sponsored"` links, clear "paid placement" labels.

---

## 6. Features

Priority: **P0** = must have for launch · **P1** = within 4–6 weeks after launch · **P2** = later.

### 6.1 Boards & ranking (P0)

| ID | Feature | Description |
|---|---|---|
| F-01 | **Two regions** | Global (USD, UTC) and India (INR, IST). Each has its own ranking and money. Region is auto-detected (IP/locale) with a visible switcher. A listing can appear on both if paid on both. |
| F-02 | **All-time board** | Rank = total amount ever paid for that listing on that region. Never expires. |
| F-03 | **Today board** | Rank = amount paid since local midnight (UTC for Global, IST for India). Resets daily so small budgets get a daily shot at #1. |
| F-04 | **Daily archive** | Every past day frozen as its own page (`/day/2026-12-15`) — history + SEO. |
| F-05 | **Category boards** | ~25 categories (AI, SaaS, Dev tools, Marketing, D2C, Fintech, Edtech, Agencies, Creators…), each with All-time + Today. |
| F-06 | **City boards (India)** | Bengaluru, Mumbai, Delhi NCR, Pune, Hyderabad, Chennai, Jaipur, Ahmedabad, Kolkata + "Other". Rank within the city from India payments. |
| F-07 | **Ranking rules** | Global: minimum **$5**, whole dollars. India: minimum **₹199**, whole rupees. **Take #1** = at least current #1 + max($5 / ₹200, 5%). **Raise** = pay only the difference (≥ $1 / ₹50). **Ties** → whoever paid first ranks higher. Paying less than #1 still lists you at the rank your amount reaches. All values admin-configurable. |
| F-08 | **"X to overtake" on every row** | Each row shows the exact amount needed to pass the listing above it, plus "defended #1 N times" / "held #1 for 3d 4h". |
| F-09 | **Live updates** | Board updates within 3 s of a payment, with a rank-change animation and a live activity feed ("Acme took #1 on India Today · 2 min ago"). |

### 6.2 Listing & checkout (P0)

| ID | Feature | Description |
|---|---|---|
| F-10 | **Paste-and-go submit** | Paste a URL, App Store/Play link, GitHub repo, or @handle (X, Instagram, LinkedIn). We auto-fetch logo, title, description, preview image; strip tracking params; resolve short links. |
| F-11 | **AI category + safety check** | AI suggests category and cleans the tagline; blocks adult, gambling, scam, malware (Safe Browsing), chat/invite links. |
| F-12 | **Live claim preview** | Before paying: "₹2,500 puts you **#1 today**, #14 all-time, #2 in Bengaluru." |
| F-13 | **Amount picker** | −/+ stepper, quick chips (+₹100, +₹500, "Take #1"), currency shown for the region. |
| F-14 | **Checkout** | Hosted checkout (Dodo Payments): **UPI, RuPay, Indian cards, Apple Pay** for India; **cards, Apple/Google Pay** worldwide. Email required (receipt + alerts). Terms checkbox. |
| F-15 | **Success page** | Confirms rank once the payment is verified, shows a shareable image card ("I'm #1 on TopSpot India"), one-tap share to X/LinkedIn/WhatsApp, and alert opt-in. |
| F-16 | **Free listing via public post** | Post about TopSpot on X/LinkedIn → listed for free below all paid rows (helps fill the board at launch and drives word of mouth). |

### 6.3 Buyer value & retention (P0 — our differentiators)

| ID | Feature | Description |
|---|---|---|
| F-17 | **Outbid alerts** | Instant email (P0) and WhatsApp/Telegram (P1) when you lose #1, drop out of the top 3/top 10, or lose today's crown — with a **one-click "Retake" link** that opens checkout with the exact amount pre-filled. |
| F-18 | **Owner dashboard** | Passwordless magic-link login. Shows clicks per day, CTR, cost per click, rank history chart on every board, time held at #1, top referrers; edit logo, tagline, category, city; alert settings; payment history + invoices. |
| F-19 | **Public listing page** | `/p/acme` — logo, description, link, ranks on every board ("#3 of 412 in SaaS · India"), total paid, clicks, CPC, times raised, rank history, FAQ ("How much to outrank Acme?"). SEO + shareable. |
| F-20 | **Embeddable rank badge** | Live SVG badge "#3 on TopSpot India" for the buyer's website — free backlink/distribution for us, social proof for them. |
| F-21 | **Verified public ledger** | `/ledger` lists every paid bid (date, listing, amount, payment reference hash). The revenue counter is computed from it — numbers are provable. |

### 6.4 Social proof & discovery (P0)

| ID | Feature | Description |
|---|---|---|
| F-22 | **Live counters** | Visitors online, total raised (per region), listings, current top bid. |
| F-23 | **Activity feed** | Latest claims, raises and #1 changes. |
| F-24 | **About / stats page** | Live stats + buyer results/testimonials. |
| F-25 | **Search** | Search listings by name/domain/handle. |
| F-26 | **SEO & AI-search surfaces** | Per-listing, category, city and daily pages; sitemap; JSON-LD; dynamic share images; `llms.txt` with live top listings. |

### 6.5 Trust, safety & admin (P0)

| ID | Feature | Description |
|---|---|---|
| F-27 | **Moderation queue** | Auto-flagged listings, user reports, hide/unlist/reject, banned-domain list. |
| F-28 | **Report button** | On every listing. |
| F-29 | **Admin console** | Payments ledger, refunds, board settings (minimums, increments, timezones), categories/cities, seasonal boards, feature flags. |
| F-30 | **Legal pages** | Rules, FAQ, Terms (paid placement ≠ endorsement), Privacy (India DPDP Act + GDPR), refund policy, grievance contact, cookie consent with "reject all". |
| F-31 | **Refund policy** | No refund for being outbid. **Full refund** if we reject/remove a listing that didn't break the rules, or if a payment arrives for a listing that fails review. |

### 6.6 Growth formats (P1)

| ID | Feature | Description |
|---|---|---|
| F-32 | **Weekly crown** | Weekly board (Mon–Sun) with a "winner of the week" post. |
| F-33 | **24-hour throne** | A single hero seat; highest bid placed during today wins tomorrow's 24-hour hero spot. |
| F-34 | **Seasonal boards** | Time-boxed boards (Diwali sale, Republic Day, Black Friday, Product Hunt day, hackathons). |
| F-35 | **Auto social posts** | Bot posts #1 changes, daily winners and weekly recaps to X / LinkedIn / Telegram channel with generated images. |
| F-36 | **Hall of fame & certificates** | Every past #1 with dates; downloadable certificate and owner number for every #1 holder. |
| F-37 | **Ownership verification** | Verified badge via DNS TXT / meta tag / social-bio code. |
| F-38 | **Premium slots** | Banner slots between rows (monthly), "protected rank" windows (can't be passed for 7–30 days), header takeover for a day. |
| F-39 | **Public API & RSS** | Read-only API for boards/listings, RSS feed of events. |
| F-40 | **Rivalries page** | Head-to-head history when two listings keep trading #1. |

### 6.7 Platform (P2)
| ID | Feature | Description |
|---|---|---|
| F-41 | **Board-as-a-Service** | Communities/newsletters/events create their own board on a subdomain or custom domain, set their pricing, receive payouts; we take a 10% fee. |
| F-42 | **Referral credit** | 10% credit for referring a paying buyer. |
| F-43 | **More regions** | e.g. UAE, SEA, UK boards with local currency. |

---

## 7. User stories (P0)

- As a **founder**, I paste my URL and see my logo and the rank my amount buys **before** I pay.
- As an **Indian founder**, I pay **₹499 by UPI** in under 30 seconds and appear on the India Today board.
- As a **#1 holder**, I get an **email within a minute** when someone takes #1 from me, and can retake it with **one tap**.
- As a **buyer**, I log in with a magic link and see **how many clicks** I got and my **cost per click**.
- As a **buyer**, I raise my rank by paying **only the difference**.
- As a **visitor**, I see who's #1, how much they paid, and what it would cost me to beat them.
- As a **visitor in India**, I land on the **India board in ₹** automatically and can switch to Global.
- As an **admin**, I can hide a scam listing, refund it, and ban its domain in under a minute.

---

## 8. Requirements beyond features

| Area | Requirement |
|---|---|
| Performance | Board pages load < 1.5 s on 4G; survive 50k concurrent visitors during a viral spike |
| Correctness | A rank changes **only** after a verified payment webhook; no double-counting on webhook retries |
| Mobile | Mobile-first; full claim + UPI flow works one-handed on a phone |
| Accessibility | WCAG 2.1 AA for core flows |
| Languages | English at launch; Hindi UI for India board in P1 |
| Privacy | No buyer email/personal data shown publicly; DPDP-compliant consent; cookie banner with reject-all |
| Security | Rate limits, bot protection on checkout, signed retake links, admin 2FA |
| SEO | Every public page indexable with unique title/description/OG image |

---

## 9. Monetization

| Stream | Phase | Notes |
|---|---|---|
| Bids (Global + India) | Launch | Main revenue; ~3–4% payment fees |
| Premium slots (banners, protected ranks, takeovers) | P1 | Recurring, not dependent on bid wars |
| Seasonal/sponsored boards | P1 | Fixed-price sponsorships |
| Board-as-a-Service fee | P2 | 10% of bids on partner boards |

---

## 10. Success metrics

- **North star:** weekly bid revenue (both regions).
- **Funnel:** visitor → claim started → paid (target ≥ 2% and ≥ 35%).
- **Retention:** repeat-buyer %, alert → retake conversion, #1 turnovers per week.
- **Value delivered:** clicks to listings per week, median CPC per region.
- **Virality:** share-card shares, badge embeds, free-post listings.
- **Trust:** reports per 100 listings, refunds %, chargebacks % (< 0.5%).

---

## 11. Release plan (summary — details in `docs/05-roadmap-and-launch.md`)
| Phase | Scope | Timing |
|---|---|---|
| 0 | Brand/domain, payment account KYC, final pricing | Week 0 |
| 1 — MVP | F-01 → F-31 | Weeks 1–3 |
| 2 — Growth | F-32 → F-40, WhatsApp alerts, Hindi UI | Weeks 4–7 |
| 3 — Platform | F-41 → F-43 | Weeks 8–14 |

---

## 12. Risks
| Risk | Mitigation |
|---|---|
| "Just another outbid clone" perception | Lead with India/UPI + alerts + ROI; don't use clone branding |
| Payment provider hesitates on "pay-to-rank" | Describe accurately as paid advertising placement; start KYC early; second provider adapter ready |
| Spam/scam listings | AI + Safe Browsing checks, moderation queue, report button, refund-on-removal |
| Hype fades after launch | Today/weekly/seasonal boards + outbid alerts keep people coming back |
| Viral spike outage | Edge caching, Redis rank cache, load test before launch |

---

## 13. Decisions taken & still open

**Taken (30 Nov 2026):** Global + India boards · Dodo Payments as default provider · separate rankings per region · Today resets at UTC (Global) / IST (India) · min $5 / ₹199 · take-#1 rule +max($5/₹200, 5%) · refund only on our removal · no crypto in v1.

**Still open:** brand name + domain(s) · legal entity receiving payments · exact category & city list · launch date.
