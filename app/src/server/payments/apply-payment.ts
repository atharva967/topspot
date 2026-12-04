/**
 * Applies provider events to the ledger and boards — techspec.md §7.3.
 *
 * Guarantees:
 *  - idempotent: each webhook delivery id is processed once (webhook_events PK); each payment
 *    is counted once (status check under row lock)
 *  - serialized per region (pg_advisory_xact_lock) so concurrent payments can't corrupt ranks
 *  - ranks only change on a verified `payment.succeeded`; refunds and disputes remove money,
 *    a won dispute puts it back
 *  - side effects (cache, live updates, emails, alerts) run AFTER commit via `afterCommit`
 */
import { createHmac } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { auditLog, categories, events, listingRegionTotals, listings, payments, rankSnapshots, webhookEvents } from "@/db/schema";
import { REGIONS, type CitySlug, type RegionCode } from "../config/regions";
import { bannedHostFor } from "../listings/moderation";
import { getStandingsByKey } from "../ranking/board-query";
import { diffRanks, type RankChange, type RankedStanding } from "../ranking/standings";
import { affectedBoardKeys, localDate } from "../ranking/windows";
import type { ProviderEvent } from "./provider";

type Tx = Db;

export interface BoardChange {
  boardKey: string;
  changes: RankChange[];
  newLeader: string | null;
  previousLeader: string | null;
}

export type ApplyResult =
  | { status: "duplicate" }
  | { status: "ignored"; reason: string }
  | { status: "flagged"; reason: string; paymentId?: string }
  | {
      status: "applied";
      action: "succeeded" | "failed" | "refunded" | "dispute_opened" | "dispute_won" | "dispute_lost";
      paymentId: string;
      listingId: string;
      region: RegionCode;
      boards: BoardChange[];
    };

export interface ApplyDeps {
  db: Db;
  ledgerSecret: string;
  now?: () => Date;
  /** Runs after a successful commit (Redis/SSE/emails/alerts in later steps). Errors are logged, never thrown. */
  afterCommit?: (result: Extract<ApplyResult, { status: "applied" }>) => Promise<void>;
}

export function ledgerRef(providerPaymentId: string, secret: string): string {
  return createHmac("sha256", secret).update(providerPaymentId).digest("hex").slice(0, 12);
}

