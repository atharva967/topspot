# Security fixes: all 17 audit issues

Source: the security audit in `.data/security-audit/topspot/run-1/REPORT.md` (17 issues found).

| Part | Issues | What | Commit |
|---|---|---|---|
| 1 | 1–8 | Money, ownership, admin safety, moderation | `052296b` |
| 2 | 9–15 | Limits on public features, page reader, link preview, live updates | second commit |
| 3 | 16–17 | Removed listings still visible | second commit |

**Status:** all 17 fixed in code, with tests. `npm run check` passes (type check, lint, 22 test files, 276 tests).
32 of those tests are new security tests: 12 for part 1 and 20 for parts 2–3.
**Not done yet:** nothing is pushed or deployed. Two database updates must run first; one command does both (see "What you need to do").

---

# Part 1 (issues 1–8)

On the old code, 11 of the 12 part-1 tests fail. That proves they catch the original problems. The 12th checks that normal cleanup still works.

---

## What was fixed

### 1. A customer could pay but never appear on the board
- **Problem:** the daily cleanup job deleted payment records, even ones whose checkout could still be paid.
- **Why it was bad:** someone pays late, Dodo takes the money, TopSpot can't find the record, and the listing never ranks.
- **Fix:** the cleanup job never deletes payment records now. It only deletes waiting listings that never got a checkout at all.
  If a payment ever arrives that TopSpot can't match, it is written to the admin audit log (`payment_unmatched`) instead of being silently dropped.
- **Before:** pay late, money gone, no rank, and nobody knows.
- **After:** pay late, still ranked. Anything unmatched shows in the audit log for an admin.

### 2. Someone who never paid could own another person's listing
- **Problem:** the first person to *type* a website was saved as its owner, even if they never paid.
- **Why it was bad:** a stranger could grab `yourapp.com`, leave, and then edit the listing after you paid for it.
- **Fix:** a listing has no owner until the first payment succeeds. The owner is the person who paid.
  Unpaid listings don't show up in anyone's dashboard.
- **Before:** first to type it is the owner.
- **After:** first to pay is the owner.

### 3. A payment was matched to a bid only by an ID inside the payment
- **Problem:** TopSpot didn't check that the payment came from the checkout it created.
- **Why it was bad:** someone could pay through a different Dodo link (for example, without tax) and still get full rank.
- **Fix:** a payment now counts only if its checkout ID matches the checkout TopSpot created for that bid.
  Anything else is held and logged (`payment_checkout_mismatch`).
- **Before:** any payment carrying the bid ID counts.
- **After:** only payments from TopSpot's own checkout count.

### 4. Admin 2FA could be reset with just the admin's email
- **Problem:** admins listed in `ADMIN_EMAILS` could delete their own account, which wiped their authenticator.
- **Why it was bad:** someone who broke into an admin's email could delete, log back in, add their own authenticator, and become admin.
- **Fix:** self-delete is refused for every admin (database role **or** `ADMIN_EMAILS`), and for anyone with an authenticator set up.
- **Before:** email access alone could take over the admin console.
- **After:** the attacker would also need the real admin's authenticator app.

### 5. The "5 wrong codes and you're locked" rule could be beaten
- **Problem:** many code guesses sent at the same moment all slipped past the counter.
- **Why it was bad:** far more than 5 guesses at the 6-digit code.
- **Fix:** each code check now runs in one locked database step for that admin, so guesses are counted one after another.
- **Before:** 12 guesses at once, 12 checked.
- **After:** 12 guesses at once, only 5 checked, the rest locked (proven by a test).

### 6. Winning a payment dispute brought back a listing the admin had hidden
- **Problem:** "hidden by admin" and "hidden by a dispute" were the same status.
- **Why it was bad:** a scam listing you removed could come back on its own.
- **Fix:** listings now remember *why* they are hidden (`hidden_reason`: `dispute` or `admin`). A won dispute only brings back
  listings that the dispute itself hid. Admins can now also hide a listing that a dispute already hid, and a domain ban covers those too.
- **Before:** admin hides a scam, dispute is won, the scam is back.
- **After:** it stays hidden until an admin restores it.

