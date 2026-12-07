# TopSpot — what we need to launch

A short checklist for going live on our own domain. Replace `yourdomain.com` with the domain you buy.

---

## 1. Where we are today

| Area | Status |
|---|---|
| Code | Done. Security audit fixed (17 issues). 276 automated tests pass. Build passes. |
| Full site test (local, production mode) | Passed: India + Global boards, claim → pay → rank, raise, failed payment, receipt + outbid emails, owner login + dashboard, report a listing, mobile layout, outbound links |
| Hosting | Live on Vercel at `topspot-344e.vercel.app` |
| Payments | Dodo Payments in **test mode** (no real money yet) |
| **Live database** | **Not ready** — only 5 of 7 updates applied, no admin user (see section 2) |
| Email | Works only to your own Resend inbox until a domain is verified |

---

## 2. Fix first (blocks the live site)

The database the live site uses is missing the last two updates, so claims, logins and live updates fail there.

1. Open **Vercel → topspot-344e → Settings → Environment Variables** and note which Neon project/branch `DATABASE_URL` points to (host starts with `ep-aged-snow-bi3s36x8`).
2. In **Neon**, open that same project and branch → **Connect** → turn **Connection pooling OFF** → copy the string.
3. In PowerShell, in the `app` folder: set `$env:DATABASE_URL` to that string, then run `npm run db:migrate` and `npm run admin:grant -- you@yourdomain.com`. The output must say **`(postgres)`**, not `(pglite)`. Close the terminal afterwards.
4. Check with `npm run setup:check` → it should say **migrations 7/7** and **1 admin user**.

---

## 3. What we need from you

| # | Item | Why | Where |
|---|---|---|---|
| 1 | **Domain name** | The site's address | Any registrar (GoDaddy, Namecheap, Cloudflare…) |
| 2 | **Access to the domain's DNS** | Point the domain to Vercel and verify email | Registrar dashboard |
| 3 | **Dodo Payments business verification** | Needed to take real money | Dodo dashboard → Verification (KYC, PAN/GST, bank account) |
| 4 | **Business details for legal pages** | Terms & Privacy must name the business (India IT Rules / DPDP) | Company name, address, contact email, grievance officer name, jurisdiction city |
| 5 | **A sending email address** | Receipts, login links, outbid alerts | e.g. `alerts@yourdomain.com` |
| 6 | **Admin email(s)** | Who can open `/admin` | Your team's emails |
| 7 | **Google Web Risk API key** (recommended) | Blocks scam/malware links | Google Cloud console → Web Risk API (free up to 100k checks/month; needs a billing account) |
| 8 | **Decision: which Vercel project to keep** | Two projects deploy the same code (`topspot` and `topspot-344e`) | Delete or disconnect the extra one |

Account sign-ups, payments, KYC and copying keys into Vercel are done by you. Passwords and secret keys are never shared in chat.

---

## 4. Domain day — steps in order

1. **Vercel → Settings → Domains**: add `yourdomain.com` and `www.yourdomain.com` (redirect `www` to the main one). Add the DNS records Vercel shows at your registrar. Wait for **Valid**.
2. **Vercel → Environment Variables**: set `APP_URL` = `https://yourdomain.com` → **Redeploy**.
3. **Dodo → Developer → Webhooks**: change the URL to `https://yourdomain.com/api/webhooks/dodo`.
4. **Resend → Domains**: add `yourdomain.com`, add the SPF/DKIM DNS records it shows, wait for **Verified**.
5. **Vercel**: set `EMAIL_FROM` = `TopSpot <alerts@yourdomain.com>` → **Redeploy**.
6. Pull the settings with `npx vercel env pull .env.vercel --environment=production`, then run `npm run setup:check` — everything should be green.
7. Do one **test payment** on the new domain (test mode) and check the board, the receipt email and the success page.

---

## 5. Turning on real money

Only after Dodo approves your business:

1. Dodo → switch to **Live Mode** and create, again: the two products (USD and INR, pay-what-you-want), a live API key, and the webhook (same URL) → new signing secret.
2. Vercel → update `DODO_PAYMENTS_ENV=live_mode`, `DODO_PAYMENTS_API_KEY`, `DODO_PAYMENTS_WEBHOOK_KEY`, `DODO_PRODUCT_USD`, `DODO_PRODUCT_INR` → **Redeploy**.
3. `npm run setup:check` → should say **mode: LIVE**.
4. Make one real ₹199 payment yourself, check everything, then refund it from `/admin → Payments`.

---

## 6. Recommended before announcing

- **Vercel Firewall / Bot Protection** turned on (extra shield against floods).
- **Neon**: paid plan or at least backups / point-in-time restore enabled.
- **Monitoring**: Vercel Analytics + a free uptime check (e.g. UptimeRobot) on the home page.
- **Vercel Cron** stays on (daily click rollup + expiring unpaid checkouts); `CRON_SECRET` is already set.
- **Admin 2FA**: first admin login sets up the authenticator app — keep the backup safe.

---

## 7. Final launch checklist

| Check | Done |
|---|---|
| Live database: migrations 7/7, 1+ admin | ☐ |
| Domain shows the site over https (with and without `www`) | ☐ |
| `APP_URL` and Dodo webhook use the new domain | ☐ |
| Login email arrives (not in spam) from `@yourdomain.com` | ☐ |
| Test payment → rank updates → receipt email | ☐ |
| Outbid email arrives when someone passes you | ☐ |
| Admin login with 2FA works; hide/restore a listing; refund a payment | ☐ |
| Report a listing → shows in admin queue | ☐ |
| Terms & Privacy show the business name, address, grievance officer | ☐ |
| Dodo live mode on, one real ₹199 payment made and refunded | ☐ |
| Duplicate Vercel project removed | ☐ |
