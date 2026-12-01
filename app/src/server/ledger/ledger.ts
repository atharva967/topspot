/**
 * Public payment ledger (prd F-21, appflow §3.7). Every payment that ever succeeded is listed with its
 * public reference hash (sha256(provider id + secret), never the provider id itself). Refunds and
 * disputes stay visible with their status but don't count. The totals are the same numbers as the
 * board counters (getRegionMoney), so "raised" is provable from this list.
 *
 * Never exposed: payer emails, provider ids, listings hidden by moderation (shown as "Hidden listing").
 */
import { and, count, desc, eq, isNotNull, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { listings, payments } from "@/db/schema";
import { REGION_CODES, REGIONS, type RegionCode } from "../config/regions";
import { getRegionMoney } from "../boards/view";

export const LEDGER_PAGE_SIZE = 50;
export const LEDGER_CSV_MAX_ROWS = 100_000;

export interface LedgerRow {
  at: string;
  region: RegionCode;
  amountMinor: number;
  kind: string;
  status: string;
  ref: string | null;
  listing: { slug: string; title: string } | null;
}

export interface LedgerTotals {
  region: RegionCode;
  raisedUnits: number;
  raisedTodayUnits: number;
  payments: number;
}

const where = (tenantId: string, region: RegionCode | null) =>
  and(eq(payments.tenantId, tenantId), isNotNull(payments.succeededAt), region ? eq(payments.region, region) : undefined);

export async function getLedgerRows(
  db: Db,
  tenantId: string,
  opts: { region?: RegionCode | null; limit?: number; offset?: number } = {},
): Promise<LedgerRow[]> {
  const rows = await db
    .select({
      at: payments.succeededAt,
      region: payments.region,
      amountMinor: payments.amountMinor,
      kind: payments.kind,
      status: payments.status,
      ref: payments.ledgerRef,
      slug: listings.slug,
      title: listings.title,
      listingStatus: listings.status,
    })
    .from(payments)
    .leftJoin(listings, eq(listings.id, payments.listingId))
    .where(where(tenantId, opts.region ?? null))
    .orderBy(desc(payments.succeededAt), desc(payments.id))
    .limit(opts.limit ?? LEDGER_PAGE_SIZE)
    .offset(opts.offset ?? 0);
  return rows.map((r) => ({
    at: r.at!.toISOString(),
    region: r.region as RegionCode,
    amountMinor: r.amountMinor,
    kind: r.kind,
    status: r.status,
    ref: r.ref,
    listing: r.slug && r.listingStatus === "live" ? { slug: r.slug, title: r.title! } : null,
  }));
}

export async function getLedgerTotals(db: Db, tenantId: string, now = new Date()): Promise<LedgerTotals[]> {
  const counts = await db
    .select({ region: payments.region, n: count() })
    .from(payments)
    .where(and(eq(payments.tenantId, tenantId), eq(payments.status, "succeeded")))
    .groupBy(payments.region);
  return Promise.all(
    REGION_CODES.map(async (region) => ({
      region,
      ...(await getRegionMoney(db, tenantId, region, now)),
      payments: counts.find((c) => c.region === region)?.n ?? 0,
    })),
  );
}

export async function countLedgerRows(db: Db, tenantId: string, region: RegionCode | null): Promise<number> {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(payments).where(where(tenantId, region));
  return r?.n ?? 0;
}

/** CSV cell: quoted, and spreadsheet formulas neutralised (a title like "=HYPERLINK(…)" stays text). */
export function csvCell(v: string | number | null): string {
  if (v === null) return "";
  let s = String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) || s !== String(v) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function ledgerCsv(rows: LedgerRow[], appUrl: string): string {
  const header = ["paid_at_utc", "region", "currency", "amount", "type", "status", "counts_toward_rank", "listing", "listing_page", "ledger_ref"];
  const lines = rows.map((r) => {
    const rules = REGIONS[r.region];
    return [
      r.at,
      r.region,
      rules.currency,
      (r.amountMinor / rules.minorPerUnit).toFixed(2),
      r.kind,
      r.status,
      r.status === "succeeded" ? "yes" : "no",
      r.listing?.title ?? "Hidden listing",
      r.listing ? `${appUrl.replace(/\/$/, "")}/p/${r.listing.slug}` : "",
      r.ref,
    ]
      .map(csvCell)
      .join(",");
  });
  return [header.join(","), ...lines].join("\r\n") + "\r\n";
}
