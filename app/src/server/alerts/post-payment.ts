/**
 * Work that runs AFTER a payment commits (techspec §7.3 "after commit"):
 *  1. subscribe the payer to outbid alerts for this listing (default rules)
 *  2. email a receipt
 *  3. alert everyone this payment pushed down
 * Never throws — a failed email must not affect payments.
 */
import { and, eq, gte, inArray, isNull, lt, or } from "drizzle-orm";
import type { Db } from "@/db/client";
import { alertLog, alertSubscriptions, categories, listingRegionTotals, listings, payments } from "@/db/schema";
import { CITY_NAMES, type CitySlug, type RegionCode } from "../config/regions";
import { sendEmail, type EmailTransport } from "../email/send";
import { outbidEmail, receiptEmail } from "../email/templates";
import { formatUnits } from "../money";
import type { ApplyResult } from "../payments/apply-payment";
import { getStandingsByKey } from "../ranking/board-query";
import { totalNeededForRank } from "../ranking/retake";
import { parseBoardKey } from "../ranking/windows";
import { DEFAULT_ALERT_RULES, describeLoss, detectLosses, summarizeLoss, type AlertRules } from "./detect";
import { retakeLink, unsubscribeLink } from "./tokens";
import { getRegionRules } from "../config/region-rules";

export const ALERT_THROTTLE_MS = 10 * 60 * 1000;

export interface PostPaymentDeps {
  db: Db;
  email: EmailTransport;
  appUrl: string;
  linkSecret: string;
  now?: () => Date;
}

type Applied = Extract<ApplyResult, { status: "applied" }>;

export async function ensureEmailSubscription(db: Db, listingId: string, email: string): Promise<void> {
  await db
    .insert(alertSubscriptions)
    .values({ listingId, channel: "email", target: email.toLowerCase(), rules: DEFAULT_ALERT_RULES, verifiedAt: new Date() })
    .onConflictDoNothing({ target: [alertSubscriptions.listingId, alertSubscriptions.channel, alertSubscriptions.target] });
}

async function boardNames(db: Db, listingId: string) {
  const [row] = await db
    .select({ title: listings.title, slug: listings.slug, city: listings.city, catName: categories.name })
    .from(listings)
    .leftJoin(categories, eq(categories.id, listings.categoryId))
    .where(eq(listings.id, listingId));
  return row;
}

export async function sendReceipt(deps: PostPaymentDeps, result: Applied): Promise<void> {
  const { db } = deps;
  const [p] = await db.select().from(payments).where(eq(payments.id, result.paymentId));
  if (!p || p.status !== "succeeded") return;
  const region = await getRegionRules(db, p.region as RegionCode);
  const info = await boardNames(db, p.listingId);
  const [t] = await db
    .select({ total: listingRegionTotals.totalMinor })
    .from(listingRegionTotals)
    .where(and(eq(listingRegionTotals.listingId, p.listingId), eq(listingRegionTotals.region, p.region)));
  const ranks: { label: string; rank: number }[] = [];
  for (const key of result.boards.map((b) => b.boardKey).filter((k) => parseBoardKey(k)?.scope.type === "region")) {
    const rank = (await getStandingsByKey(db, p.tenantId, key)).find((s) => s.listingId === p.listingId)?.rank;
    if (rank) ranks.push({ label: key.includes(":today:") ? `${region.name} · today` : `${region.name} · all-time`, rank });
  }
  const mail = receiptEmail({
    region: region.code,
    listingTitle: info.title,
    amount: formatUnits(p.amountMinor / region.minorPerUnit, region),
    newTotal: formatUnits((t?.total ?? p.amountMinor) / region.minorPerUnit, region),
    ranks,
    listingUrl: `${deps.appUrl}/p/${info.slug}`,
    ledgerRef: p.ledgerRef,
    paidAt: (p.succeededAt ?? new Date()).toLocaleString("en-IN", { timeZone: region.timezone, dateStyle: "medium", timeStyle: "short" }),
  });
  await sendEmail(db, deps.email, { kind: "receipt", to: p.email, ...mail, listingId: p.listingId });
}

export interface AlertSummary {
  sent: number;
  throttled: number;
  failed: number;
}

