# 🚀 TopSpot — accounts & go-live setup

Everything **you** need to do outside the code to put TopSpot online, in order, and exactly how each piece plugs into the project. The code is ready for all of it — you only create accounts, copy values into Vercel, and run a few commands.

Brand: **TopSpot** (final for launch).

---

## 0. What you need

| # | Service | What it's for | Cost to start | Status |
|---|---|---|---|---|
| 1 | **Domain** (e.g. `topspot.in` / `.com` / `.app`) | The site address + sending email | ~₹800–1,500/yr | ⬜ |
| 2 | **GitHub** | Holds the code; Vercel deploys from it | Free | ⬜ |
| 3 | **Neon** | Production database (Postgres) | Free tier | ⬜ |
| 4 | **Resend** | Sends login links, receipts, outbid alerts | Free up to 3,000 emails/month | ⬜ |
| 5 | **Dodo Payments** | Takes the money (cards worldwide, UPI in India) | % per payment | ✅ account created |
| 6 | **Vercel** | Runs the website | Free (Hobby) to start · Pro ($20/month) before real payments | ⬜ |
| — | Google Web Risk key | Recommended: blocks malware/phishing links | Free up to 100k checks/month (billing account needed) | recommended |

**Not needed** (planned earlier, not used by the finished code): Upstash Redis, Cloudflare R2, Inngest, Better Auth. Skip them.

**Current plan (Dec 2026): free Vercel + no domain yet.** That works for testing: the site gets a free `https://<name>.vercel.app` address, both scheduled jobs run once a day (allowed on the free plan), and email goes through Resend's testing sender `onboarding@resend.dev`, which only delivers to the email address of your own Resend account. Before taking real money: buy a domain (needed for email to everyone, and Dodo may ask for your website), verify it in Resend, and move Vercel to Pro — the free plan's terms are for non-commercial use.

**Order** (≈ 2–3 hours, plus waiting for Dodo verification and DNS):

```mermaid
flowchart LR
  A[Domain] --> B[GitHub] --> C[Neon] --> D[Resend] --> E[Dodo test mode] --> F[Secrets] --> G[Vercel deploy] --> H[Dodo webhook] --> I[Check + test payment] --> J[Connect domain] --> K[Go live 💸]
```

> 🔒 Keys and passwords go **only** into Vercel (and your password manager) — never into chat, email, screenshots or the code. Two commands below run on your PC with a value pasted for that one command only.

---

## 1. Domain

1. Buy the domain at any registrar (GoDaddy, Namecheap, Cloudflare, Hostinger…). Suggested: `topspot.in` for India + `topspot.com`/`.app` if available.
2. Keep the registrar's **DNS settings** page handy — Resend (step 4) and Vercel (step 9) will each ask you to add a few records there.

---

## 2. GitHub (put the code online)

Vercel deploys from a GitHub repository. The project folder isn't a git repository yet.

1. Create a free account at github.com (or use your company's).
2. Create a **private** repository, e.g. `topspot` (no README — leave it empty).
3. Ask me *"put the project on GitHub"* — I'll create the git history (excluding the local database, caches and any `.env` files) and push it, or give you the exact commands.

---

## 3. Neon — the database

1. Sign up at **neon.com** → **Create project**
   - Name: `topspot`
   - Postgres version: the default (latest)
   - **Region: AWS Asia Pacific (Singapore)** — the closest to India. (The website will also run in Singapore — already set in `app/vercel.json`.)
2. Open **Connect** on the project dashboard. You'll use two connection strings:
   - **Pooled** (toggle *Connection pooling* ON; the host contains `-pooler`) → this goes into Vercel as `DATABASE_URL`.
   - **Direct** (pooling OFF) → only for the one-time setup command below.
3. Create the tables and the starting data from your PC (stop any `npm run dev` / `npm run preview` first):

   ```powershell
   cd "F:\bit for a top spot (technotribes)\app"
   $env:DATABASE_URL = "PASTE-THE-DIRECT-CONNECTION-STRING"
   npm run db:migrate
   npm run db:seed
   npm run admin:grant -- you@yourcompany.com
   Remove-Item Env:DATABASE_URL
   ```

   - `db:migrate` creates the tables, `db:seed` adds categories and board rules, `admin:grant` makes you an admin.
   - **Don't** run `npm run db:demo` here — demo data is for your PC only (the command refuses anyway).
   - `Remove-Item Env:DATABASE_URL` makes sure your next local commands use the local database again.

> ⚠️ Never put the Neon address in `.env.local` — then your local dev site would write into the real database.

---

## 4. Resend — email

> **No domain yet?** Skip the domain part for now: sign up at resend.com **with the email you'll use as admin**, create an API key (step 3 below), and set `EMAIL_FROM=TopSpot <onboarding@resend.dev>`. Resend then delivers login links, receipts and alerts **only to your own Resend account email** — enough to test everything yourself. Add and verify your domain (steps 1–2) before other people use the site.

1. Sign up at **resend.com** → **Domains** → **Add domain** → enter your domain (e.g. `topspot.in`). Region: the default is fine.
2. Resend shows ~3 DNS records (TXT for SPF/DKIM, MX for bounces). Add each one at your registrar's DNS page exactly as shown, then click **Verify** in Resend (can take a few minutes to a few hours).
3. **API Keys** → **Create API key** → permission *Sending access* (or *Full access* if you want `npm run setup:check` to confirm the domain status) → copy it (shown once).
4. Values for Vercel:
   - `RESEND_API_KEY` = the key
   - `EMAIL_FROM` = `TopSpot <alerts@topspot.in>` (any name before `@` on your verified domain)

---

## 5. Dodo Payments — test mode first

You already have the account. Work in **Test Mode** (toggle in the dashboard) until everything works; no real money moves.

**a) Two products** — Dashboard → **Products** → **Create product**, twice:

