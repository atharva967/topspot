# App Flow — TopSpot (Global + India)

| | |
|---|---|
| **Status** | v1.0 for MVP · 30 Nov 2026 |
| **Related** | `prd.md` (what & why, feature IDs F-xx) · `techspec.md` (how) |

Diagrams use Mermaid (renders on GitHub and in most Markdown viewers).

---

## 1. Site map

```mermaid
flowchart LR
  ROOT["/ (auto-detect region)"] -->|IN visitor| IN["/in — India All-time"]
  ROOT -->|everyone else| GL["/global — Global All-time"]

  subgraph INB["India board ₹"]
    IN --> INT["/in/today"]
    IN --> INC["/in/c/[category]"]
    IN --> INCITY["/in/city/[city]"]
    IN --> INDAY["/in/day/[date]"]
  end
  subgraph GLB["Global board $"]
    GL --> GLT["/global/today"]
    GL --> GLC["/global/c/[category]"]
    GL --> GLDAY["/global/day/[date]"]
  end

  IN & GL --> P["/p/[slug] — listing page"]
  IN & GL --> CLAIM["/claim — claim form"]
  CLAIM --> DODO(["Dodo hosted checkout"])
  DODO --> SUCCESS["/success?pid="]
  P --> GO["/go/[slug] → product website"]

  IN & GL --> LEDGER["/ledger"] & ABOUT["/about"] & SEARCH["/search"]
  IN & GL --> LEGAL["/rules · /faq · /terms · /privacy · /refunds"]

  LOGIN["/login (magic link)"] --> DASH["/dashboard"]
  DASH --> DL["/dashboard/[listing]"] --> DLS["/dashboard/[listing]/alerts"]
  DASH --> DP["/dashboard/payments"]

  ADMINL["/admin (admin + 2FA)"] --> AQ["/admin/moderation"] & AP["/admin/payments"] & AS["/admin/settings"] & AL["/admin/listings"]
```

---

## 2. Global layout (every public page)

```
┌──────────────────────────────────────────────────────────────────────┐
│ LOGO   [🇮🇳 India ₹ | 🌍 Global $]   ● 23 online · ₹4.2L raised   Search  ☾ │  ← header
├──────────────────────────────────────────────────────────────────────┤
│ [All-time] [Today ⏱ 06:12:44 left] [Categories ▾] [Cities ▾ (India)] │  ← board tabs
├───────────────────────────────────────────────┬──────────────────────┤
│                                               │ Today's #1           │
│   main content                                │ Activity feed (live) │
│                                               │ Top in your city     │
├───────────────────────────────────────────────┴──────────────────────┤
│ Rules · FAQ · Ledger · About · Terms · Privacy · Refunds · Contact   │  ← footer
└──────────────────────────────────────────────────────────────────────┘
```
- Mobile: tabs become a horizontal scroll strip; sidebar moves below the board; a sticky bottom bar shows **"Take #1 for ₹2,600"**.
- Region switcher keeps the same view (e.g. `/in/today` ↔ `/global/today`) and stores the choice in a cookie.

---

## 3. Screens

### 3.1 Board page (`/in`, `/global`, `/…/today`, `/…/c/x`, `/in/city/x`) — F-01…F-09, F-22, F-23
```
        Claim #1 for  [−]  ₹2,600  [+]
  ┌───────────────────────────────┐ ┌───────────────┐ ┌──────────────┐
  │ 🔗 Paste URL or @handle        │ │ Category ▾    │ │ Claim rank → │
  └───────────────────────────────┘ └───────────────┘ └──────────────┘
         "Places you #1 today · #14 all-time · #2 in Bengaluru"

  #1  [logo] Acme — AI invoices for Indian SMBs          ₹2,400
       SaaS · Bengaluru · 1,204 clicks · CPC ₹2 · held #1 3d 4h · ✓ verified
       ₹2,600 to take #1                                   [Visit] [details]
  #2  [logo] …                                              ₹1,900
       ₹550 to overtake                                    …
  …
  [Load more]                               Free listings (via post) ▾
```
- Row click → `/p/[slug]`; logo/title click → `/go/[slug]` (new tab).
- "₹X to overtake" on each row opens the claim box pre-filled with that amount (for a new listing it shows the full amount; for the row owner it shows the difference).
- Live: SSE updates re-order rows with animation; toast "Acme just took #1".

