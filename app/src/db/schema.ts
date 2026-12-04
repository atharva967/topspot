/**
 * Database schema. Source: techspec.md §4.
 * Money columns are integer MINOR units (cents / paise) stored as bigint, read as JS numbers
 * (max listing total ₹99,99,999 = 999,999,900 paise ≪ 2^53).
 */
import { sql } from "drizzle-orm";
import {
  bigint,
  bigserial,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const money = (name: string) => bigint(name, { mode: "number" });
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
const createdAt = () => ts("created_at").notNull().defaultNow();

export const REGION_VALUES = ["global", "in"] as const;
export const LISTING_STATUS = ["pending", "live", "hidden", "rejected"] as const;
export const LISTING_KINDS = ["web", "x", "instagram", "linkedin", "youtube", "ios", "android", "github"] as const;
export const PAYMENT_STATUS = ["created", "succeeded", "failed", "expired", "refunded", "disputed"] as const;
export const PAYMENT_KINDS = ["new", "raise", "retake", "free_post"] as const;

export type ListingStatus = (typeof LISTING_STATUS)[number];
export type PaymentStatus = (typeof PAYMENT_STATUS)[number];
export type PaymentKind = (typeof PAYMENT_KINDS)[number];

const inList = (col: string, values: readonly string[]) =>
  sql.raw(`${col} in (${values.map((v) => `'${v}'`).join(", ")})`);

// ---------------------------------------------------------------------------

export const tenants = pgTable("tenants", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  createdAt: createdAt(),
});

export const categories = pgTable(
  "categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id),
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    emoji: text("emoji").notNull().default(""),
    sort: integer("sort").notNull().default(0),
  },
  (t) => [uniqueIndex("categories_tenant_slug").on(t.tenantId, t.slug)],
);

export const regionSettings = pgTable("region_settings", {
  region: text("region").primaryKey(),
  settings: jsonb("settings").notNull(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const listings = pgTable(
  "listings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id),
    identityKey: text("identity_key").notNull(),
    kind: text("kind").notNull(),
    url: text("url").notNull(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    tagline: text("tagline"),
    description: text("description"),
    logoUrl: text("logo_url"),
    ogImageUrl: text("og_image_url"),
    categoryId: uuid("category_id").references(() => categories.id),
    city: text("city"),
    status: text("status").notNull().default("pending"),
    /** Why a 'hidden' listing is hidden: 'dispute' (auto, undone when disputes end) or 'admin' (only an admin restores it). */
    hiddenReason: text("hidden_reason"),
    moderation: jsonb("moderation"),
    ownerEmail: text("owner_email").notNull(),
    ownerUserId: text("owner_user_id"),
    verifiedAt: ts("verified_at"),
    freeViaPostUrl: text("free_via_post_url"),
    /** Set when an admin has looked at a flagged listing (moderation queue, step 7). */
    reviewedAt: ts("reviewed_at"),
    reviewedBy: text("reviewed_by"),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("listings_tenant_identity").on(t.tenantId, t.identityKey),
    index("listings_status").on(t.status),
    index("listings_owner_email").on(sql`lower(${t.ownerEmail})`),
    check("listings_status_chk", inList("status", LISTING_STATUS)),
    check("listings_kind_chk", inList("kind", LISTING_KINDS)),
  ],
);

/** All-time running totals per listing per region — updated inside the payment transaction. */
export const listingRegionTotals = pgTable(
  "listing_region_totals",
  {
    listingId: uuid("listing_id").notNull().references(() => listings.id, { onDelete: "cascade" }),
    region: text("region").notNull(),
    totalMinor: money("total_minor").notNull().default(0),
    reachedAt: ts("reached_at").notNull(),
    firstPaidAt: ts("first_paid_at"),
    lastPaidAt: ts("last_paid_at"),
    timesRaised: integer("times_raised").notNull().default(0),
    firstPlaceCount: integer("first_place_count").notNull().default(0),
    firstPlaceSeconds: bigint("first_place_seconds", { mode: "number" }).notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.listingId, t.region] }),
    index("lrt_region_rank").on(t.region, t.totalMinor.desc(), t.reachedAt),
    check("lrt_region_chk", inList("region", REGION_VALUES)),
    check("lrt_total_nonneg", sql`${t.totalMinor} >= 0`),
  ],
);