| | Product 1 | Product 2 |
|---|---|---|
| Name | `TopSpot listing (Global)` | `TopSpot listing (India)` |
| Type | **One-time** payment | **One-time** payment |
| Currency | **USD** | **INR** |
| Pricing | **Pay What You Want: ON** | **Pay What You Want: ON** |
| Minimum price | **$5** | **₹199** |
| Tax category | Digital products / SaaS (whatever fits "online advertising listing") | same |

The app sets the exact amount on each checkout (e.g. ₹13,729 to take #1); "Pay What You Want" is what allows that. Copy each **product id** (starts with `pdt_`) → `DODO_PRODUCT_USD` and `DODO_PRODUCT_INR`.

**b) API key** — Dashboard → **Developer → API Keys** → **Create** → copy it (starts with `dodo_test_`) → `DODO_PAYMENTS_API_KEY`. Set `DODO_PAYMENTS_ENV=test_mode`.

**c) Webhook** — you'll add it in step 8, once the site has an address.

**d) Business verification** — start it now in the dashboard (business details, KYC, bank account for payouts). It's needed for live mode and can take a few days.

---

## 6. Secrets

On your PC:

```powershell
cd "F:\bit for a top spot (technotribes)\app"
npm run secrets
```

It prints five random values (`IP_HASH_SALT`, `LEDGER_REF_SECRET`, `RETAKE_LINK_SECRET`, `TOTP_ENCRYPTION_KEY`, `CRON_SECRET`) with a note on each. Copy them into Vercel in the next step and save them in your password manager. **Never change `LEDGER_REF_SECRET` after launch.**

---

## 7. Vercel — deploy the site

1. Sign up at **vercel.com** with your GitHub account (the free Hobby plan is fine for testing; upgrade to **Pro** before going live).
2. **Add New → Project** → import the `topspot` repository.
3. **Root Directory: `app`** (important — the website lives in that folder). Framework is detected as Next.js; leave build settings as they are.
4. **Environment Variables** — the easy way: fill in `app/.env.vercel` (your private settings file, already prepared with the secrets and Dodo values) and paste its whole content into Vercel's environment-variable form (it accepts a pasted `.env`). The variables:

| Variable | Value |
|---|---|
| `APP_URL` | for now `https://<project>.vercel.app` (Vercel shows it after the first deploy — set it, then redeploy); later your domain |
| `DATABASE_URL` | Neon **pooled** connection string |
| `DODO_PAYMENTS_API_KEY` | `dodo_test_…` |
| `DODO_PAYMENTS_ENV` | `test_mode` |
| `DODO_PRODUCT_USD` / `DODO_PRODUCT_INR` | the two `pdt_…` ids |
| `DODO_PAYMENTS_WEBHOOK_KEY` | add in step 8 |
| `RESEND_API_KEY`, `EMAIL_FROM` | from step 4 |
| `IP_HASH_SALT`, `LEDGER_REF_SECRET`, `RETAKE_LINK_SECRET`, `TOTP_ENCRYPTION_KEY`, `CRON_SECRET` | from `npm run secrets` |
| `ADMIN_EMAILS` | your admin email(s), comma-separated |
| `LEGAL_COMPANY_NAME` | the legal name of the business that runs TopSpot (e.g. "TechnoTribes Pvt Ltd") |
| `LEGAL_ADDRESS` | registered business address |
| `CONTACT_EMAIL` | support address shown on Contact/Terms/Privacy (e.g. support@topspot.in) |
| `GRIEVANCE_OFFICER_NAME` | the person named as Grievance Officer (required in India) |
| `LEGAL_JURISDICTION` | optional — courts for disputes (default "Bengaluru, Karnataka, India") |
| `GOOGLE_WEB_RISK_KEY` | recommended |

5. **Deploy.** The site refuses to start if a required value is missing — the error in Vercel's logs names exactly which one.
6. Scheduled jobs (`app/vercel.json`): `rollup-clicks` daily at 00:15 UTC and `expire-payments` daily at 00:30 UTC (the free plan allows daily jobs; on Pro you can make expire-payments run every 15 minutes). Vercel runs them automatically and sends `CRON_SECRET` for you. Check under **Settings → Cron Jobs**.

---

## 8. Dodo webhook (tells the site a payment succeeded)

