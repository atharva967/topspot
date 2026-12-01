# 02 — Competitor Landscape: the pay-to-rank market

_Researched 30 Nov 2026. Labels: **[O]** observed on the site (HTML, rules, headers, JSON API) · **[I]** inferred / weak signal · **[3P]** third-party figure we did not verify. Raw downloads are in the session scratchpad (not part of the project)._

---

## 0. Market headline

- **Commoditized in 48 hours.** outbid.lol went live 19 Aug 2026. outoutbid.lol has indexed and auto-verified **518 pay-to-rank boards**; 187 domains were registered within 48 h of launch; 396 of 518 are `.lol` [3P/O]. New boards per month: **436 (Aug) → 62 (Sep) → 16 (Oct) → 4 (Nov)** [O, outoutbid JSON].
- **Money is extremely concentrated.** ~$840k self-reported across 311 readable boards, of which outbid.lol is ~$270k. **Median clone: $20.94.** 242 of 310 clones are under $100; 37 have $0. The earliest quarter of clones took ~10× the last quarter [3P, consistent with our parse].
- **The winners attached the mechanic to a story or an object**, not to a better board:
  - hyrox.marclou.com — **~$112k**: brands' logos as tattoos on Marc Lou during a HYROX race.
  - 1milllionpixels.com — ~$37k (pixel grid).
  - lamborghini.lol — **$25k**: screen time on a real car's billboard, $1k minimum, full refund if the $200k goal fails.
  - brandmymac.com — ~$9.7k: sticker auction on a MacBook, 20% deposit refunded if outbid.
  - warmap.lol — ~$6–7k: bid on countries, anyone steals at 1.5×.
  - premierdelaclasse.lol — French-only startup board, claims **€83.5k / 500 startups** on its own page.
- **Aggregator revenue numbers are often wrong.** dotlol shows biddir.lol at "$267k" — the live board has 24 listings and a $1 top bid (the number was scraped from outbid's row in biddir's feed). dotlol shows lowestbid.lol at "$20k" — its own page says **$6.00 total volume**. bidfeed's "$463k" is the sum of boards it tracks, not its own revenue.
- **Churn:** ~10 notable boards dead or pivoted (Vercel `DEPLOYMENT_NOT_FOUND`, Netlify 404, 5xx; pivots to review sites/directories). outoutbid reports 191 of 518 failing its latest health check.

> **Implication for us:** demand for *generic* boards is exhausted; demand for *a reason to pay* (story, audience, object, niche, local market, real ROI) is not.

---

## (a) Comparison table

_Dur. = how long a listing lasts · Links = `rel` on outbound links · MoR = merchant of record._

