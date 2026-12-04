/**
 * Moderation queue + actions (prd F-27/F-28/F-31, appflow §4.7).
 *   Inputs:  listings the automatic checks marked "review" (not yet looked at) · user reports
 *   Actions: approve · hide · restore · reject (+ full refund if the listing didn't break the rules) · ban host
 * Every action is audit-logged, boards refresh live, and the owner is emailed when a listing goes off the board.
 * Refunds never touch totals here: the provider's refund webhook does that (techspec §7.4).
 */
import { and, count, desc, eq, gte, inArray, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { bannedHosts, events, listingRegionTotals, listings, payments, reports } from "@/db/schema";
import type { RegionCode } from "../config/regions";
import { sendEmail, type EmailTransport } from "../email/send";
import { moderationEmail } from "../email/templates";
import { hostChain } from "../listings/moderation";
import type { PaymentProvider } from "../payments/provider";
import { hitAll } from "../security/rate-limit";
import { audit } from "./access";

// --- reports (public) -----------------------------------------------------------

export const REPORT_REASONS = {
  scam: "Scam or fraud",
  malware: "Malware or phishing",
  adult: "Adult or violent content",
  hate: "Hate or harassment",
  misleading: "Misleading or impersonation",
  broken: "Link is broken or parked",
  other: "Something else",
} as const;
export type ReportReason = keyof typeof REPORT_REASONS;

export const reportSchema = z.object({
  slug: z.string().regex(/^[a-z0-9-]{1,120}$/),
  reason: z.enum(Object.keys(REPORT_REASONS) as [ReportReason, ...ReportReason[]]),
  details: z.string().trim().max(500).optional().default(""),
});

export const MAX_REPORTS_PER_HOUR = 5;

export type ReportResult = { ok: true } | { ok: false; code: "INVALID" | "NOT_FOUND" | "RATE_LIMITED"; message: string };

export async function createReport(db: Db, raw: unknown, meta: { ipHash: string | null; now?: Date }): Promise<ReportResult> {
  const parsed = reportSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, code: "INVALID", message: "Pick a reason." };
  const now = meta.now ?? new Date();
  const [l] = await db.select({ id: listings.id }).from(listings).where(and(eq(listings.slug, parsed.data.slug), eq(listings.status, "live")));
  if (!l) return { ok: false, code: "NOT_FOUND", message: "That listing isn't on the board any more." };
  // Callers without an IP hash share one bucket instead of skipping the limits (audit issue 15).
  const byCaller = meta.ipHash ? eq(reports.reporterIpHash, meta.ipHash) : isNull(reports.reporterIpHash);
  const [recent] = await db
    .select({ n: count() })
    .from(reports)
    .where(and(byCaller, gte(reports.createdAt, new Date(now.getTime() - 3_600_000))));
  if ((recent?.n ?? 0) >= MAX_REPORTS_PER_HOUR) return { ok: false, code: "RATE_LIMITED", message: "Too many reports from you just now. Try again in an hour." };
  // The same person reporting the same listing again just refreshes nothing — one open report each.
  const [dupe] = await db
    .select({ n: count() })
    .from(reports)
    .where(and(eq(reports.listingId, l.id), byCaller, isNull(reports.resolvedAt)));
  if ((dupe?.n ?? 0) > 0) return { ok: true };
  // Atomic per-caller counter (parallel requests) + a site-wide ceiling so a flood can't bury the admin queue.
  const limit = await hitAll(db, [["reportPerIp", meta.ipHash], ["reportGlobal", "all"]], now);
  if (!limit.ok) return { ok: false, code: "RATE_LIMITED", message: "Too many reports just now. Try again in an hour." };
  await db.insert(reports).values({ listingId: l.id, reason: parsed.data.reason, details: parsed.data.details || null, reporterIpHash: meta.ipHash, createdAt: now });
  return { ok: true };
}

// --- queue ---------------------------------------------------------------------

export interface QueueItem {
  id: string;
  slug: string;
  title: string;
  url: string;
  status: string;
  ownerEmail: string;
  createdAt: string;
  flagged: { verdict: string; reasons: string[] } | null;
  reports: { total: number; byReason: Record<string, number>; latest: { reason: string; details: string | null; at: string }[] };
  totals: { region: RegionCode; totalMinor: number }[];
}

