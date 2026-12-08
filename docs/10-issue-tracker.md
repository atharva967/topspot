# TopSpot — issue tracker

One place for every open problem before launch. We fix them **one at a time**, in order, and log each change at the bottom.

Status: 🔴 broken now · 🟠 should fix before launch · 🟡 waiting on something (domain / Dodo) · ⚪ small / nice to have

Last checked: 08 Dec 2026 (issues 14–15 live after `b045f3d`), live site `topspot-344e.vercel.app` + `npm run setup:check`.

| # | Issue | Level | Who fixes it | Status |
|---|---|---|---|---|
| 1 | Live database is missing 2 updates | 🔴 | Claude (with your OK) | ✅ Fixed 07 Dec |
| 2 | Two Vercel projects run the same code | 🟠 | You (Vercel dashboard) | ✅ Fixed 07 Dec |
| 3 | 4 code fixes are ready but not live yet | 🟠 | Claude (commit + push, with your OK) | ✅ Fixed 07 Dec |
| 4 | Link safety check is switched off | 🟠 | Claude (code) + you (key) | Code ✅ · key waiting on company approval (billing) |
| 5 | Emails only reach your own inbox | 🟡 | You, after buying the domain | Waiting on domain |
| 6 | Site still on the `vercel.app` address | 🟡 | You + Claude, after buying the domain | Waiting on domain |
| 7 | Payments are in test mode (no real money) | 🟡 | You, after Dodo approves KYC | Waiting on Dodo |
| 8 | Missing listing page says "OK" instead of "Not found" | ⚪ | Claude | ✅ Fixed 07 Dec |
| 9 | Untracked local tool files clutter `git status` | ⚪ | Claude | ✅ Fixed 07 Dec |
| 10 | Nothing checks the code before it goes live | 🟠 | Claude | ✅ Fixed 08 Dec — live |
| 11 | Live database updates are run by hand | 🟠 | Claude | ✅ Fixed 08 Dec — live |
| 12 | Nobody is told when the live site breaks | 🟠 | Claude (code) + you (uptime monitor) | Code ✅ · uptime monitor: you |
| 13 | No database backup / restore plan | 🟠 | You (Neon dashboard) | Waiting on you |
| 14 | No test that clicks through a real payment | 🟠 | Claude | ✅ Fixed 08 Dec — live |
| 15 | No safe test copy of the site (staging) | 🟠 | Claude (code) + you (Neon + Vercel, 10 min) | Code ✅ · setup: you |

---

## 1. 🔴 Live database is missing 2 updates

**What's wrong:** The live site's database has 5 of 7 updates. The two missing ones add a table that counts requests (for the new abuse limits) and a "why it was hidden" column for moderation.

**What you see:** On the live site, the claim box can't look up a website (`/api/resolve` → error 500) and live board updates fail (`/api/stream` → error 500). New claims, login emails, reports and payment confirmations will most likely fail as well, because they all use that new table.

**Why it happened:** The new code went live, but the update command (`npm run db:migrate`) ran against a **different** database: either the local test database on your laptop (output says `(pglite)`) or another Neon project/branch (maybe the one used by the second Vercel project — see issue 2).

**How to fix:** Run the update command against the exact database in Vercel's `DATABASE_URL` for `topspot-344e`, then confirm with `npm run setup:check` → **migrations 7/7**.
- Option A (you): Neon → the project whose host starts with `ep-aged-snow-bi3s36x8` → Connect → pooling OFF → copy → in PowerShell in `app`: `$env:DATABASE_URL = "<string>"` then `npm run db:migrate`.
- Option B (Claude): run it from the `.env.vercel` file already on your laptop, without ever showing the connection string. Needs your OK because it changes the live database.

**✅ Fixed (07 Dec 2026):** Claude ran `db:migrate` (option B) against Neon's direct host `ep-aged-snow-bi3s36x8` (connection string never shown). Output: `migrations applied (postgres)`. Both updates only add things (1 new column, 1 new table); no data changed. Checked after: `setup:check` → migrations 7/7, all checks passed; live `/api/resolve` 500 → 200, `/api/stream` 500 → 200, `/api/boards?key=in:all` → 200.

Note: the "0 admin users" line is fine — your admin email is set in `ADMIN_EMAILS`, which already counts as an admin.