async function lockRegion(tx: Tx, region: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`topspot:region:${region}`}))`);
}

async function boardKeysFor(tx: Tx, listingId: string, region: RegionCode, at: Date): Promise<string[]> {
  const [row] = await tx
    .select({ city: listings.city, categorySlug: categories.slug })
    .from(listings)
    .leftJoin(categories, eq(categories.id, listings.categoryId))
    .where(eq(listings.id, listingId));
  return affectedBoardKeys({
    region,
    timezone: REGIONS[region].timezone,
    categorySlug: row?.categorySlug ?? null,
    city: (row?.city as CitySlug | null) ?? null,
    at,
  });
}

async function snapshot(tx: Tx, tenantId: string, keys: string[]): Promise<Map<string, RankedStanding[]>> {
  const out = new Map<string, RankedStanding[]>();
  for (const k of keys) out.set(k, await getStandingsByKey(tx, tenantId, k));
  return out;
}

/** Diff before/after, write rank_snapshots + took_first/lost_first events. */
async function recordRankChanges(
  tx: Tx,
  args: { tenantId: string; region: RegionCode; paymentId: string; before: Map<string, RankedStanding[]>; after: Map<string, RankedStanding[]>; now: Date },
): Promise<BoardChange[]> {
  const result: BoardChange[] = [];
  for (const [key, afterList] of args.after) {
    const beforeList = args.before.get(key) ?? [];
    const changes = diffRanks(beforeList, afterList);
    const previousLeader = beforeList[0]?.listingId ?? null;
    const newLeader = afterList[0]?.listingId ?? null;
    result.push({ boardKey: key, changes, newLeader, previousLeader });
    if (!changes.length) continue;

    const scoreOf = new Map(afterList.map((s) => [s.listingId, s.totalMinor]));
    await tx.insert(rankSnapshots).values(
      changes.map((c) => ({
        boardKey: key,
        listingId: c.listingId,
        rank: c.after,
        scoreMinor: scoreOf.get(c.listingId) ?? 0,
        causePaymentId: args.paymentId,
        createdAt: args.now,
      })),
    );
    if (newLeader && newLeader !== previousLeader) {
      await tx.insert(events).values({
        tenantId: args.tenantId,
        region: args.region,
        type: "took_first",
        listingId: newLeader,
        otherListingId: previousLeader,
        boardKey: key,
        amountMinor: afterList[0].totalMinor,
        createdAt: args.now,
      });
      if (previousLeader) {
        await tx.insert(events).values({
          tenantId: args.tenantId,
          region: args.region,
          type: "lost_first",
          listingId: previousLeader,
          otherListingId: newLeader,
          boardKey: key,
          createdAt: args.now,
        });
      }
      if (key === `${args.region}:all`) {
        await tx
          .update(listingRegionTotals)
          .set({ firstPlaceCount: sql`${listingRegionTotals.firstPlaceCount} + 1` })
          .where(and(eq(listingRegionTotals.listingId, newLeader), eq(listingRegionTotals.region, args.region)));
      }
    }
  }
  return result;
}

async function adjustTotals(tx: Tx, listingId: string, region: RegionCode, deltaMinor: number, now: Date, isRaise: boolean) {
  if (deltaMinor > 0) {
    await tx
      .insert(listingRegionTotals)
      .values({ listingId, region, totalMinor: deltaMinor, reachedAt: now, firstPaidAt: now, lastPaidAt: now, timesRaised: 0 })
      .onConflictDoUpdate({
        target: [listingRegionTotals.listingId, listingRegionTotals.region],
        set: {
          totalMinor: sql`${listingRegionTotals.totalMinor} + ${deltaMinor}`,
          reachedAt: now,
          lastPaidAt: now,
          firstPaidAt: sql`coalesce(${listingRegionTotals.firstPaidAt}, ${now.toISOString()}::timestamptz)`,
          timesRaised: isRaise ? sql`${listingRegionTotals.timesRaised} + 1` : listingRegionTotals.timesRaised,
        },
      });
  } else if (deltaMinor < 0) {
    await tx
      .update(listingRegionTotals)
      .set({ totalMinor: sql`greatest(${listingRegionTotals.totalMinor} + ${deltaMinor}, 0)` })
      .where(and(eq(listingRegionTotals.listingId, listingId), eq(listingRegionTotals.region, region)));
  }
}

// ---------------------------------------------------------------------------

export async function applyProviderEvent(deps: ApplyDeps, provider: string, event: ProviderEvent): Promise<ApplyResult> {
  const { db } = deps;
  const now = deps.now?.() ?? new Date();

  // 1. Idempotency on the delivery id.
  const inserted = await db
    .insert(webhookEvents)
    .values({ id: `${provider}:${event.eventId}`, provider, type: event.rawType, payload: event.payload as object, receivedAt: now })
    .onConflictDoNothing()
    .returning({ id: webhookEvents.id });
  if (!inserted.length) {
    const [prev] = await db.select().from(webhookEvents).where(eq(webhookEvents.id, `${provider}:${event.eventId}`));
    if (prev?.processedAt) return { status: "duplicate" };
    // previously failed mid-way → process again (all steps below are idempotent)
  }

  let result: ApplyResult;
  try {
    result = await dispatch(deps, event, now);
    await db.update(webhookEvents).set({ processedAt: new Date(), error: null }).where(eq(webhookEvents.id, `${provider}:${event.eventId}`));
  } catch (err) {
    await db
      .update(webhookEvents)
      .set({ error: (err as Error).message.slice(0, 1000) })
      .where(eq(webhookEvents.id, `${provider}:${event.eventId}`));
    throw err; // → 500 so the provider retries
  }

  if (result.status === "applied" && deps.afterCommit) {
    try {
      await deps.afterCommit(result);
    } catch (err) {
      console.error("afterCommit failed", err);
    }
  }
  return result;
}

async function dispatch(deps: ApplyDeps, event: ProviderEvent, now: Date): Promise<ApplyResult> {
  switch (event.type) {
    case "payment.succeeded":
      return applySucceeded(deps, event, now);
    case "payment.failed":
      return applyFailed(deps.db, event);
    case "refund.succeeded":
      return applyRemoval(deps, event.providerPaymentId, "refunded", now);
    case "dispute.opened":
      return applyRemoval(deps, event.providerPaymentId, "dispute_opened", now);
    case "dispute.lost":
      return applyRemoval(deps, event.providerPaymentId, "dispute_lost", now);
    case "dispute.won":
      return applyDisputeWon(deps, event.providerPaymentId, now);
    default:
      return { status: "ignored", reason: `unhandled event ${event.rawType}` };
  }
}

async function findPayment(db: Db, by: { paymentId: string | null; checkoutId: string | null; providerPaymentId?: string | null }) {
  const uuid = /^[0-9a-f-]{36}$/i;
  if (by.paymentId && uuid.test(by.paymentId)) {
    const [p] = await db.select().from(payments).where(eq(payments.id, by.paymentId));
    if (p) return p;
  }
  if (by.checkoutId) {
    const [p] = await db.select().from(payments).where(eq(payments.providerCheckoutId, by.checkoutId));
    if (p) return p;
  }
  if (by.providerPaymentId) {
    const [p] = await db.select().from(payments).where(eq(payments.providerPaymentId, by.providerPaymentId));
    if (p) return p;
  }
  return undefined;
}

/**
 * A verified event that matches no payment row is real money (or a real refund/dispute) we can't place.
 * Never drop it silently: record it in the audit log so an admin sees it and can credit or refund by hand.
 */
async function flagUnmatched(db: Db, action: string, providerPaymentId: string, extra: Record<string, unknown> = {}): Promise<ApplyResult> {
  const reason = `no payment for provider payment ${providerPaymentId}`;
  await db.insert(auditLog).values({ actor: "webhook", action, target: providerPaymentId, data: { reason, ...extra } });
  console.error(`[payments] ${action}: ${reason}`);
  return { status: "flagged", reason };
}

async function applySucceeded(deps: ApplyDeps, event: Extract<ProviderEvent, { type: "payment.succeeded" }>, now: Date): Promise<ApplyResult> {
  const found = await findPayment(deps.db, event);
  if (!found) {
    return flagUnmatched(deps.db, "payment_unmatched", event.providerPaymentId, {
      checkoutId: event.checkoutId,
      paymentId: event.paymentId,
      totalAmountMinor: event.totalAmountMinor,
      currency: event.currency,
    });
  }

  return deps.db.transaction(async (tx) => {
    await lockRegion(tx, found.region);
    const [p] = await tx.select().from(payments).where(eq(payments.id, found.id)).for("update");
    const region = p.region as RegionCode;

    if (p.status === "succeeded" || p.status === "refunded" || p.status === "disputed") {
      return { status: "ignored" as const, reason: `payment already ${p.status}` };
    }
    // The payment must come from the checkout session we created for this bid. Anyone can see their own bid id
    // (it's in the /success URL), so the metadata id alone must not be enough to credit a payment made elsewhere.
    if (p.providerCheckoutId && event.checkoutId !== p.providerCheckoutId) {
      const reason = `checkout mismatch: got ${event.checkoutId ?? "none"}, expected ${p.providerCheckoutId}`;
      await tx.insert(auditLog).values({ actor: "webhook", action: "payment_checkout_mismatch", target: p.id, data: { reason, providerPaymentId: event.providerPaymentId } });
      return { status: "flagged" as const, reason, paymentId: p.id };
    }
    // Merchant-of-record totals may include tax, so they can only be >= our bid amount.
    if (event.currency.toUpperCase() !== p.currency || event.totalAmountMinor < p.amountMinor) {
      const reason = `amount/currency mismatch: got ${event.totalAmountMinor} ${event.currency}, expected ${p.amountMinor} ${p.currency}`;
      await tx.insert(auditLog).values({ actor: "webhook", action: "payment_mismatch", target: p.id, data: { reason, providerPaymentId: event.providerPaymentId } });
      return { status: "flagged" as const, reason, paymentId: p.id };
    }

    const [listing] = await tx.select().from(listings).where(eq(listings.id, p.listingId));
    // A domain banned after this checkout opened must not go live just because the payment arrives later.
    const bannedHost = listing.status === "pending" ? await bannedHostFor(tx, listing.url) : null;
    const keys = await boardKeysFor(tx, p.listingId, region, now);
    const before = await snapshot(tx, p.tenantId, keys);

    await tx
      .update(payments)
      .set({
        status: "succeeded",
        providerPaymentId: event.providerPaymentId,
        providerCheckoutId: p.providerCheckoutId ?? event.checkoutId,
        succeededAt: now,
        ledgerRef: ledgerRef(event.providerPaymentId, deps.ledgerSecret),
      })
      .where(eq(payments.id, p.id));
    await adjustTotals(tx, p.listingId, region, p.amountMinor, now, p.kind !== "new");
    if (listing.status === "pending" && bannedHost) {
      // Money is real, so the payment is recorded, but the listing is held back for an admin:
      // it shows in the moderation queue, where "Remove + refund" gives the money back.
      const moderation = (listing.moderation ?? {}) as { reasons?: string[] };
      await tx
        .update(listings)
        .set({
          status: "hidden",
          hiddenReason: "admin",
          ownerEmail: p.email,
          reviewedAt: null,
          moderation: { ...moderation, verdict: "review", reasons: [...(moderation.reasons ?? []), `banned host at payment: ${bannedHost}`] },
          updatedAt: now,
        })
        .where(eq(listings.id, listing.id));
      await tx.insert(auditLog).values({ actor: "webhook", action: "payment_on_banned_host", target: p.id, data: { listingId: listing.id, host: bannedHost, providerPaymentId: event.providerPaymentId } });
    } else if (listing.status === "pending") {
      // Ownership goes to whoever pays first, never to someone who only started (and abandoned) a claim.
      await tx.update(listings).set({ status: "live", ownerEmail: p.email, updatedAt: now }).where(eq(listings.id, listing.id));
    }

    if (bannedHost) {
      return { status: "flagged" as const, reason: `listing held: banned host ${bannedHost}`, paymentId: p.id };
    }
    const after = await snapshot(tx, p.tenantId, keys);
    await tx.insert(events).values({
      tenantId: p.tenantId,
      region,
      type: listing.status === "pending" ? "new_listing" : p.kind === "new" ? "claim" : "raise",
      listingId: p.listingId,
      boardKey: `${region}:all`,
      amountMinor: p.amountMinor,
      payload: { paymentId: p.id, day: localDate(now, REGIONS[region].timezone) },
      createdAt: now,
    });
    const boards = await recordRankChanges(tx, { tenantId: p.tenantId, region, paymentId: p.id, before, after, now });
    return { status: "applied" as const, action: "succeeded" as const, paymentId: p.id, listingId: p.listingId, region, boards };
  });
}

async function applyFailed(db: Db, event: Extract<ProviderEvent, { type: "payment.failed" }>): Promise<ApplyResult> {
  const p = await findPayment(db, event);
  if (!p) return { status: "ignored", reason: "unknown payment" };
  const updated = await db
    .update(payments)
    .set({ status: "failed" })
    .where(and(eq(payments.id, p.id), eq(payments.status, "created")))
    .returning({ id: payments.id });
  if (!updated.length) return { status: "ignored", reason: `payment already ${p.status}` };
  return { status: "applied", action: "failed", paymentId: p.id, listingId: p.listingId, region: p.region as RegionCode, boards: [] };
}

/** Refund or dispute: money leaves the boards (if it was counted). */
async function applyRemoval(
  deps: ApplyDeps,
  providerPaymentId: string,
  action: "refunded" | "dispute_opened" | "dispute_lost",
  now: Date,
): Promise<ApplyResult> {
  const found = await findPayment(deps.db, { paymentId: null, checkoutId: null, providerPaymentId });
  if (!found) return flagUnmatched(deps.db, `payment_${action}_unmatched`, providerPaymentId);

  return deps.db.transaction(async (tx) => {
    await lockRegion(tx, found.region);
    const [p] = await tx.select().from(payments).where(eq(payments.id, found.id)).for("update");
    const region = p.region as RegionCode;
    const nextStatus = action === "dispute_opened" ? "disputed" : "refunded";
    if (p.status === nextStatus || (p.status === "refunded" && action !== "refunded")) {
      return { status: "ignored" as const, reason: `payment already ${p.status}` };
    }
    const wasCounted = p.status === "succeeded";
    const keys = wasCounted ? await boardKeysFor(tx, p.listingId, region, p.succeededAt ?? now) : [];
    const before = await snapshot(tx, p.tenantId, keys);

    await tx.update(payments).set({ status: nextStatus }).where(eq(payments.id, p.id));
    if (wasCounted) await adjustTotals(tx, p.listingId, region, -p.amountMinor, now, false);
    if (action === "dispute_opened") {
      await tx
        .update(listings)
        .set({ status: "hidden", hiddenReason: "dispute", updatedAt: now })
        .where(and(eq(listings.id, p.listingId), eq(listings.status, "live")));
    }
    await tx.insert(auditLog).values({ actor: "webhook", action: `payment_${action}`, target: p.id, data: { providerPaymentId, wasCounted } });

    const after = await snapshot(tx, p.tenantId, keys);
    const boards = await recordRankChanges(tx, { tenantId: p.tenantId, region, paymentId: p.id, before, after, now });
    return { status: "applied" as const, action, paymentId: p.id, listingId: p.listingId, region, boards };
  });
}

async function applyDisputeWon(deps: ApplyDeps, providerPaymentId: string, now: Date): Promise<ApplyResult> {
  const found = await findPayment(deps.db, { paymentId: null, checkoutId: null, providerPaymentId });
  if (!found) return flagUnmatched(deps.db, "payment_dispute_won_unmatched", providerPaymentId);

  return deps.db.transaction(async (tx) => {
    await lockRegion(tx, found.region);
    const [p] = await tx.select().from(payments).where(eq(payments.id, found.id)).for("update");
    if (p.status !== "disputed") return { status: "ignored" as const, reason: `payment is ${p.status}` };
    const region = p.region as RegionCode;

    // The listing is still hidden in "before"; it reappears (with this money) in "after".
    await tx.update(payments).set({ status: "succeeded" }).where(eq(payments.id, p.id));
    const [openDisputes] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(payments)
      .where(and(eq(payments.listingId, p.listingId), eq(payments.status, "disputed")));
    const keys = await boardKeysFor(tx, p.listingId, region, p.succeededAt ?? now);
    const before = await snapshot(tx, p.tenantId, keys);
    await adjustTotals(tx, p.listingId, region, p.amountMinor, p.succeededAt ?? now, false);
    if (openDisputes.n === 0) {
      // Only undo a hide that the dispute itself caused. A listing an admin hid (or a banned domain) stays hidden.
      await tx
        .update(listings)
        .set({ status: "live", hiddenReason: null, updatedAt: now })
        .where(and(eq(listings.id, p.listingId), eq(listings.status, "hidden"), eq(listings.hiddenReason, "dispute")));
    }
    await tx.insert(auditLog).values({ actor: "webhook", action: "payment_dispute_won", target: p.id, data: { providerPaymentId } });
    const after = await snapshot(tx, p.tenantId, keys);
    const boards = await recordRankChanges(tx, { tenantId: p.tenantId, region, paymentId: p.id, before, after, now });
    return { status: "applied" as const, action: "dispute_won" as const, paymentId: p.id, listingId: p.listingId, region, boards };
  });
}
