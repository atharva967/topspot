# Bid for a Top Spot — Research & Planning Docs

_TechnoTribes · research done 30 Nov 2026 · status: **planning, nothing built yet**_

**Decision (30 Nov 2026): Global board (USD) + India board (INR/UPI).** The build-ready specs live at the project root:
- [`prd.md`](../prd.md) — problem, target audience, features (F-01…F-43)
- [`techspec.md`](../techspec.md) — stack, data model, ranking engine, payments, APIs, security, tests
- [`appflow.md`](../appflow.md) — site map, screens, user flows, state machines

The documents below are the research behind them.

| # | Document | What's inside |
|---|---|---|
| 01 | [Reverse engineering](01-reverse-engineering.md) | How outbid.lol, puremoney.lol and dotlol.lol work: rules, pricing, pages, public APIs, payment flows, tech stack evidence, growth tactics, weaknesses |
| 02 | [Competitor landscape](02-competitor-landscape.md) | The 230+ clone market: comparison table, per-site notes, market patterns, gaps |
| 03 | [Product spec](03-product-spec.md) | Positioning options, MVP features, our differentiators, pricing model, user journeys, metrics, open decisions |
| 04 | [Architecture](04-architecture.md) | Stack, data model, claim/payment/alert flows, identity normalization, payment providers, security, SEO |
| 05 | [Roadmap & launch](05-roadmap-and-launch.md) | Phases 0–3, build timeline, launch playbook, KPIs, risks |
| 06 | [Local testing guide](06-local-testing-guide.md) | Run the app on your machine, map of the site, step-by-step test of claiming, outbid alerts, dashboard and admin |
| 07 | [Go-live setup](07-go-live-setup.md) | Accounts to create (domain, GitHub, Neon, Resend, Dodo, Vercel), every setting, test payment, going live |

## One-paragraph summary
outbid.lol (Next.js on Vercel, Dodo Payments) turned "rank = what you pay" into **~$270k in ~3 months** and **1.7M visitors**, then cooled to **≈$10/day**. **518** copycat boards followed; the median one has made **$20.94**, and only 2 accept INR/UPI. A straight clone now is a weak bet. Our plan: build the same proven core (cumulative-spend boards, today/daily windows, categories, per-listing SEO pages, live preview) **plus what nobody has** — outbid alerts with one-click retake, an ROI dashboard for buyers, INR/UPI payments and India/city boards, recurring formats (24h throne, weekly crown, seasonal boards), embeddable rank badges — on a multi-tenant engine that can later become **"create your own bid board" as a service**.

## Decisions needed before build
See the **[DECIDE]** items in `03-product-spec.md §8` and `05-roadmap-and-launch.md` Phase 0.

**PDF versions** of every document (with a cover, category and tags, also stored in each PDF's properties) are in the `pdf/` folder, starting with `00-Index.pdf`. Rebuild them after editing any `.md`:

```powershell
powershell -ExecutionPolicy Bypass -File .\tools\make-pdfs.ps1
```