export async function dispatchOutbidAlerts(deps: PostPaymentDeps, result: Applied): Promise<AlertSummary> {
  const { db } = deps;
  const now = deps.now?.() ?? new Date();
  const summary: AlertSummary = { sent: 0, throttled: 0, failed: 0 };
  if (result.action !== "succeeded") return summary; // refunds/disputes moving people up aren't outbids

  const region = await getRegionRules(deps.db, result.region);
  const pushedDown = new Set<string>();
  for (const b of result.boards)
    for (const c of b.changes) if (c.listingId !== result.listingId && c.before !== null && (c.after === null || c.after > c.before)) pushedDown.add(c.listingId);
  if (!pushedDown.size) return summary;

  const subs = await db
    .select()
    .from(alertSubscriptions)
    .where(
      and(
        inArray(alertSubscriptions.listingId, [...pushedDown]),
        eq(alertSubscriptions.channel, "email"),
        or(isNull(alertSubscriptions.mutedUntil), lt(alertSubscriptions.mutedUntil, now)),
      ),
    );
  if (!subs.length) return summary;

  const rival = await boardNames(db, result.listingId);
  const standingsCache = new Map<string, Awaited<ReturnType<typeof getStandingsByKey>>>();
  const standings = async (key: string) => {
    if (!standingsCache.has(key)) standingsCache.set(key, await getStandingsByKey(db, (await tenantOf(db, result.listingId))!, key));
    return standingsCache.get(key)!;
  };

  for (const sub of subs) {
    const losses = detectLosses(result.boards, sub.listingId, (sub.rules as AlertRules) ?? DEFAULT_ALERT_RULES);
    if (!losses.length) continue;

    // Throttle: skip boards this subscription was alerted about in the last 10 minutes.
    const recent = await db
      .select({ boardKey: alertLog.boardKey })
      .from(alertLog)
      .where(and(eq(alertLog.subscriptionId, sub.id), eq(alertLog.status, "sent"), gte(alertLog.sentAt, new Date(now.getTime() - ALERT_THROTTLE_MS))));
    const recentKeys = new Set(recent.map((r) => r.boardKey));
    const fresh = losses.filter((l) => !recentKeys.has(l.boardKey));
    if (!fresh.length) {
      await db.insert(alertLog).values(losses.map((l) => ({ subscriptionId: sub.id, boardKey: l.boardKey, causePaymentId: result.paymentId, status: "throttled", sentAt: now })));
      summary.throttled++;
      continue;
    }

    const me = await boardNames(db, sub.listingId);
    const names = { region: region.name, category: me.catName ?? undefined, city: me.city ? CITY_NAMES[me.city as CitySlug] : undefined };
    const primary = fresh[0];
    const [tot] = await db
      .select({ total: listingRegionTotals.totalMinor })
      .from(listingRegionTotals)
      .where(and(eq(listingRegionTotals.listingId, sub.listingId), eq(listingRegionTotals.region, result.region)));
    const retakeUnits = totalNeededForRank({
      rules: region,
      standings: await standings(primary.boardKey),
      listingId: sub.listingId,
      targetRank: primary.before,
      currentTotalUnits: Math.floor((tot?.total ?? 0) / region.minorPerUnit),
    });
    const currentUnits = Math.floor((tot?.total ?? 0) / region.minorPerUnit);
    const unsub = unsubscribeLink(deps.appUrl, deps.linkSecret, sub.id, now.getTime());
    const rivalTitle = primary.rivalListingId === result.listingId || primary.kind === "left_top" ? rival.title : null;
    const mail = outbidEmail({
      region: region.code,
      listingTitle: me.title,
      rivalTitle,
      summary: summarizeLoss(primary, me.title, rivalTitle, names),
      headline: describeLoss(primary, names),
      otherLosses: fresh.slice(1).map((l) => describeLoss(l, names)),
      retakePrice: `${formatUnits(retakeUnits - currentUnits, region)} more`,
      retakeUrl: retakeLink(deps.appUrl, deps.linkSecret, { listingId: sub.listingId, boardKey: primary.boardKey, rank: primary.before }, now.getTime()),
      listingUrl: `${deps.appUrl}/p/${me.slug}`,
      unsubscribeUrl: unsub,
    });
    const res = await sendEmail(db, deps.email, {
      kind: "outbid",
      to: sub.target,
      ...mail,
      listingId: sub.listingId,
      headers: { "List-Unsubscribe": `<${unsub.replace("/alerts/unsubscribe", "/api/alerts/unsubscribe")}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    });
    await db
      .insert(alertLog)
      .values(fresh.map((l) => ({ subscriptionId: sub.id, boardKey: l.boardKey, causePaymentId: result.paymentId, status: res.ok ? "sent" : "failed", sentAt: now })));
    if (res.ok) summary.sent++;
    else summary.failed++;
  }
  return summary;
}

async function tenantOf(db: Db, listingId: string): Promise<string | null> {
  const [row] = await db.select({ t: listings.tenantId }).from(listings).where(eq(listings.id, listingId));
  return row?.t ?? null;
}

/** Everything after a successful commit. Safe to call from `after()` — catches its own errors. */
export async function runPostPaymentTasks(deps: PostPaymentDeps, result: Applied): Promise<AlertSummary | null> {
  try {
    if (result.action === "succeeded") {
      const [p] = await deps.db.select({ email: payments.email, listingId: payments.listingId }).from(payments).where(eq(payments.id, result.paymentId));
      if (p) await ensureEmailSubscription(deps.db, p.listingId, p.email);
      await sendReceipt(deps, result);
    }
    return await dispatchOutbidAlerts(deps, result);
  } catch (err) {
    console.error("[post-payment] failed", err);
    return null;
  }
}