/** Append-only ledger. */
export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id),
    listingId: uuid("listing_id").notNull().references(() => listings.id),
    region: text("region").notNull(),
    provider: text("provider").notNull().default("dodo"),
    providerCheckoutId: text("provider_checkout_id").unique(),
    providerPaymentId: text("provider_payment_id").unique(),
    amountMinor: money("amount_minor").notNull(),
    currency: text("currency").notNull(),
    kind: text("kind").notNull(),
    status: text("status").notNull().default("created"),
    email: text("email").notNull(),
    termsAcceptedAt: ts("terms_accepted_at").notNull(),
    intent: jsonb("intent"),
    ipHash: text("ip_hash"),
    uaHash: text("ua_hash"),
    ledgerRef: text("ledger_ref").unique(),
    createdAt: createdAt(),
    succeededAt: ts("succeeded_at"),
  },
  (t) => [
    index("payments_region_status_time").on(t.region, t.status, t.succeededAt),
    index("payments_listing_region_status").on(t.listingId, t.region, t.status),
    check("payments_region_chk", inList("region", REGION_VALUES)),
    check("payments_status_chk", inList("status", PAYMENT_STATUS)),
    check("payments_kind_chk", inList("kind", PAYMENT_KINDS)),
    check("payments_currency_chk", sql`${t.currency} in ('USD', 'INR')`),
    check("payments_amount_pos", sql`${t.amountMinor} >= 0`),
  ],
);

export const rankSnapshots = pgTable(
  "rank_snapshots",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    boardKey: text("board_key").notNull(),
    listingId: uuid("listing_id").notNull().references(() => listings.id, { onDelete: "cascade" }),
    rank: integer("rank"),
    scoreMinor: money("score_minor").notNull(),
    causePaymentId: uuid("cause_payment_id").references(() => payments.id),
    isFinal: boolean("is_final").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("rank_snapshots_listing_board_time").on(t.listingId, t.boardKey, t.createdAt)],
);

export const events = pgTable(
  "events",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id),
    region: text("region").notNull(),
    type: text("type").notNull(), // claim|raise|took_first|lost_first|new_listing|day_closed
    listingId: uuid("listing_id").references(() => listings.id, { onDelete: "cascade" }),
    otherListingId: uuid("other_listing_id").references(() => listings.id, { onDelete: "set null" }),
    boardKey: text("board_key"),
    amountMinor: money("amount_minor"),
    payload: jsonb("payload"),
    createdAt: createdAt(),
  },
  (t) => [index("events_region_time").on(t.region, t.createdAt)],
);

export const clicks = pgTable(
  "clicks",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    listingId: uuid("listing_id").notNull().references(() => listings.id, { onDelete: "cascade" }),
    boardKey: text("board_key"),
    region: text("region"),
    ts: ts("ts").notNull().defaultNow(),
    referrerHost: text("referrer_host"),
    country: text("country"),
    uaHash: text("ua_hash"),
    isBot: boolean("is_bot").notNull().default(false),
  },
  (t) => [index("clicks_listing_time").on(t.listingId, t.ts), index("clicks_ts").on(t.ts)],
);

export const clicksDaily = pgTable(
  "clicks_daily",
  {
    listingId: uuid("listing_id").notNull().references(() => listings.id, { onDelete: "cascade" }),
    day: date("day", { mode: "string" }).notNull(),
    region: text("region").notNull(),
    clicks: integer("clicks").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.listingId, t.day, t.region] })],
);

export const alertSubscriptions = pgTable(
  "alert_subscriptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    listingId: uuid("listing_id").notNull().references(() => listings.id, { onDelete: "cascade" }),
    channel: text("channel").notNull(), // email|whatsapp|telegram|webhook
    target: text("target").notNull(),
    rules: jsonb("rules").notNull(),
    verifiedAt: ts("verified_at"),
    mutedUntil: ts("muted_until"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("alert_subs_listing_channel_target").on(t.listingId, t.channel, t.target)],
);