### 7. A banned website could still go live
- **Problem:** banning a domain ignored listings that were still waiting for payment.
- **Why it was bad:** open checkout, you ban the site, they pay, and the banned site is on the board.
- **Fix:** the ban list is checked again when the payment arrives. If the site is banned, the payment is recorded (it's real money)
  but the listing stays hidden and appears in the **admin moderation queue**. There, "Remove + refund" gives the money back.
- **Before:** ban, then pay, and the site is live.
- **After:** ban, then pay, and the site is held for the admin to refund.

### 8. Two dots at the end of a domain got past bans
- **Problem:** `scam.com..` was treated as a different site from `scam.com`.
- **Why it was bad:** banned or removed sites could be listed again, and adult-domain and short-link blocks were skipped.
- **Fix:** all trailing dots are removed everywhere (claim input, ban checks, ban list), and odd domains with empty parts are rejected.
- **Before:** `scam.com..` gets past the ban.
- **After:** `scam.com..` is treated as `scam.com` and blocked.

---

## Files changed

| Area | Files |
|---|---|
| Payments | `app/src/server/payments/apply-payment.ts`, `app/src/server/payments/expire.ts` |
| Ownership | `app/src/server/claims/start-claim.ts`, `app/src/server/dashboard/view.ts` |
| Admin safety | `app/src/server/account/privacy.ts`, `app/src/app/actions/dashboard.ts`, `app/src/server/admin/access.ts` |
| Moderation and bans | `app/src/server/admin/moderation.ts`, `app/src/server/listings/moderation.ts`, `app/src/server/listings/identity.ts` |
| Database | `app/src/db/schema.ts` + new migration `app/src/db/migrations/0005_hidden_reason.sql` (adds one column, `listings.hidden_reason`) |
| Tests | new `app/tests/integration/security-fixes.test.ts` (12 tests); test payment helpers updated to send the checkout ID like Dodo does; the old expiry test updated to the new "never delete payments" rule |

Side effect: the old expiry test was already failing before these changes, because it depended on today's date. The rewritten test no longer depends on the date.

---

# Parts 2 and 3 (issues 9–17)

All public limits share one new helper, `app/src/server/security/rate-limit.ts`. It keeps its counts in the
existing Postgres database (new table `rate_limits`), so **no Upstash account is needed**. Each count is a single
atomic database step, so sending many requests at once can't slip past it. Old counts are cleared by the daily cron job you already have.

| Limit | Budget |
|---|---|
| Claim starts | 10 per 10 min per visitor, 10 per hour per email |
| Claim-box lookups | 60 per minute per visitor; 20 outside page downloads per 10 min |
| Login emails | 5 per 15 min per inbox, 10 per 15 min per visitor |
| Reports | 5 per hour per visitor, 300 per hour site-wide |
| Live-update connections | 30 opens per 5 min per visitor, 500 open at once per server |

### 9. Unlimited claims
- **Problem:** anyone could start claims endlessly. Each one creates a real Dodo checkout, a Google Safe Browsing check and page downloads.
- **Fix:** 10 claim starts per 10 minutes per visitor and 10 per hour per email. Over the limit, nothing is created.
- **Before:** a script makes thousands of Dodo checkouts. **After:** it is stopped at the 11th.

### 10. Unlimited link previews
- **Problem:** the claim box's lookup could be called endlessly, and each call could download outside pages.
- **Fix:** 60 lookups per minute per visitor. Separately, 20 outside page downloads per 10 minutes; past that, the plain name is shown without downloading anything.
- **Before:** the server downloads pages for anyone, nonstop. **After:** a small budget per visitor.

### 11. A crafted page could freeze the page reader
- **Problem:** the code that reads a page's title and description slowed down enormously on hostile pages. Measured: doubling the page size made it 4 times slower, so a 1 MB page would take about 12 minutes of CPU.
- **Fix:** rewrote it to read the page in one pass. A hostile 1 MB page now takes well under a second, and normal pages give exactly the same results (tested).
- **Before:** one request ties up a server for minutes. **After:** under a second.

### 12. Link preview could be tricked into reading internal pages (DNS rebinding)
- **Problem:** the preview checked a domain's address, then connected after looking it up a *second* time. A tricky domain could answer "safe" the first time and "internal machine" the second.
- **Fix:** the preview now connects to the exact address it checked: one lookup, both checked and used. It still verifies the site's HTTPS certificate.
- **Before:** a rebinding domain could reach internal services. **After:** it is refused.

### 13. Unlimited login emails
- **Problem:** login links were limited only per exact email address. `victim+1@`, `victim+2@` and so on each counted separately but land in one inbox, and one visitor could send to any number of addresses (Resend costs, inbox flooding).
- **Fix:** 5 per 15 minutes per real inbox (plus-variants count together) and 10 per 15 minutes per visitor. Sending many requests at the same moment no longer gets past the count.
- **Before:** inbox flooding and unlimited email bills. **After:** small, fixed budgets.

### 14. Unlimited live-update connections
- **Problem:** every open browser tab ran its own database check every 3 seconds, so 1,000 tabs meant 1,000 checks every 3 seconds.
- **Fix:** each server now runs **one** shared check per region for all its tabs, holds at most 500 connections, and each visitor can open 30 per 5 minutes. Refused tabs fall back to the page's normal, slower refresh.
- **Before:** database load grows with every tab. **After:** load stays flat.

### 15. The report limit could be skipped with a fake IP header
- **Problem:** the visitor's IP was read from a header the visitor can influence, and an empty value switched the report limit off completely. The admin queue also loaded every report ever filed.
- **Fix:** the IP is now read one trusted way everywhere: Vercel's own header first, and junk values are ignored. Visitors with no usable IP share one limited bucket instead of skipping the limit. There is a site-wide cap of 300 reports per hour, and the admin queue loads exact counts plus only the latest details.
- **Before:** unlimited fake reports, slower admin page. **After:** limits always apply, and the admin page stays fast.

### 16. The claim box showed hidden listings' title and logo
- **Problem:** typing a hidden or removed site's address showed its title, tagline, logo and money totals.
- **Fix:** it now only says "This listing can't receive new bids".
- **Before:** removed content still visible there. **After:** nothing shown.

### 17. The activity feed still named hidden listings
- **Problem:** "B took #1 from A" kept showing A's name after an admin hid A.
- **Fix:** the line now just says "B took #1". A's name shows only while A is live.
- **Before:** removed names stayed in the feed. **After:** gone as soon as they are hidden.

## Files changed (parts 2 and 3)

| Area | Files |
|---|---|
| New shared helpers | `app/src/server/security/rate-limit.ts`, `app/src/server/security/client-ip.ts` |
| Claims and lookups | `app/src/server/claims/start-claim.ts`, new `app/src/server/claims/resolve-input.ts`, `app/src/app/api/resolve/route.ts` |
| Login | `app/src/server/auth/magic-link.ts`, `app/src/server/auth/session.ts`, `app/src/server/deps.ts` |
| Reports and admin queue | `app/src/server/admin/moderation.ts` |
| Page reader and link preview | `app/src/server/listings/metadata.ts`, `app/src/server/net/safe-fetch.ts` |
| Live updates | new `app/src/server/realtime/region-watch.ts`, `app/src/app/api/stream/route.ts` |
| Feed and clicks | `app/src/server/boards/view.ts`, `app/src/app/go/[slug]/route.ts` |
| Daily cleanup | `app/src/app/api/cron/[job]/route.ts` (the existing expire-payments job also clears old counters, so no extra cron job is needed) |
| Database | `app/src/db/schema.ts` + new migration `0006_rate_limits.sql` (adds the `rate_limits` table) |
| Tests | new `app/tests/integration/security-fixes-2.test.ts` (20 tests) |

---

## What you need to do (in this order)

1. **Update the Neon database before deploying.** The new code needs the `hidden_reason` column (part 1) and the `rate_limits` table (part 2).
   One command adds both, and both changes are safe for the currently deployed version too. Use the **Direct** Neon connection string, as in `docs/07-go-live-setup.md` step 3:

   ```powershell
   cd "F:\bit for a top spot (technotribes)\app"
   $env:DATABASE_URL = "PASTE-THE-DIRECT-CONNECTION-STRING"
   npm run db:migrate
   Remove-Item Env:DATABASE_URL
   ```

   You should see `✔ migrations applied (postgres)`.
2. **Push**, so Vercel redeploys. Both parts are already committed.
3. **Check one Dodo test-mode payment.** After paying, the listing should go live. If it doesn't, open Admin → Audit log.
   A `payment_checkout_mismatch` entry would mean Dodo isn't sending the checkout ID. Tell me and I'll adjust fix 3.
4. **Give your admins the database admin role** (extra safety for issue 4):

   ```powershell
   npm run admin:grant -- your-admin@email.com
   ```

5. **Check the admin audit log now and then** for `payment_unmatched`, `payment_checkout_mismatch` and `payment_on_banned_host`.
   These are real payments that need a human decision.

---

## What's left (hardening, not audit issues)

All 17 audit issues are fixed. The audit's hardening notes are still open. These are smaller improvements, not known holes:
- security headers (stop other sites from framing ours, add a basic CSP)
- check the cron secret with a timing-safe comparison
- `npm ci` and `npm audit` in deploys
- an automatic reconciliation job with Dodo
- turn on Vercel's Firewall / Bot Protection for floods from many different IPs at once (a botnet): per-visitor limits can't stop those on their own

Known trade-off of fix 1: waiting listings that had a checkout that expired are now kept instead of deleted, because their payment records
must stay. They are invisible to visitors and take very little space.
