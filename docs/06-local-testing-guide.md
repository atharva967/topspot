# 🧪 TopSpot — run it locally & test it

TopSpot is a public leaderboard where **rank = money paid**. A company pastes its link, pays, and appears on the board. Pay more than the listing above you and you move up. Two boards: **India** (₹, UPI) and **Global** ($).

Locally, **no real money moves**: payments go through a built-in *payment simulator*, and emails go to a *dev mailbox* page instead of real inboxes.

---

## 1. Start it

Everything runs from the `app` folder. Node.js is already installed on this machine (v24).

**First time only** (or after a reset):

```powershell
cd "F:\bit for a top spot (technotribes)\app"
npm install        # already done — safe to re-run; downloads stay inside the project folder
npm run db:setup   # creates the local database + categories/regions
npm run db:demo    # adds ~40 fictional listings and bids so the boards aren't empty
```

**Every time — pick one of the two modes:**

| Mode | Command | Speed | Use it for |
|---|---|---|---|
| 🚀 **Preview** (recommended for testing) | `npm run preview` | Like the live site: pages in ~0.05–0.1 s, clicks ~0.3 s | Clicking around, demos, **testing on your phone/tablet** |
| 🛠 **Dev** | `npm run dev` | Slower (~0.4 s per page); each section compiles once, ~1 min in the background after start | Changing code — edits show up instantly |

```powershell
cd "F:\bit for a top spot (technotribes)\app"
npm run preview
```

`npm run preview` builds the site first (about a minute), then prints two addresses:

- **On this computer:** http://localhost:3000
- **On a phone/tablet on the same Wi-Fi:** `http://192.168.x.x:3000` (your PC's address — it's printed for you). The first time, Windows may ask whether Node.js can accept connections on private networks: click **Allow**.

Stop the server with **Ctrl + C**. If you change code while using preview, stop it and run `npm run preview` again (or use dev mode).

> ⚠️ Run only **one** server at a time (preview *or* dev), and run any `npm run db:*` / `npm run admin:grant` command **while the server is stopped** — the local database can be open in only one program at a time.

> Why was it slow before? `npm run dev` compiles each section the first time you open it (3–4 s per section). Dev mode now pre-compiles the main sections in the background right after it starts, and `npm run preview` is the real, fast version.

---

## 2. Map of the site