| # | Site | Concept | Rank mechanic | Entry / step | Dur. | Payments | Stack (evidence) | Links | Traction |
|---|---|---|---|---|---|---|---|---|---|
| 1 | outoutbid.lol | Open-data directory of clones | Free, unbuyable directory (+ separate paid board) | Free | Permanent | SOL [I] | Cloudflare; JSON API, RSS, CC BY 4.0 [O] | nofollow | 518 boards [O] |
| 2 | bidfeed.lol | Clone directory + revenue leaderboard | Paid featured #1 | $3 [O] | Until outbid | ? | Vercel + Next.js [O] | — | 22 boards / $463k tracked |
| 3 | biddir.lol | Bid directory | Highest bid; free row for an X post | $1 | Until outbid | ? | Cloudflare [O] | nofollow | 24 listings, top $1 [O] |
| 4 | takefirst.lol | puremoney sibling | +$1 over leader; days held shown | $1 | Until outbid | Stripe, X Money, SOL/BTC/ETH [O] | nginx [O] | nofollow | small; **banner subs $50–200/mo** [O] |
| 5 | outbig.bid | "List AI agents can read" | All-time + rolling 24h board; free for X post | $5 | Permanent | Stripe [O] | Vercel + Next.js [O] | sponsored/nofollow | 294 listings; **full public API + OpenAPI** [O] |
| 6 | uprank.lol | Lifetime totals | Cumulative, +$1 to pass | $1 | Never expires | Polar [3P] | Vercel + Next.js, Umami [O] | ? | $966; last bid 65 days ago [O] |
| 7 | rankwars.lol | Decaying bids | 50%/day decay, 24h shield, 10% floor, auto-defend | $5 | Until decay | ? | Cloudflare [O] | ? | **Empty board** [O] |
| 8 | warmap.lol | World map | Steal a country at 1.5× | per country | Until stolen | Dodo [I] | Cloudflare + Next.js [O] | — | $5.6–7.4k [3P] |
| 9 | evict.site | True Harberger tax | Self-assessed price, 5%/day rent, 90% credit to seller | $5 top-up | While rent paid | Prepaid wallet | Vercel + Next.js [O] | — | **1 of 400 plots** [O] |
| 10 | mostexpensivelink.com | One link | +$5 steps to $100, then +$1 | $125 now | Until next buyer | Stripe + Helio crypto [O] | Vercel + Next.js [O] | nofollow sponsored | 46 owners, owner # + certificate [O] |
| 11 | thehundred.space | 100 spaces in order | Fixed ladder €200 → +€50 each | €200 | Permanent | ? | Vercel Blob, DataFast [O] | — | 3/100 sold [O] |
| 12 | outbuilt.lol | Skyline visual | Bid = building height | $2 | Permanent | **Dodo (MoR)** [O] | Cloudflare + Next.js [O] | — | $300 [3P] |
| 13 | bidbench.lol | Crowd chips in on AI models | Pool per model; 3h takeover at 2× #1 | $1 | Permanent + 3h | Lemon Squeezy [I] | Cloudflare + Next.js [O] | sponsored | top pool $81 [O] |
| 14 | lamborghini.lol | Billboard on a real car | Screen share = bid ÷ $200k | $1k min | Life of car | Polar [O] | Vercel + Next.js [O] | — | $25k [O] |
| 15 | brandmymac.com | MacBook sticker auction | Timed auctions, refundable 20% deposit | ~$46 | 24 months | Card deposit [O] | Vercel + Next.js + Supabase [O] | utm | ~$9.7k [3P] |
| 16 | hyrox.marclou.com | Sponsor a creator's race | Sponsor spots | ? | One event | ? | Vercel + Next.js, DataFast [O] | — | "Paid $112,000" [O] |
| 17 | premierdelaclasse.lol | French startup board | Cumulative €; daily "Roi du jour"; "€311 to overtake" on rows | €1 | Permanent | Stripe [I] | Netlify + Next.js + Supabase [O] | ? | "€83,519, 500 startups" [O] |
| 18 | 1012.lol (The Window Seat) | **Indian travel agencies** | Seat #1 bought outright (₹25k → ₹1L); rest cumulative | **₹99** | Permanent | INR [O] | Cloudflare; `/api/board` [O] | nofollow sponsored | $2.5k [3P] |
| 19 | outbid.nz | NZ regions map | Highest bid holds a region | NZ$1 | Until outbid | Stripe [I] | Vercel [O] | sponsored | 123 clicks sent [O] |
| 20 | outclimbed.com | Paid + earned | $1 = 1 pt; +1 per referred visitor, +5 per referred buyer | Free / $10 | Never | Gumroad/Whop [I] | Vercel + Next.js [O] | mixed | 312 products [O] |
| 21 | vibewar.lol | Vibecoded apps only | Highest bid + 10 ad slots $40/30d | $1 | Until outbid | Stripe [O] | Vercel + Next.js + PocketBase [O] | nofollow | 76 apps [O] |
| 22 | bigbeautifulbill.bid | Parody receipt board | Bids + 3 founding spots ($1–3k) + **protected ranks** (30–180 d, $50–500) | $1–2 | Mixed | ? | Vercel + Next.js [O] | sponsored nofollow | $6k [3P] |
| 23 | takeover.land | 11×11 territory grid | Take a square at +$2/+20%; adjacent squares merge | $3 | Until taken | Stripe [I] | Vercel + Next.js + Supabase [O] | — | 49/121 squares [O] |
| 24 | lowestbid.lol | Cheapest #1 | +$1.50 over leader | $1.50 | Until outbid | Dodo [O] | Vercel + Next.js [O] | — | **$6 total** [O] |
| 25 | instabid.lol | Instagram handles | Free add with AI avatar; bid for top | $5 | Until outbid | ? | Cloudflare + Astro [O] | — | blog: "1.6M views, 41 signups" [O] |

Adjacent competitors for the same maker budget: **tinystartups.com** (free launch, £99 dofollow DR70 link, £299/yr membership; 3,893 launches), **founder.best**, **saascity.io** (7-day voting).

---

## (b) Per-site notes worth remembering

