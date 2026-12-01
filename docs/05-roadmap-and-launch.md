# 05 — Roadmap, Build Plan & Launch Strategy

_Status: **PROPOSAL**. Timeline assumes 1–2 developers working with Claude Code Agent Teams (see `/agent-teams`)._

---

## Phase 0 — Decisions (before any code) · 2–3 days
- [ ] Pick positioning (A / A+B / A+B→C) — `03-product-spec.md §2`
- [ ] Brand name + domain(s) (check `.lol`, `.com`, `.in`)
- [ ] Legal entity that receives money → decides payment provider (`04-architecture.md §6`); open Dodo Payments (and/or Razorpay) account, start KYC early (can take days)
- [ ] Min bid, take-#1 rule, "Today" timezone, refund policy
- [ ] Design direction (1 moodboard; outbid = warm light/cream + orange, puremoney = dark + amber/Bebas)

## Phase 1 — MVP · ~2–3 weeks
| Week | Deliverable |
|---|---|
| 1 | Repo + CI, DB schema & migrations, identity normalization + metadata fetch + moderation, ranking engine with unit tests (rules, ties, windows, raise-diff), payment adapter (Dodo) with webhook + idempotency, seed data |
| 2 | Board UI (All-time, Today, categories), claim box with live preview, checkout + success page, listing pages, click redirect, live counters, activity feed, SSE updates, OG images, sitemap/robots/llms.txt |
| 3 | Outbid alert emails + one-click retake, magic-link owner dashboard (clicks, rank history, edit), embeddable badge, admin panel, legal pages, cookie consent, Sentry/analytics, load test, Playwright e2e of the money path |

**Exit criteria:** a real ₹/$ payment on production moves a listing to the correct rank on every board within 3 s; outbid alert arrives; refund path works; Lighthouse ≥ 90.

## Phase 2 — Retention & virality · weeks 4–7
- King-of-the-Hill 24h seat, Weekly crown, seasonal boards (e.g. Republic Day / Holi sale, Product Hunt day)
- WhatsApp/Telegram alerts, X/LinkedIn/Telegram auto-posts on #1 change, daily winner images
- Ownership verification badge (DNS/meta/X bio), rivalries page, city boards
- Public API, RSS, highlight add-ons

## Phase 3 — Platform · weeks 8–14
- Board-as-a-Service: create-a-board wizard, custom domains, per-tenant branding/pricing, payouts (Dodo/Stripe Connect/Razorpay Route), 10% platform fee, "Powered by" backlink
- Referral program, crypto rail (after legal review)

---

## Launch plan (the part that actually decides success)

Lesson from the market: outbid.lol won because of **launch narrative + public numbers + buyers who posted ROI**. Clones with better features but no story made < $1k. So:

### Pre-launch (1–2 weeks before)
1. **Seed the board** with 30–50 friendly listings (our own products, TechnoTribes clients, founder friends) at small amounts so it never looks empty — clearly real payments, no fake numbers.
2. **Line up 3–5 "anchor bidders"** (startups who want the stunt) for launch day, each agreeing to post their results publicly after 48 h.
3. Build in public on X/LinkedIn: "We reverse-engineered why outbid.lol made $270k — and what it got wrong" (this research is the content).
4. Waitlist + "first 100 listings get verified badge free".

### Launch day
- Founder thread on X + LinkedIn + Indie Hackers + r/SideProject + relevant Indian startup communities (WhatsApp/Telegram founder groups, Inc42/YourStory pitch for the India angle).
- Public live revenue counter + live visitor count from minute 1.
- Get listed on the bid-board directories (dotlol.lol, bidfeed.lol) — they send exactly the right audience.
- Hourly X posts from the bot: "#1 just changed hands for ₹X".

### Post-launch loops
- Every buyer → share card + "Featured on" badge + outbid alert (retention).
- Weekly recap thread with numbers.
- Monthly "ROI report" featuring buyers' results (with permission).
- Seasonal boards every few weeks to restart the race.

### KPIs to watch weekly
Bid revenue · # paying listings · repeat-buyer % · alert→retake conversion · #1 turnover · clicks delivered · share-card shares · visitor→claim-start % · claim-start→paid %.

---

## Risks & mitigations
| Risk | Mitigation |
|---|---|
| Market fatigue ("another outbid clone") | Lead with the differentiators (alerts, ROI dashboard, UPI/India, formats); don't brand as a clone |
| Payment provider rejects "pay-to-rank" business | Describe it accurately as *paid advertising placement*; start KYC early; keep a second provider adapter ready |
| Fraud / chargebacks | MoR handles disputes; flag listings on dispute; rate limits; 3DS |
| Spam / scam listings damaging trust | Moderation pipeline + verification + report button + refund-on-removal policy |
| Viral spike takes site down | Edge/ISR caching, Redis rank cache, load test before launch |
| Legal (paid rankings = advertising) | Clear "paid placement, not endorsement" disclosures; `rel=sponsored`; Terms/Privacy reviewed by counsel |
