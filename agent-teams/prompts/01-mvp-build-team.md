# Prompt — MVP build team (use only after the docs are approved)

Paste into Claude Code from the project root. Edit the [DECIDE] values first.

```
Create an agent team to build Phase 1 (MVP) of our pay-to-rank leaderboard: all P0 features
(F-01…F-31) in prd.md, implemented exactly as techspec.md describes, with the screens and flows
in appflow.md. Follow techspec.md §20 for build order.
Decisions already taken: Global (USD, UTC) + India (INR/UPI, IST) boards, Dodo Payments,
min $5 / ₹199, take-#1 = +max($5/₹200, 5%). Still to fill in: brand=[NAME], domain=[DOMAIN].

Spawn 4 teammates. Use Sonnet for teammates 1–3 and Opus for teammate 4.
Require plan approval before anyone writes code. Only approve plans that
(a) keep money in integer minor units, (b) treat the webhook as the only source of truth
for a payment, (c) include tests for every ranking rule.

Teammate 1 — Platform & data:
- Scaffold app/ (Next.js 16, TS strict, Tailwind v4, shadcn/ui, Drizzle, Better Auth, Vitest, Playwright)
- DB schema + migrations + seed from docs/04 §3
- Files owned: app/package.json, app/*.config.*, app/src/db/**, app/src/lib/**, .github/**

Teammate 2 — Money & ranking engine:
- src/server/ranking (scores per window, ties, claim preview, rules), src/server/listings
  (identity normalization, metadata fetch, moderation), src/server/payments (provider adapter,
  webhook route, idempotency), src/server/alerts (outbid detection + email via Resend)
- Files owned: app/src/server/**, app/src/app/api/**, app/src/emails/**

Teammate 3 — Product UI:
- Boards (/, /today, /c/[cat]), claim box with live preview, success page, listing pages /p/[slug],
  owner dashboard, admin panel, badge SVG, OG images, sitemap/robots/llms.txt, legal pages
- Files owned: app/src/app/** (except app/src/app/api/**), app/src/components/**

Teammate 4 — QA & security reviewer:
- Review both plans for testability first. Write Playwright e2e for claim → pay (provider test mode)
  → webhook → rank update → outbid alert; webhook replay/idempotency tests; abuse tests
  (rate limits, bad URLs). Review every money-path change before it is marked complete.
- Files owned: app/tests/**

Order: Teammate 1 publishes the schema + shared types first and messages the others.
Teammate 2 publishes server-action/route contracts (Zod schemas) before Teammate 3 wires UI.
Everyone messages the owner of a file instead of editing it.
Finish with: all tests green, a summary of files created, env vars needed, and manual steps
(provider dashboard webhook URL, DNS, cron).
```

Recommended: 4 teammates, ~5–6 tasks each. Expect high token use; run Phase 1 in 2–3 sessions (week 1/2/3 scopes from docs/05).