## 2. 🟠 Two Vercel projects run the same code

**What's wrong:** Every push builds and deploys twice: project `topspot` and project `topspot-344e`.

**Why it matters:** It's confusing which one is the real site, each can have different settings (different database!), and it doubles build time. This is a likely reason for issue 1.

**How to fix:** Keep `topspot-344e` (that's the address in `APP_URL` and in Dodo). In Vercel open `topspot` → Settings → scroll down → Delete Project (or disconnect its Git repository).

**Checked 07 Dec:** GitHub shows both `Vercel – topspot` and `Vercel – topspot-344e` deploying every commit (latest: `c3d3290`). Done when the next push shows only `topspot-344e`.

**✅ Fixed (07 Dec 2026):** you deleted the `topspot` project in Vercel. Checked with test push `d0b8cf3`: GitHub shows **one** deploy only (`Vercel`, project `topspot-344e`, success). Live site still works (boards, resolve, API 200; dev pages 404).

## 3. 🟠 4 code fixes are ready but not live yet

Found during the full-site test, already fixed and tested on the laptop (all 276 tests pass):
1. Test-only pages (`/dev/mail`, `/dev/checkout`) open on the live site as a blank page → now a proper "Not found".
2. A link to a listing that doesn't exist now goes to the home page of our site.
3. Security headers added so other websites can't put TopSpot inside a frame (clickjacking).
4. The secret that protects our daily jobs is checked in a timing-safe way.

**Why not live:** Nothing goes live until it's committed and pushed to GitHub (Vercel then deploys it).

**How to fix:** Claude commits the 4 fixes and pushes (with your OK). Safe to push before or after issue 1.

**✅ Fixed (07 Dec 2026):** commit `6bacfa6` (code) + `c3d3290` (docs), pushed; Vercel deploy succeeded. Live checks: `/dev/mail`, `/dev/checkout`, `/api/dev/random-bid` 200 → **404**; `/go/does-not-exist` → **307 to our home page**; all 5 security headers present on `/in`; `/api/cron/*` without the secret → **401**; boards, resolve, terms, privacy still 200. Not checked by Claude: cron *with* the real secret (use Vercel → Settings → Cron Jobs → Run).

## 4. 🟠 Link safety check is switched off

**What's wrong:** No Google link-safety key is set in Vercel, so the site can't check listing links against Google's list of scam and malware sites.

**Why it matters:** Someone could pay to list a phishing link and it would show on the board until an admin hides it.

**Found while fixing (07 Dec):** Google's free **Safe Browsing API is for non-commercial use only**. TopSpot is a paid product, so it must use Google's **Web Risk API** (same scam/malware lists, made for businesses; free up to 100,000 checks a month, needs a billing account on Google Cloud).

**Part A — code (Claude) ✅ done 07 Dec:** the check now uses Web Risk; the setting is renamed `GOOGLE_WEB_RISK_KEY`. `npm run setup:check` now tests the key against Google's official test malware page (a wrong key would otherwise send every new listing to admin review). 6 new tests. Privacy page lists "Google Web Risk". Docs updated.

**Part B — key (you):** ⏸ on hold until the company approves a Google Cloud billing account (decided 07 Dec). Until then the check stays off; banned-site list, wording rules, user reports and admin hiding still work.

**For the company — why Google needs a billing account:** Web Risk is a paid Google Cloud service with a free allowance (first 100,000 checks a month free, then $0.50 per 1,000). Google asks for a card so it can identify the account owner and charge if we ever go over. We check a link only when someone starts a claim or changes their listing's link (not on page views), so normal use stays at $0. To make a bill impossible: cap the API at 3,000 checks a day (Quotas page) and set a $1 budget alert. If the cap is hit, new listings go to admin review instead of being blocked.

**Steps once approved:** Google Cloud console → create project "TopSpot" → add a billing account → enable **Web Risk API** → Credentials → Create API key → restrict it to **Web Risk API** → Vercel `GOOGLE_WEB_RISK_KEY` (Production) → Redeploy → also add the same line to `app/.env.vercel` on your laptop → `npm run setup:check` shows "key works".

## 5. 🟡 Emails only reach your own inbox

**What's wrong:** Emails are sent from `onboarding@resend.dev`, Resend's test sender, which only delivers to the Resend account owner.

**Why:** To email real users, Resend must prove we own a domain (DNS records).

**How to fix:** After buying the domain: Resend → Domains → add it → add the DNS records → Verified → set `EMAIL_FROM = TopSpot <alerts@yourdomain.com>` in Vercel → Redeploy.

## 6. 🟡 Site still on the `vercel.app` address

**How to fix (domain day):** add the domain in Vercel, update `APP_URL`, update the Dodo webhook URL, run `setup:check`. Full steps: `docs/09-launch-requirements.md` section 4.

## 7. 🟡 Payments are in test mode

**Why:** Dodo only allows real money after business verification (KYC, bank).

**How to fix:** after approval, create live products / key / webhook and update 5 settings in Vercel. Steps: `docs/09-launch-requirements.md` section 5.

## 8. ⚪ Missing listing page says "OK" instead of "Not found"

**What's wrong:** `/p/some-name-that-does-not-exist` shows a "not found" message but tells browsers and Google "200 OK".

**Why:** The page streams in pieces; the "OK" is sent before the site knows the listing is missing.

**Impact:** Small. The page already tells Google not to index it.

**How to fix:** Check the listing before the page starts streaming, so a real 404 is sent.

**✅ Fixed (07 Dec 2026):** Next.js 16's own docs confirm the page itself can't send a 404 (its shell, with "200", leaves before the listing is looked up) and say to check in Proxy instead. Proxy (`app/src/proxy.ts`) now checks `/p/<slug>` with one small database lookup (`app/src/server/listings/exists.ts`, same rule as the page: exists and live). Missing or hidden → the normal "not found" page with a real **404** (+ no-store, noindex). If the database can't be reached, the page handles it as before. 3 new tests (284 pass). Checked locally in production mode: missing → 404, real listings → 200 with full content, clicking a listing from the board works, share images still 200.

## 9. ⚪ Untracked local tool files clutter `git status`

**What's wrong:** `.claude/skills/` and `skills-lock.json` (local Claude tools) always show as new files, which makes it easy to commit them by mistake.

**How to fix:** List them in the local-only ignore file (`.git/info/exclude`) so git stops showing them, without changing the project's shared `.gitignore`.

**✅ Fixed (07 Dec 2026):** added `/.claude/skills/` and `/skills-lock.json` to `.git/info/exclude` (this computer only; nothing committed). Files are still there and still work; `git status` no longer lists them. Note: `.claude/launch.json` still shows as changed — it's a shared file with a local edit (preview config), so the exclude file can't hide it; we just keep not committing it.

## 10. 🟠 Nothing checks the code before it goes live

**What's wrong:** Every push to GitHub went straight to the live site. Tests only ran if someone remembered to run them on a laptop.

**Why it matters:** One broken change (e.g. in the payment code) would go live at once.

**✅ Fixed (08 Dec 2026):** two safety nets.
1. **GitHub check** (`.github/workflows/ci.yml`): every push and pull request runs typecheck, lint, all tests and a full production build on GitHub. Green ✓ or red ✗ shows next to each commit.
2. **Deploy gate** (`app/scripts/vercel-build.mjs`, set as the build command in `app/vercel.json`): Vercel now runs all tests before building. If one fails, the deploy stops and the live site keeps the previous version. Tests run with no live keys and an in-memory database, so they can't send real emails or touch real payments. Emergency skip: `SKIP_DEPLOY_TESTS=1` in Vercel.

Checked locally: same steps as Vercel on a fresh database → tests 294/294 (30 s) → build OK (90 s) → "database updates skipped" (not production).

**Live (08 Dec, commit `8e33160`):** GitHub check ✓ (install, typecheck, lint, tests, build all green); Vercel deploy succeeded. Not seen by Claude: the Vercel build log itself (needs a Vercel login) — to see the tests run, open the deployment → Build Logs and look for "▶ Tests" and "▶ Database updates (live)".

## 11. 🟠 Live database updates are run by hand

**What's wrong:** After code with a database change went live, someone had to run `npm run db:migrate` against the right database. Issue 1 happened because it ran against the wrong one.

**✅ Fixed (08 Dec 2026):** production deploys now apply database updates automatically, **after** a good build (a broken build never touches the database), over Neon's direct connection (the `-pooler` part of the address is removed, or `DATABASE_URL_UNPOOLED` is used if set). Preview deploys never change the database. Live after `8e33160`: `/api/health` → migrations 7/7 (nothing new to apply this time). Rule from now on: an update may only **add** tables/columns, so the old version keeps working for the minute until the new one is live. 2 tests for the address change.

## 12. 🟠 Nobody is told when the live site breaks

**What's wrong:** No error alerts and no uptime check. A failing payment webhook (someone paid, rank not updated) would only be noticed when a customer complains.

**✅ Code fixed (08 Dec 2026):**
- **Error emails** (`app/src/server/ops/alert.ts` + `app/src/instrumentation.ts`): any unexpected server error, and every failed payment webhook, emails all `ADMIN_EMAILS` with what failed, where and the first lines of the error. Same error at most once per 15 min, max 10 emails an hour. Live only (needs `RESEND_API_KEY`, already set); sent straight through Resend so it works even if the database is down.
- **Health check** `GET /api/health`: 200 `{"ok":true,"database":"up","migrations":{"applied":7,"expected":7}}`, or 503 if the database is down or behind (exactly what issue 1 was). Checked locally: 200 with 7/7.
- 8 new tests (alerts, throttle, escaping, health up/behind/down).
- **Live (08 Dec):** `https://topspot-344e.vercel.app/api/health` → 200 `{"ok":true,"database":"up","migrations":{"applied":7,"expected":7}}`. Boards, terms 200; missing listing 404; dev pages 404. Error emails will only show when a real error happens.

**Your part (5 min, free):** UptimeRobot (or Better Stack) → new HTTP monitor → `https://topspot-344e.vercel.app/api/health` → every 5 min → alert to your email. Change the address on domain day.

## 13. 🟠 No database backup / restore plan

**What's wrong:** All payments and listings live in one Neon database. A bad update or a mistaken delete could lose them.

**How to fix (you):** Neon → project → Settings → **Instant restore / history retention**: set the longest your plan allows (free plan: a few hours; Launch plan: up to 7 days — recommended before real money). Before each risky change, Neon → Branches → create a branch (an instant copy) as a restore point.

## 14. 🟠 No test that clicks through a real payment

**What's wrong:** The 300 automated tests check the pieces one by one, but nothing tested the whole customer path in a browser: claim → pay → rank → alert (CLAUDE.md asks for exactly this test).

**✅ Fixed (08 Dec 2026):** Playwright browser test `app/e2e/claim-pay-rank.spec.ts`, run with `npm run e2e` (fresh database, production build, payment simulator — nothing real):
1. a new listing claims a spot, pays → success page shows **#1**, the board shows it first, receipt email arrives;
2. a rival pays to take #1 → board order flips, the old #1 gets an **outbid email**;
3. a failed payment → "Payment didn't go through", never on the board.

Runs on GitHub on every push (second job in `.github/workflows/ci.yml`; screenshots + report saved if it fails). The test browser lives inside `app/node_modules` (`PLAYWRIGHT_BROWSERS_PATH=0`), not in the user folder. Checked: 3/3 passed, 4 runs in a row, about 25 s of browser time.

Found while installing: `npm install` on Windows removes the Linux parts of two test tools from `package-lock.json`, which would have broken the Vercel test step. The lockfile was rebuilt with only Playwright added.

**Live (08 Dec, commit `b045f3d`):** GitHub checks ✓ — "Typecheck · lint · test · build" and the new "Browser test · claim → pay → rank → alert" both green on GitHub's Linux machine. Vercel deploy succeeded (so the lockfile is fine there too).

## 15. 🟠 No safe test copy of the site (staging)

**What's wrong:** The only place to try a change on the internet was the live site. Vercel preview links (made for every branch / pull request) use the **live database**.

**✅ Code done (08 Dec 2026):** "staging mode" for Vercel previews (`app/src/server/staging.ts`). It turns on only when Vercel says it's a preview **and** `TOPSPOT_STAGING=1` — never on the live site. On staging:
- the database is `STAGING_DATABASE_URL` (a separate Neon branch). It **never** falls back to the live database: if the staging address is missing, or is the live one, the site and the deploy stop with a clear message;
- payments use the simulator, emails stay in `/dev/mail` (even though live keys exist), links use the preview's own address;
- a yellow **STAGING** bar shows on every page;
- each staging deploy brings the staging database up to date (never the live one).
8 new tests (302 pass). Not yet tried on Vercel — needs your setup below.

**Your part (about 10 min):**
1. Neon → your project → **Branches → Create branch** → name `staging`, from `main` (an instant copy of the live data) → open it → **Connect** → copy the connection string.
2. Vercel → topspot-344e → Settings → **Environment Variables** → add two, tick **Preview only**:
   - `TOPSPOT_STAGING` = `1`
   - `STAGING_DATABASE_URL` = the string from step 1
3. Vercel → Settings → **Deployment Protection**: keep "Vercel Authentication" on for previews (default), so only your team can open staging.
4. Tell Claude — Claude pushes a test branch and checks the preview shows the STAGING bar, takes a simulated payment, and the live board is unchanged.

**Until then:** don't try payments on preview links — they still use the live database.

---

## Change log

| Date | Issue | What was done | Result |
|---|---|---|---|
| 07 Dec 2026 | — | Full-site test (local, production mode), live checks, tracker created | 9 issues listed |
| 07 Dec 2026 | 1 | Ran migrations 0005 + 0006 on the live Neon database (direct host) | 7/7 applied; resolve + stream back to 200 |
| 07 Dec 2026 | 2 | Confirmed both Vercel projects deploy every push; steps given to delete `topspot` | Waiting on you |
| 07 Dec 2026 | 3 | Committed `6bacfa6` + `c3d3290`, pushed, deployed | Dev pages 404, /go safe, headers live, cron 401 without secret |
| 07 Dec 2026 | 2 | You deleted Vercel project `topspot`; test push `d0b8cf3` | Only `topspot-344e` deploys now |
| 07 Dec 2026 | 4 (code) | Link check moved from Safe Browsing (non-commercial only) to Google Web Risk; setting renamed `GOOGLE_WEB_RISK_KEY`; key test added to `setup:check`; 6 tests | Ready — waiting for your key |
| 07 Dec 2026 | 4 (key) | Key on hold until company approves Google Cloud billing; explanation + cost-cap plan added | Waiting on company |
| 07 Dec 2026 | 8 | Proxy checks `/p/<slug>` before the page streams; missing/hidden → real 404 | Local: 404 / 200 / 200 (share image); live check after deploy |
| 07 Dec 2026 | 9 | Local tool files listed in `.git/info/exclude` | `git status` clean of them |
| 08 Dec 2026 | UI | New look chosen: "Arena + city battle" (docs/11-ui-ideas.md); clickable demo built in `design/arena-demo/` (not live) | Waiting on your feedback |
| 08 Dec 2026 | UI | Champion card redone to match the site (no rainbow foil / brown-gold); 3 styles tried (Glass, HUD, Dots) → **HUD chosen**, now the only style | Checked desktop, phone, India + Global, new-champion flip |
| 08 Dec 2026 | 10 | GitHub check (CI) on every push + Vercel runs tests before every deploy | Local run: 294 tests, build OK |
| 08 Dec 2026 | 11 | Production deploys apply database updates automatically (direct connection, after a good build) | Live check on next push |
| 08 Dec 2026 | 12 | Error emails to admins + `/api/health`; 8 tests | Local: health 200, 7/7 |
| 08 Dec 2026 | 13 | Backup steps written | Waiting on you |
| 08 Dec 2026 | 10–12 | Pushed `8e33160`: GitHub check green, Vercel deploy OK, live `/api/health` 200 (7/7); GitHub actions bumped to v5 (Node 20 warning) | Live |
| 08 Dec 2026 | 14 | Playwright browser test of claim → pay → rank → alert, locally (`npm run e2e`) and on GitHub | 3/3 pass, 4 runs |
| 08 Dec 2026 | 15 | Staging mode for Vercel previews (own database, simulator, STAGING bar, own migrations); 8 tests | Waiting on your Neon + Vercel setup |
| 08 Dec 2026 | 14–15 | Pushed `b045f3d`: both GitHub checks green (browser test passes on GitHub), Vercel deploy OK; live `/api/health` 200 (7/7), no STAGING bar, `/dev/*` still 404, missing listing 404 | Live; staging waits on your setup |
