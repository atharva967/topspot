# Security fixes — part 1 (issues 1–8)

Source: the security audit in `.data/security-audit/topspot/run-1/REPORT.md` (17 issues found).
This part fixes the 8 most important ones: money, ownership, admin safety and moderation.

**Status:** all 8 fixed in code, with tests. `npm run check` passes (type check, lint, 256 tests, 12 of them new).
On the old code, 11 of the 12 new tests fail. That proves they catch the original problems. The 12th checks
that normal cleanup still works.
**Not done yet:** the change is not committed or deployed. You need to run one database update first (see "What you need to do").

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

## What you need to do (in this order)

1. **Update the Neon database before deploying.** The new code reads the new `hidden_reason` column, so the column must exist first.
   Adding a column is safe for the currently deployed version too. Use the **Direct** Neon connection string, as in `docs/07-go-live-setup.md` step 3:

   ```powershell
   cd "F:\bit for a top spot (technotribes)\app"
   $env:DATABASE_URL = "PASTE-THE-DIRECT-CONNECTION-STRING"
   npm run db:migrate
   Remove-Item Env:DATABASE_URL
   ```

2. **Commit and push**, so Vercel redeploys.
3. **Check one Dodo test-mode payment.** After paying, the listing should go live. If it doesn't, open Admin → Audit log.
   A `payment_checkout_mismatch` entry would mean Dodo isn't sending the checkout ID. Tell me and I'll adjust fix 3.
4. **Give your admins the database admin role** (extra safety for issue 4):

   ```powershell
   npm run admin:grant -- your-admin@email.com
   ```

5. **Check the admin audit log now and then** for `payment_unmatched`, `payment_checkout_mismatch` and `payment_on_banned_host`.
   These are real payments that need a human decision.

---

## Next parts

**Part 2: limits on public features (issues 9–15), before public launch**
- 9 Unlimited claims (real Dodo checkouts and Google checks)
- 10 Unlimited link previews (outside downloads)
- 11 A crafted web page can freeze the page reader
- 12 Link preview could be tricked into internal pages (DNS rebinding)
- 13 Unlimited login emails (Resend quota, inbox flooding)
- 14 Unlimited live-update connections (database load)
- 15 The "report listing" limit can be skipped with a fake IP header

Plan: one shared rate-limit helper (Upstash Redis, already in the planned stack; you'd create a free Upstash database)
applied to each feature, plus smaller fixes for 11 and 12.

**Part 3: removed content still visible (issues 16–17)**
- 16 The claim box shows hidden listings' title and logo
- 17 The activity feed still names hidden listings

**Part 4: hardening notes**, such as security headers (no framing, CSP), timing-safe cron secret check, `npm ci` and `npm audit` in deploys, and an automatic reconciliation job with Dodo.

Known trade-off of fix 1: waiting listings that had a checkout that expired are now kept instead of deleted, because their payment records
must stay. They are invisible to visitors and take very little space.