### 3.2 Claim (`/claim`, also inline on board pages) — F-10…F-14
Single screen, 4 steps visible at once:
1. **What** — URL/handle input → shows fetched logo + title + tagline (editable) or an error with the reason.
2. **Where** — region (pre-selected), category (AI-suggested), city (India, optional).
3. **How much** — stepper + chips [+₹100] [+₹500] [Take #1] → live preview of ranks on every board; if the listing already exists: "You're #5 with ₹1,200 · pay ₹800 more to reach ₹2,000".
4. **Pay** — email, ☐ "I agree to the Rules & Terms (paid placement, no refund if outbid)", button **"Pay ₹800"** → Dodo checkout.

Arrived via retake link → step 1–2 locked to the listing, amount = live minimum to retake, banner "You lost #1 to Zeta 4 min ago".

### 3.3 Checkout (Dodo hosted)
India: UPI QR/intent, RuPay/Visa/Mastercard, Apple Pay · Global: cards, Apple/Google Pay. Returns to `/success?pid=`.

### 3.4 Success (`/success?pid=`) — F-15
States: **Confirming…** (spinner, polls) → **You're #3 on India · Today 🎉** (rank card image, Share to X / LinkedIn / WhatsApp / copy link, "Add to your site" badge snippet, "Alerts are on for {email}" + manage link) → or **Taking longer than usual** ("we'll email you as soon as it's confirmed") → or **Payment failed** (retry button).

### 3.5 Listing page (`/p/[slug]`) — F-19
Header (logo, title, tagline, Visit button, verified badge), rank cards per board ("#3 of 412 in SaaS · India"), stats (total paid per region, clicks, CPC, times raised, held #1 total), rank-history sparkline, "How much to outrank Acme?" FAQ, neighbours (#2, #4), Report link, CTA "List yours from ₹199 / $5".

### 3.6 Owner dashboard (`/dashboard`, magic link) — F-17, F-18, F-20
- **Overview:** each listing as a card — current ranks, clicks (7 d), CPC, "Raise" button.
- **Listing detail:** clicks chart (30 d), rank history per board, referrers/countries, edit tagline/logo/category/city, badge embed code, payment history + invoices (from Dodo).
- **Alerts:** toggles (lost #1 · left top 3 · left top 10 · lost today's crown), channels (email now; WhatsApp/Telegram P1), mute 24 h.

### 3.7 Ledger (`/ledger`) — F-21
Table: time · region · listing · amount · type (new/raise/retake) · ref hash. Totals per region at the top (same numbers as header counters). CSV download.

### 3.8 Admin (`/admin`) — F-27, F-29, F-31
Moderation queue (AI flags, reports) with Approve / Hide / Reject+Refund / Ban host · Payments (search, status, refund, reconcile issues) · Listings (edit, merge duplicates) · Settings (region rules, categories, cities, seasonal boards, feature flags) · Audit log.

---

## 4. Core user flows

### 4.1 First-time buyer (India, mobile) — the money path
```mermaid
sequenceDiagram
  actor U as Founder (mobile)
  participant W as TopSpot web
  participant S as Server (actions/API)
  participant D as Dodo Payments
  participant DB as Postgres + Redis

  U->>W: Opens link from WhatsApp → lands on /in (auto India)
  W-->>U: Board + "Claim #1 for ₹2,600"
  U->>W: Pastes "acme.in"
  W->>S: resolveListing(acme.in)
  S-->>W: logo, title, category=SaaS, not on board yet
  U->>W: Sets ₹999, city Bengaluru
  W->>S: GET /api/claim-preview
  S-->>W: "#4 today · #31 all-time · #2 Bengaluru"
  U->>W: Email + Terms ✓ → "Pay ₹999"
  W->>S: startClaim(...)
  S->>S: normalize · metadata · moderation · rules
  S->>DB: listing (pending) + payment (created)
  S->>D: create checkout (₹999, metadata.paymentId)
  S-->>W: checkout URL
  W->>D: redirect
  U->>D: Pays by UPI
  D-->>W: redirect /success?pid=…
  D->>S: webhook payment.succeeded
  S->>DB: apply payment (lock · totals · ranks · events)
  S-->>W: SSE rank_update to all viewers
  W-->>U: "You're #4 on India · Today 🎉" + share card
  S-->>U: Receipt email (alerts on)
```

### 4.2 Raise an existing listing (pay the difference)
```mermaid
flowchart LR
  A[Owner enters same URL/handle<br/>or clicks Raise in dashboard] --> B{Listing exists in this region?}
  B -- yes --> C["Show current total ₹1,200 (#5)<br/>Pick new total ≥ ₹1,250"]
  C --> D["Charge = new total − current<br/>e.g. ₹800 → ₹2,000"]
  D --> E[Checkout → webhook] --> F[Total ₹2,000 · rank recalculated]
  B -- "no (first time in this region)" --> G["New bid ≥ region minimum<br/>(₹199 / $5)"] --> E
```
Someone **else** entering the same URL is treated as the same listing: their payment adds to that listing's total (funding someone else's listing is allowed, ownership doesn't change). Only the verified owner can edit it.

### 4.3 Outbid alert → one-click retake (retention loop, F-17)
```mermaid
sequenceDiagram
  actor B as Buyer B (new)
  actor A as Buyer A (was #1)
  participant S as Server
  participant E as Email / WhatsApp

  B->>S: Pays ₹2,700 (webhook succeeded)
  S->>S: before: A #1 · after: B #1, A #2
  S->>S: events: took_first(B), lost_first(A) · throttle check
  S->>E: Alert to A: "Zeta took #1 on India All-time. Retake for ₹2,900"
  E-->>A: Email with signed Retake link (valid 72 h)
  A->>S: Opens /claim?l=A&b=in:all&t=1&sig=…
  S->>S: verify signature · recompute live price
  S-->>A: Claim screen pre-filled (pay difference ₹500)
  A->>S: Pays → webhook → A back to #1 → alert to B
```

### 4.4 Owner login & dashboard
```mermaid
flowchart LR
  L["/login: enter email"] --> M[Magic link email, 15-min single-use] --> V{email has listings?}
  V -- yes --> D["/dashboard: listings, clicks, CPC"]
  V -- no --> E["Empty state: 'List your product from ₹199/$5'"]
  D --> X[Edit listing] & Y[Alert settings] & Z[Raise] & BADGE[Copy badge code]
```
Ownership = email used at checkout. Verified badge (P1) adds DNS/meta/bio proof; a verified owner can claim a listing first paid by someone else.

### 4.5 Visitor browsing & clicking
```mermaid
flowchart LR
  V[Visitor lands from X / search / directory] --> R{Region}
  R --> B[Board] --> T[Tabs: Today / Category / City]
  B --> P[Listing page] --> G["/go/slug → 302 to product (+utm)"]
  B --> G
  P --> C["CTA: 'List yours'"] --> CL[Claim flow]
```

### 4.6 Free listing via public post (F-16)
Claim screen → "List free instead" → we show a pre-written post with the board link → user posts on X/LinkedIn and pastes the post URL → server checks the post contains our domain (oEmbed/fetch) → listing `live` in the **Free** section (below all paid rows, not ranked) → nudge: "Move into the ranked board from ₹199".

### 4.7 Admin moderation
```mermaid
flowchart TD
  IN1[AI flagged 'review'] --> Q[Moderation queue]
  IN2[User report] --> Q
  IN3[Safe Browsing hit on weekly re-check] --> Q
  Q --> A1[Approve → stays live]
  Q --> A2[Hide → off boards, owner emailed]
  Q --> A3["Reject + refund (our policy: rule-abiding? → full refund)"]
  Q --> A4[Ban host → future submissions blocked]
  A2 & A3 & A4 --> LOG[audit_log]
```

### 4.8 Day close (Today board reset)
```mermaid
sequenceDiagram
  participant C as Cron (00:00 IST / 00:00 UTC)
  participant S as Server
  participant DB as Postgres/Redis
  C->>S: close-day (region)
  S->>DB: freeze today's ranks → /in/day/2026-12-15
  S->>DB: event day_closed (winner)
  S->>S: winner card image + social post (P1) + digest emails
  S->>DB: new Today key starts empty (all-time unchanged)
```

---

## 5. State machines

### 5.1 Listing
```mermaid
stateDiagram-v2
  [*] --> pending: startClaim (checkout created)
  pending --> live: first payment.succeeded
  pending --> [*]: no payment in 7 days (deleted)
  live --> hidden: admin hide / dispute opened
  hidden --> live: admin restore / dispute won
  live --> rejected: admin reject (refund per policy)
  hidden --> rejected
```

### 5.2 Payment
```mermaid
stateDiagram-v2
  [*] --> created: checkout session created
  created --> succeeded: webhook payment.succeeded
  created --> failed: webhook payment.failed
  created --> expired: no result after 2 h
  succeeded --> refunded: refund.succeeded
  succeeded --> disputed: dispute.opened
  disputed --> succeeded: dispute.won
  disputed --> refunded: dispute.lost
```
Only `succeeded` payments count towards ranks.

---

## 6. Notifications (touchpoints)

| Trigger | Channel | Content |
|---|---|---|
| Payment succeeded | Email | Receipt, new ranks, share link, badge code, alerts on |
| Lost #1 / left top 3 / lost today's crown | Email (+WhatsApp/Telegram P1) | Who passed you, by how much, **Retake** button with live price |
| Payment pending > 5 min | Email | "We're confirming your payment" |
| Listing hidden / rejected | Email | Reason, refund info, appeal link |
| Weekly (Mon) | Email | Clicks, CPC, rank changes, "₹X keeps you in top 3" |
| Login | Email | Magic link (15 min) |

---

## 7. Edge cases & how the app behaves

| Case | Behaviour |
|---|---|
| Someone pays more while I'm in checkout | My payment still lands; I get whatever rank my total reaches at confirmation (stated in Rules + success page shows the real rank) |
| Same URL submitted by two people | Same listing; both payments add to it |
| `www.acme.com/?ref=x` vs `acme.com` | Same identity (`web:acme.com`) |
| Short link (bit.ly) | Resolved to the final URL; that becomes the identity |
| Webhook arrives twice | Second one ignored (idempotent) |
| Webhook arrives before the user returns | Success page immediately shows the confirmed rank |
| User closes tab after paying | Webhook still applies the payment; receipt email confirms |
| Payment in INR on Global board? | Not possible — region fixes the currency; India listings that want Global pay in USD on `/global` |
| Midnight during checkout | Payment counts in the Today window of `succeeded_at` (rules page says so) |
| Listing site goes down / becomes malicious | Weekly re-check → moderation queue → hide |
| Bid above max | Rejected in UI and server |
| Dispute/chargeback | Payment excluded from totals, listing hidden until resolved |

---

## 8. Analytics events (product funnel)
`board_view {region, board}` → `claim_input {kind}` → `claim_preview {amount, rank}` → `claim_start {amount}` → `checkout_redirect` → `payment_succeeded {amount, region}` → `share_click {network}` · `badge_copy` · `alert_retake_open` → `alert_retake_paid` · `listing_click {slug, board}`.