/** Most recent open reports loaded per page view (counts come from a grouped query, so they stay exact). */
const QUEUE_REPORT_DETAILS = 500;

export async function getModerationQueue(db: Db, tenantId: string, limit = 50): Promise<QueueItem[]> {
  // Grouped counts: one row per (listing, reason), however many reports exist (audit issue 15).
  const reportCounts = await db
    .select({ listingId: reports.listingId, reason: reports.reason, n: count() })
    .from(reports)
    .innerJoin(listings, eq(listings.id, reports.listingId))
    .where(and(isNull(reports.resolvedAt), eq(listings.tenantId, tenantId)))
    .groupBy(reports.listingId, reports.reason);
  const reportedIds = [...new Set(reportCounts.map((r) => r.listingId))];

  const rows = await db
    .select()
    .from(listings)
    .where(
      and(
        eq(listings.tenantId, tenantId),
        inArray(listings.status, ["live", "hidden"]),
        or(
          and(isNull(listings.reviewedAt), sql`${listings.moderation}->>'verdict' = 'review'`),
          reportedIds.length ? inArray(listings.id, reportedIds) : sql`false`,
        ),
      ),
    )
    .orderBy(desc(listings.createdAt))
    .limit(limit);
  if (!rows.length) return [];

  const totals = await db
    .select({ listingId: listingRegionTotals.listingId, region: listingRegionTotals.region, totalMinor: listingRegionTotals.totalMinor })
    .from(listingRegionTotals)
    .where(inArray(listingRegionTotals.listingId, rows.map((r) => r.id)));
  const rowIds = rows.map((r) => r.id);
  const latestReports = await db
    .select({ listingId: reports.listingId, reason: reports.reason, details: reports.details, at: reports.createdAt })
    .from(reports)
    .where(and(isNull(reports.resolvedAt), inArray(reports.listingId, rowIds)))
    .orderBy(desc(reports.createdAt))
    .limit(QUEUE_REPORT_DETAILS);

  const items = rows.map((l): QueueItem => {
    const mine = latestReports.filter((r) => r.listingId === l.id);
    const byReason: Record<string, number> = {};
    let total = 0;
    for (const r of reportCounts) {
      if (r.listingId !== l.id) continue;
      byReason[r.reason] = (byReason[r.reason] ?? 0) + r.n;
      total += r.n;
    }
    const m = l.moderation as { verdict?: string; reasons?: string[] } | null;
    return {
      id: l.id,
      slug: l.slug,
      title: l.title,
      url: l.url,
      status: l.status,
      ownerEmail: l.ownerEmail,
      createdAt: l.createdAt.toISOString(),
      flagged: m?.verdict === "review" && !l.reviewedAt ? { verdict: "review", reasons: m.reasons ?? [] } : null,
      reports: { total, byReason, latest: mine.slice(0, 3).map((r) => ({ reason: r.reason, details: r.details, at: r.at.toISOString() })) },
      totals: totals.filter((t) => t.listingId === l.id && t.totalMinor > 0).map((t) => ({ region: t.region as RegionCode, totalMinor: t.totalMinor })),
    };
  });
  return items.sort((a, b) => b.reports.total - a.reports.total || b.createdAt.localeCompare(a.createdAt));
}

// --- actions -------------------------------------------------------------------

export interface ModerationDeps {
  db: Db;
  provider: Pick<PaymentProvider, "refund">;
  email: EmailTransport;
  appUrl: string;
  /** Live-board push (in-process); other instances pick it up from the events row. */
  publish?: (region: RegionCode) => void;
  now?: () => Date;
}

export type ActionResult = { ok: true; message: string } | { ok: false; message: string };

const reasonSchema = z.string().trim().min(3, "Add a short reason (it is emailed to the owner and kept in the audit log).").max(300);

async function load(db: Db, listingId: string) {
  const [l] = await db.select().from(listings).where(eq(listings.id, listingId));
  return l ?? null;
}

async function boardsChanged(deps: ModerationDeps, listing: { id: string; tenantId: string }, type: string) {
  const regions = await deps.db
    .select({ region: listingRegionTotals.region })
    .from(listingRegionTotals)
    .where(and(eq(listingRegionTotals.listingId, listing.id), sql`${listingRegionTotals.totalMinor} > 0`));
  for (const { region } of regions) {
    await deps.db.insert(events).values({ tenantId: listing.tenantId, region, type, listingId: listing.id, createdAt: deps.now?.() ?? new Date() });
    deps.publish?.(region as RegionCode);
  }
}

