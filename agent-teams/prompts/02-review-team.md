# Prompt — Parallel review team (run before every release / big PR)

```
Create an agent team to review the current branch of app/ before release.
Spawn 3 reviewers (Opus for the money reviewer, Sonnet for the others). Read-only: no edits.

1. Money & ranking reviewer — payments ledger, webhook signature + idempotency, refunds/disputes,
   rank computation per window, ties, race conditions between concurrent payments, currency handling.
2. Security & abuse reviewer — auth/magic links, admin access, rate limits, SSRF in metadata fetch
   and shortener resolution, XSS in listing titles/taglines, open redirects in /go, secrets.
3. Performance & SEO reviewer — caching/ISR/revalidation, Redis usage, N+1 queries, Lighthouse,
   sitemap/JSON-LD/OG correctness, behaviour under a viral spike.

Reviewers must challenge each other's findings via messages and drop anything they can't
reproduce. The lead writes docs/reviews/<date>-review.md with findings ranked by severity,
each with file:line and a concrete fix.
```