export const alertLog = pgTable(
  "alert_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    subscriptionId: uuid("subscription_id").notNull().references(() => alertSubscriptions.id, { onDelete: "cascade" }),
    eventId: bigint("event_id", { mode: "number" }).references(() => events.id),
    /** Board the alert was about — used to throttle repeat alerts per board. */
    boardKey: text("board_key"),
    causePaymentId: uuid("cause_payment_id").references(() => payments.id),
    sentAt: ts("sent_at").notNull().defaultNow(),
    status: text("status").notNull(), // sent|throttled|failed
  },
  (t) => [index("alert_log_sub_board_time").on(t.subscriptionId, t.boardKey, t.sentAt)],
);

/** Every email we send (receipts, alerts, magic links) — audit trail + the dev mailbox. */
export const emailLog = pgTable(
  "email_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    kind: text("kind").notNull(), // receipt|outbid|magic_link|…
    to: text("to").notNull(),
    subject: text("subject").notNull(),
    html: text("html").notNull(),
    text: text("text").notNull(),
    provider: text("provider").notNull(), // resend|dev
    providerId: text("provider_id"),
    status: text("status").notNull(), // sent|failed
    error: text("error"),
    listingId: uuid("listing_id").references(() => listings.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("email_log_time").on(t.createdAt)],
);

/** Idempotency for provider webhooks (id = Standard Webhooks `webhook-id`). */
export const webhookEvents = pgTable("webhook_events", {
  id: text("id").primaryKey(),
  provider: text("provider").notNull(),
  type: text("type").notNull(),
  payload: jsonb("payload").notNull(),
  receivedAt: ts("received_at").notNull().defaultNow(),
  processedAt: ts("processed_at"),
  error: text("error"),
});

export const reports = pgTable("reports", {
  id: uuid("id").primaryKey().defaultRandom(),
  listingId: uuid("listing_id").notNull().references(() => listings.id, { onDelete: "cascade" }),
  reason: text("reason").notNull(),
  details: text("details"),
  reporterIpHash: text("reporter_ip_hash"),
  createdAt: createdAt(),
  resolvedAt: ts("resolved_at"),
  resolvedBy: text("resolved_by"),
  /** approved | hidden | rejected | banned */
  resolution: text("resolution"),
});

export const bannedHosts = pgTable("banned_hosts", {
  host: text("host").primaryKey(),
  reason: text("reason").notNull(),
  createdAt: createdAt(),
});

export const auditLog = pgTable("audit_log", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  actor: text("actor").notNull(),
  action: text("action").notNull(),
  target: text("target"),
  data: jsonb("data"),
  createdAt: createdAt(),
});

// ---------------------------------------------------------------------------
// Owner accounts (step 5): passwordless magic-link login.
// Tokens and session ids are stored only as SHA-256 hashes.

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(), // always lower-case
  role: text("role").notNull().default("owner"), // owner|admin
  createdAt: createdAt(),
  lastLoginAt: ts("last_login_at"),
  /** Admin 2FA (TOTP). The secret is AES-256-GCM encrypted; last step blocks code replay. */
  totpSecretEnc: text("totp_secret_enc"),
  totpEnabledAt: ts("totp_enabled_at"),
  totpLastStep: integer("totp_last_step"),
});

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(), // sha256(session token)
    userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    expiresAt: ts("expires_at").notNull(),
    ipHash: text("ip_hash"),
    uaHash: text("ua_hash"),
    /** When this session passed the admin 2FA check. */
    mfaAt: ts("mfa_at"),
  },
  (t) => [index("sessions_user").on(t.userId)],
);

export const loginTokens = pgTable(
  "login_tokens",
  {
    id: text("id").primaryKey(), // sha256(magic-link token)
    email: text("email").notNull(),
    nextPath: text("next_path"),
    createdAt: createdAt(),
    expiresAt: ts("expires_at").notNull(),
    usedAt: ts("used_at"),
    ipHash: text("ip_hash"),
  },
  (t) => [index("login_tokens_email_time").on(t.email, t.createdAt)],
);

/**
 * Fixed-window counters for public abuse limits (src/server/security/rate-limit.ts).
 * key = "<limit>:<hashed subject>:<window number>"; rows past expires_at are pruned by the daily cron.
 */
export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").primaryKey(),
    count: integer("count").notNull().default(0),
    expiresAt: ts("expires_at").notNull(),
  },
  (t) => [index("rate_limits_expires").on(t.expiresAt)],
);