async function resolveReports(db: Db, listingId: string, actor: string, resolution: string, now: Date) {
  await db.update(reports).set({ resolvedAt: now, resolvedBy: actor, resolution }).where(and(eq(reports.listingId, listingId), isNull(reports.resolvedAt)));
}

async function notifyOwner(deps: ModerationDeps, l: { id: string; title: string; ownerEmail: string }, action: "hidden" | "rejected", reason: string, refunded: boolean) {
  const msg = moderationEmail({ title: l.title, action, reason, refunded, contactUrl: `${deps.appUrl.replace(/\/$/, "")}/dashboard` });
  await sendEmail(deps.db, deps.email, { kind: "moderation", to: l.ownerEmail, listingId: l.id, ...msg });
}

export async function approveListing(deps: ModerationDeps, actor: string, listingId: string): Promise<ActionResult> {
  const now = deps.now?.() ?? new Date();
  const l = await load(deps.db, listingId);
  if (!l) return { ok: false, message: "Listing not found." };
  await deps.db.update(listings).set({ reviewedAt: now, reviewedBy: actor }).where(eq(listings.id, l.id));
  await resolveReports(deps.db, l.id, actor, "approved", now);
  await audit(deps.db, actor, "listing_approved", l.id, { slug: l.slug }, now);
  return { ok: true, message: `${l.title} approved — it stays on the board.` };
}

export async function hideListing(deps: ModerationDeps, actor: string, listingId: string, rawReason: string): Promise<ActionResult> {
  const reason = reasonSchema.safeParse(rawReason);
  if (!reason.success) return { ok: false, message: reason.error.issues[0].message };
  const now = deps.now?.() ?? new Date();
  const l = await load(deps.db, listingId);
  if (!l) return { ok: false, message: "Listing not found." };
  // A listing auto-hidden by a payment dispute can still be hidden by an admin, so a won dispute won't bring it back.
  const disputeHidden = l.status === "hidden" && l.hiddenReason === "dispute";
  if (l.status !== "live" && !disputeHidden) return { ok: false, message: `It's ${l.status}, not live.` };
  await deps.db
    .update(listings)
    .set({ status: "hidden", hiddenReason: "admin", reviewedAt: now, reviewedBy: actor, updatedAt: now })
    .where(eq(listings.id, l.id));
  await resolveReports(deps.db, l.id, actor, "hidden", now);
  await audit(deps.db, actor, "listing_hidden", l.id, { slug: l.slug, reason: reason.data }, now);
  await boardsChanged(deps, l, "moderation");
  await notifyOwner(deps, l, "hidden", reason.data, false);
  return { ok: true, message: `${l.title} is hidden. The owner was emailed.` };
}

export async function restoreListing(deps: ModerationDeps, actor: string, listingId: string): Promise<ActionResult> {
  const now = deps.now?.() ?? new Date();
  const l = await load(deps.db, listingId);
  if (!l) return { ok: false, message: "Listing not found." };
  if (l.status !== "hidden") return { ok: false, message: `It's ${l.status}; only hidden listings can be restored.` };
  await deps.db
    .update(listings)
    .set({ status: "live", hiddenReason: null, reviewedAt: now, reviewedBy: actor, updatedAt: now })
    .where(eq(listings.id, l.id));
  await resolveReports(deps.db, l.id, actor, "approved", now);
  await audit(deps.db, actor, "listing_restored", l.id, { slug: l.slug }, now);
  await boardsChanged(deps, l, "moderation");
  return { ok: true, message: `${l.title} is back on the board.` };
}

/**
 * Removes a listing for good. `refund: true` (prd F-31: we removed a listing that didn't break the rules)
 * asks the provider to refund every succeeded payment; totals drop when each refund webhook arrives.
 */