| Page | What it's for |
|---|---|
| `/` | Sends you to `/in` (India) or `/global` depending on your location/language |
| `/in`, `/global` | **The board.** Claim box at the top, money stats, tabs, podium (#1–#3), all rows, live activity feed, "How it works" |
| `/in/today` | Today's board — only money paid today counts. Resets at midnight (IST for India, UTC for Global) |
| `/in/c/saas` … | Category boards (SaaS, AI, Fintech…) |
| `/in/city/bengaluru` … | City boards (India only, 10 cities) |
| `/in/day/2026-11-30` | Frozen board of a past day |
| `/p/<name>` | Listing page: ranks on every board, total paid, clicks, cost per click, rank history, "how much to outrank", Report button |
| `/success?pid=…` | After paying: your new rank, confetti, share buttons, badge code |
| `/login` → `/dashboard` | **Owner area**: clicks, cost per click, rank history, edit listing, alert settings, badge code, payments |
| `/ledger` | **Public ledger**: every payment ever made + CSV download |
| `/admin` | **Admin console** (moderation, payments, prices, audit log) — admins only, with 2FA |
| `/dev/mail` | 🛠 Dev only: every email the site "sent" (login links, receipts, outbid alerts) |
| `/dev/claim` | 🛠 Dev only: bare claim form for quick tests |
| `/badge/<name>.svg`, `/sitemap.xml`, `/llms.txt`, `/ledger.csv` | Machine-readable extras (badge image, SEO, AI search, spreadsheet) |

---

## 3. How a company gets on the board (step by step)

Do this on **http://localhost:3000/in**.

1. **Paste a link** in the claim box — a website (`yourcompany.com`), app store link, GitHub repo or `@handle`. The box fetches the name/logo and shows a preview.
   - Use a real public domain (e.g. your own site). Made-up domains like `test.test` or local addresses are refused on purpose.
2. **Pick a category** (and a city if you like). This puts you on that category/city board too.
3. **Choose the amount** with − / + or the quick chips (+₹100, +₹500…). Under the box you see live: *"Places you #4 all-time · #1 today"*. The big number defaults to the price of **#1**.
   - India: minimum **₹199**. Global: minimum **$5**.
4. Click **Claim rank** → enter an **email** (receipts + outbid alerts go here), tick **"I understand this is paid placement…"**, click **Pay ₹… · UPI / card**.
5. You land on the **simulated checkout**. Click **Pay with UPI (simulate success)**. (There's also a fail button to test a failed payment.)
6. **Success page**: your rank, confetti, share buttons and the **badge code** for your website.
7. Go back to the board: your row is there, and the activity feed says "*X claimed #N*".

**Raising later:** paste the same link again and choose a higher *new total* — you only pay the difference (minimum raise ₹50 / $1).

**Taking #1:** the #1 price is current #1 + ₹200 (or +5%, whichever is more). Global: +$5 or +5%.

**Ties:** if two listings have paid the same, whoever got there first ranks higher.

---

## 4. Test the "outbid" loop (the heart of the product)

1. Claim a spot as **Company A** with email `a@example.com` (step 3 above), e.g. ₹1,000.
2. Claim again as **Company B** (a different real domain) with email `b@example.com` and a **higher** amount than A.
3. Open **http://localhost:3000/dev/mail** — you'll see:
   - receipts for A and B
   - an **outbid alert** to `a@example.com`: *"B took #… — retake for ₹…"*
4. Open that alert → **Retake** link → a page with the live price to win the spot back → pay → A is back on top.

Faster: on any board, the floating **"Simulate a bid (dev)"** button (bottom-right) makes a random fake bid so you can watch rows slide, ▲▼ arrows and the #1 confetti — open the board in **two browser windows** to see live updates.

---

## 5. The owner dashboard

1. Go to **/login**, enter the email you paid with (e.g. `a@example.com`), click **Email me a login link**.
2. Open **/dev/mail**, click the login email's link → **Continue to my dashboard**.
3. **My listings**: clicks (7 days / 30 days / all-time), rank on each board, **cost per click**, **Raise** button.
4. **Stats & settings** on a listing:
   - rank history + 30-day clicks chart, where visitors came from
   - **Edit listing** (title, tagline, description, logo, category, city) — only the email that first listed it can edit
   - **Outbid alerts**: which alerts, top 3 / top 10, pause 24 h, off
   - **Rank badge** code to paste on your site
   - payment history

Demo owner already in the data: **owner@ledgerly.in** (listing "Ledgerly").

**Clicks:** every "Visit" link on the board is counted. The same visitor clicking again within 30 minutes counts once; bots don't count. Click "Visit" on a listing, then refresh its page — the click count goes up.

---

## 6. The admin console

1. **Stop the dev server** (Ctrl + C) and make yourself an admin (any email works locally — all mail lands in `/dev/mail`):
   ```powershell
   npm run admin:grant -- you@yourcompany.com
   ```
2. `npm run dev` again → open **http://localhost:3000/admin** → log in with that email (link from `/dev/mail`).
3. **Set up 2FA**: scan the QR code with Google Authenticator / Microsoft Authenticator / 1Password on your phone, type the 6-digit code.
4. What to try:
   - **Overview** — today's revenue per board, open reports, stuck payments, errors
   - **Moderation** — report a listing first (bottom of any listing page → *Report this listing*), then **Hide** it (it disappears from the boards, owner gets an email), **Restore** it, or **Remove** it (+ refund)
   - **Ban domain** — blocks new claims from that domain
   - **Payments** — search by email/listing, **Refund** a payment (the rank drops a moment later)
   - **Listings** — search, fix text
   - **Settings** — change prices live (e.g. India minimum ₹199 → ₹249, then try to claim ₹220: refused). Set it back afterwards.
   - **Audit log** — everything you just did

---

## 7. Troubleshooting

| Problem | Fix |
|---|---|
| `Port 3000 is in use` | Another server is running. Close it (Ctrl + C in its terminal), or use another port: `npm run preview -- --port 3001` / `npm run dev -- --port 3001` |
| Phone can't open the site | Phone and PC must be on the same Wi-Fi; use the `192.168…` address printed by `npm run preview`; allow Node.js through Windows Firewall (private networks) |
| Clicking feels slow | You're probably in dev mode — use `npm run preview` for real speed |
| Database errors / "locked" | Two programs have the database open. Stop all dev servers, then try again |
| A page stays on "Loading…" | Refresh. If the tab was in the background for a long time, live updates may pause |
| Want a clean start | Stop the server, delete the folder `F:\bit for a top spot (technotribes)\.data\pglite`, then `npm run db:setup` and `npm run db:demo` |
| Emails never arrive in my inbox | Expected — locally they only appear at `/dev/mail` |

Nothing here charges money or sends real email until we add the Dodo Payments and Resend keys (see "Waiting on you" in `tracker.md`).

## 8. Automatic browser test (claim → pay → rank → alert)

One command clicks through the money path in a real (hidden) browser, like a customer:

```powershell
cd "F:\bit for a top spot (technotribes)\app"
npm run e2e
```

What it does: fresh test database (`.data/e2e`) → production build → opens the site on port 3100 → (1) a new listing pays and takes #1 with a receipt, (2) a rival takes #1 and the old #1 gets an outbid email, (3) a failed payment never reaches the board. Takes about 2½ minutes (30 s with `npm run e2e -- --no-build`). Simulator payments and the dev mailbox only — nothing real.

First time on a new computer: `npm run e2e:install` (the browser is stored inside `app/node_modules`, not in your user folder). GitHub runs the same test on every push.