1. Dodo (Test Mode) → **Developer → Webhooks** → **Add endpoint**
   - URL: `https://<your-site>/api/webhooks/dodo` (same origin as `APP_URL`)
   - Events: `payment.succeeded`, `payment.failed`, `payment.cancelled`, `refund.succeeded`, `dispute.opened`, `dispute.won`, `dispute.lost`, `dispute.accepted`
2. Copy the endpoint's **signing secret** (starts with `whsec_`) → Vercel `DODO_PAYMENTS_WEBHOOK_KEY` → **Redeploy** (Deployments → ⋯ → Redeploy) so the new value is used.

> A rank only changes when this webhook arrives and its signature checks out — that's what makes ranks tamper-proof.

---

## 9. Check everything, then test a payment

**a) Automatic check** — copy the production settings to a local, git-ignored file and run the checker:

```powershell
cd "F:\bit for a top spot (technotribes)\app"
npx vercel login
npx vercel link
npx vercel env pull .env.vercel --environment=production
npm run setup:check
```

It checks: site address, secrets, database (connected, Singapore, migrated, seeded, admins), Dodo (key matches mode, both products exist with the right currency and Pay-What-You-Want), webhook secret, Resend domain verified. It never prints secrets and changes nothing. Fix anything marked ✖ and run it again. `app/.env.vercel` is your private settings file (git-ignored).

**b) Real test on the live site (still test mode — no money moves):**

1. Open `https://<your-site>/in`, paste a real website, choose ₹199+, **Claim rank**, enter your email.
2. On the Dodo checkout, pay with a **test card or test UPI ID** from Dodo's docs: docs.dodopayments.com → *Miscellaneous → Testing Process*.
3. You land on the success page → rank appears on the board within seconds → **receipt email** arrives.
4. Repeat on `/global` in USD.
5. Outbid yourself from another email → **outbid alert** email with a working Retake link.
6. `https://<your-site>/admin` → log in → set up 2FA → **Payments** → refund one test payment → rank drops a moment later.

If a payment stays on "Confirming…": in Dodo → Webhooks → your endpoint → delivery logs; a 401 means `DODO_PAYMENTS_WEBHOOK_KEY` doesn't match that endpoint's secret.

---

## 10. Connect your domain

1. Vercel → Project → **Settings → Domains** → add `topspot.in` (and `www.topspot.in`, redirecting to the main one). Add the DNS records Vercel shows at your registrar.
2. When it shows **Valid**, update:
   - Vercel `APP_URL` = `https://topspot.in` → Redeploy
   - Dodo webhook URL → `https://topspot.in/api/webhooks/dodo`
3. Run `npm run setup:check` again (after a fresh `vercel env pull`).

---

## 11. Go live (real money) 💸

Only after Dodo has approved your business verification:

1. Switch the Dodo dashboard to **Live Mode**. Live mode has its **own** products, keys and webhooks:
   - create the two products again (same settings as step 5a) → new `pdt_…` ids
   - create a live API key (`dodo_live_…`)
   - add the webhook endpoint again (same URL, same events) → new `whsec_…` secret
2. Update in Vercel: `DODO_PAYMENTS_ENV=live_mode`, `DODO_PAYMENTS_API_KEY`, `DODO_PAYMENTS_WEBHOOK_KEY`, `DODO_PRODUCT_USD`, `DODO_PRODUCT_INR` → **Redeploy**.
3. `npx vercel env pull .env.vercel --environment=production` → `npm run setup:check` (it should say **mode: LIVE**).
4. Make one real ₹199 payment yourself, check board + email, then refund it from `/admin` → Payments.
5. Steps 8 (legal pages) and 9 (launch QA) of the build should be finished before you announce publicly.

---

## Cheat sheet — where each value comes from

| Variable | Where to get it |
|---|---|
| `APP_URL` | Your domain (or the `*.vercel.app` address before that) |
| `DATABASE_URL` | Neon → Connect → pooled string |
| `DODO_PAYMENTS_API_KEY` | Dodo → Developer → API Keys (`dodo_test_` / `dodo_live_`) |
| `DODO_PAYMENTS_ENV` | `test_mode` or `live_mode` |
| `DODO_PAYMENTS_WEBHOOK_KEY` | Dodo → Developer → Webhooks → endpoint → signing secret (`whsec_`) |
| `DODO_PRODUCT_USD` / `_INR` | Dodo → Products → product id (`pdt_`) — separate in test and live |
| `RESEND_API_KEY` | Resend → API Keys |
| `EMAIL_FROM` | `TopSpot <alerts@yourdomain>` |
| 5 secrets | `npm run secrets` |
| `ADMIN_EMAILS` | Your team's admin emails |
| `GOOGLE_WEB_RISK_KEY` | Recommended — Google Cloud console → enable Web Risk API (billing on) → Credentials → API key, restricted to Web Risk API |

## What I can do for you vs. what only you can do

| I can (just ask) | Only you can |
|---|---|
| Create the git history and push to your GitHub repo | Create accounts, accept terms, pay for plans |
| Explain any error from Vercel/Dodo/Resend/`setup:check` | Complete Dodo business verification (KYC, bank) |
| Change code if a service needs different settings | Copy keys into Vercel (I never handle keys or passwords) |
| Review your DNS records list (without passwords) | Add DNS records at your registrar |