export async function rejectListing(deps: ModerationDeps, actor: string, listingId: string, rawReason: string, opts: { refund: boolean }): Promise<ActionResult> {
  const reason = reasonSchema.safeParse(rawReason);
  if (!reason.success) return { ok: false, message: reason.error.issues[0].message };
  const now = deps.now?.() ?? new Date();
  const l = await load(deps.db, listingId);
  if (!l) return { ok: false, message: "Listing not found." };
  if (l.status === "rejected") return { ok: false, message: "Already removed." };
  await deps.db.update(listings).set({ status: "rejected", reviewedAt: now, reviewedBy: actor, updatedAt: now }).where(eq(listings.id, l.id));
  await resolveReports(deps.db, l.id, actor, "rejected", now);

  let requested = 0;
  const failed: string[] = [];
  if (opts.refund) {
    const paid = await deps.db
      .select({ id: payments.id, providerPaymentId: payments.providerPaymentId })
      .from(payments)
      .where(and(eq(payments.listingId, l.id), eq(payments.status, "succeeded")));
    for (const p of paid) {
      if (!p.providerPaymentId) continue;
      try {
        await deps.provider.refund(p.providerPaymentId, `Listing removed by TopSpot: ${reason.data}`);
        requested++;
        await audit(deps.db, actor, "refund_requested", p.id, { listing: l.slug, reason: reason.data }, now);
      } catch (err) {
        failed.push(p.id);
        await audit(deps.db, actor, "refund_request_failed", p.id, { error: String(err) }, now);
      }
    }
  }
  await audit(deps.db, actor, "listing_rejected", l.id, { slug: l.slug, reason: reason.data, refund: opts.refund, refundsRequested: requested }, now);
  await boardsChanged(deps, l, "moderation");
  await notifyOwner(deps, l, "rejected", reason.data, opts.refund && requested > 0);
  const refundNote = opts.refund ? ` ${requested} refund${requested === 1 ? "" : "s"} requested${failed.length ? `, ${failed.length} failed (see audit log)` : ""}.` : " No refund.";
  return { ok: true, message: `${l.title} was removed.${refundNote}` };
}

// --- banned hosts ----------------------------------------------------------------

export function normalizeHost(raw: string): string | null {
  let h = raw.trim().toLowerCase();
  try {
    if (h.includes("/")) h = new URL(h.includes("://") ? h : `https://${h}`).hostname;
  } catch {
    return null;
  }
  h = h.replace(/\.+$/, "").replace(/^www\./, "");
  return /^(?=.{3,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(h) ? h : null;
}

/** Blocks a domain (and its subdomains) for new claims, and hides every live listing on it. */
export async function banHost(deps: ModerationDeps, actor: string, rawHost: string, rawReason: string): Promise<ActionResult> {
  const host = normalizeHost(rawHost);
  if (!host) return { ok: false, message: "Enter a domain like scam-site.com." };
  const reason = reasonSchema.safeParse(rawReason);
  if (!reason.success) return { ok: false, message: reason.error.issues[0].message };
  const now = deps.now?.() ?? new Date();
  await deps.db
    .insert(bannedHosts)
    .values({ host, reason: reason.data, createdAt: now })
    .onConflictDoUpdate({ target: bannedHosts.host, set: { reason: reason.data } });
  await audit(deps.db, actor, "host_banned", host, { reason: reason.data }, now);

  // Live listings, plus ones hidden only by a payment dispute (so a won dispute can't bring them back).
  // Pending listings are blocked when their payment arrives (apply-payment.ts).
  const candidates = await deps.db
    .select({ id: listings.id, url: listings.url, status: listings.status, hiddenReason: listings.hiddenReason })
    .from(listings)
    .where(inArray(listings.status, ["live", "hidden"]));
  const hits = candidates.filter((l) => (l.status === "live" || l.hiddenReason === "dispute") && hostChain(l.url).includes(host));
  for (const l of hits) await hideListing(deps, actor, l.id, `Domain banned: ${reason.data}`);
  return { ok: true, message: `${host} is banned${hits.length ? ` and ${hits.length} listing${hits.length === 1 ? " was" : "s were"} hidden` : ""}.` };
}

export async function unbanHost(db: Db, actor: string, rawHost: string): Promise<ActionResult> {
  const host = normalizeHost(rawHost);
  if (!host) return { ok: false, message: "Unknown domain." };
  const gone = await db.delete(bannedHosts).where(eq(bannedHosts.host, host)).returning({ host: bannedHosts.host });
  if (!gone.length) return { ok: false, message: `${host} wasn't banned.` };
  await audit(db, actor, "host_unbanned", host);
  return { ok: true, message: `${host} can be listed again (hidden listings stay hidden until restored).` };
}

export async function listBannedHosts(db: Db) {
  return db.select().from(bannedHosts).orderBy(desc(bannedHosts.createdAt));
}