- **outoutbid.lol** — positions itself as the *citable authority* for the category: free unbuyable directory, `/api/directory.json` (CC BY 4.0, CORS), RSS, `/research` page with RDAP data, Dataset schema. dotlol uses it as its data source. → Being the trusted data source is a growth channel.
- **outbig.bid** (Austria) — keyless `/api/v1` + OpenAPI, Markdown pages for agents, EN/DE, listings tagged `paid/free/editorial`, free listing for an X post ("9 of 10 free"). Its llms.txt tells AI agents rank is *not* a quality signal.
- **takefirst.lol** — same operator as puremoney. Adds **monthly banner subscriptions** between rows 3/6/9/12 ($50/$100/$150/$200 per month) and per-row CPC. Its board is mostly *other clones advertising*.
- **premierdelaclasse.lol** — closest to our "local board" idea and the best-performing language/region board: daily king + all-time, chaser shown on each row ("€311 to overtake"), "defended its place 9 times", auto-filled logo/name, content + free tools for SEO.
- **1012.lol / The Window Seat** — the only meaningful INR board found: vertical (Indian travel agencies), ₹99 entry, a scarce **buy-outright #1 seat** (₹25k, then ₹1 lakh), `/api/board`, rank badge. Proves Indian SMBs will pay in INR for a vertical board.
- **mostexpensivelink.com** — gives the *outbid* buyer lasting value: permanent owner number, certificate, place in history. Stripe + Helio (crypto).
- **evict.site / rankwars.lol** — the most sophisticated mechanics (Harberger rent, decay, auto-defend) have **no buyers**. Complexity kills conversion.
- **lamborghini.lol / brandmymac.com** — refund-if-goal-fails and refundable deposits reduce buyer risk and support big tickets ($1k+).
- **bigbeautifulbill.bid** — sells **protected ranks** (can't be passed for 30–180 days) and founding spots — good premium add-ons.
- **outclimbed.com** — hybrid paid + earned points (referral visits/buyers add score) — interesting growth loop.

---

## (c) Market patterns

**Mechanics.** Default = outbid copy (whole dollars; paying less still lists you; resubmit to pay the difference; older bid wins ties; permanent until outbid) — often near-verbatim. Variants: cumulative totals; +$1 with days-held; single king-of-the-hill slot; steal at 1.5× or +20%; Harberger; decay; rolling 24h / daily reset; short paid takeovers; fixed scarce ladders; share of a physical object; hybrid paid + earned; crowd chip-ins.

**Pricing.** Min bid $1 on 47% of boards, $5 on 21%, $2 on 8%; +$1 steps; clone top bids typically $15–110; premium inventory (objects, scarce seats) sells for $1k+. Add-on revenue: banner subscriptions, ad strips, protected windows, takeovers.

**Payments.** Stripe most common (20 of 41 boards that state a rail). MoR among solo founders: Polar, Dodo, Lemon Squeezy. Crypto is a loud minority (SOL, USDC/Base, Lightning, x402, Helio); X Money on two boards. Refunds almost always "none" (exceptions: goal-based refund, refundable deposit, credit).
_Note:_ the research agent saw outbid.lol attributed to Polar by a third party; outbid's own Terms (observed by us, `/terms`) name **Dodo Payments** — they may have switched.

**Tech.** Vercel + Next.js dominates; Cloudflare second; some Netlify/Railway/nginx. Data: Supabase or PocketBase (Postgres implied for outbid). Analytics: DataFast, Umami, Plausible, Vercel Analytics, Clarity, GA. Live "N online" counters, llms.txt on better boards, per-listing pages on a few, JSON APIs on three. Most links nofollow/sponsored; a few sell "dofollow DR backlinks" (risky under Google's link-spam policy).

**Growth.** Free listing for an X post, live activity feeds, share cards, rank badges, clones cross-listing on each other, "Built by @handle" footers, referral races, being listed on the clone directories.

---

## (d) Gaps & opportunities (→ fed into `03-product-spec.md`)

1. **Verified, auditable money totals** — the category's numbers are unreliable; a board that can *prove* its revenue (public ledger tied to provider payment IDs) becomes the one aggregators and press cite.
2. **Honest buyer value** — per-listing analytics, CPC, weekly reports. Click volumes on clones are tiny; buyers can't tell if they got anything.
3. **Value for the outbid bidder** — credit/rebates, permanent hall of fame, certificates/owner numbers.
4. **Repeat-bid triggers** — seasons, daily boards next to all-time, **outbid notifications**. Most boards stall after the hype.
5. **Vertical / local boards with real buyer intent** — **INR/UPI is served by 2 of 518 boards.**
6. **Brand safety** — moderation, correct `rel=sponsored`, clear "paid placement" language.
7. **Agent-readable APIs** — only outbig.bid has a full one.
8. **Hybrid model** — open low-entry board for virality + a few scarce premium slots/banners for revenue.

### Avoid
- Launching a generic clone now · competing on lowest price (lowestbid.lol: $6 total) · complex mechanics (rent, decay) before there are buyers · planning around aggregator revenue numbers.
