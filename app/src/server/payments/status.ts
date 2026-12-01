import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { categories, listings, payments } from "@/db/schema";
import { CITY_NAMES, REGIONS, type CitySlug, type RegionCode } from "../config/regions";
import { getStandingsByKey } from "../ranking/board-query";
import { boardKey, localDate } from "../ranking/windows";

export interface PaymentStatusView {
  status: string;
  region: RegionCode;
  amountMinor: number;
  currency: string;
  listing: { slug: string; title: string; logoUrl: string | null };
  ranks: { allTime: number | null; today: number | null } | null;
  /** Every board the listing ranks on, best rank first (headline on the success page). */
  boards: { label: string; rank: number; of: number }[];
}

/** Public payment status for /success polling — no PII (techspec §11.3). */
export async function getPaymentStatus(db: Db, paymentId: string): Promise<PaymentStatusView | null> {
  if (!/^[0-9a-f-]{36}$/i.test(paymentId)) return null;
  const [row] = await db
    .select({
      status: payments.status,
      region: payments.region,
      amountMinor: payments.amountMinor,
      currency: payments.currency,
      tenantId: payments.tenantId,
      listingId: payments.listingId,
      succeededAt: payments.succeededAt,
      slug: listings.slug,
      title: listings.title,
      logoUrl: listings.logoUrl,
      city: listings.city,
      catSlug: categories.slug,
      catName: categories.name,
    })
    .from(payments)
    .innerJoin(listings, eq(listings.id, payments.listingId))
    .leftJoin(categories, eq(categories.id, listings.categoryId))
    .where(eq(payments.id, paymentId));
  if (!row) return null;
  const region = row.region as RegionCode;

  let ranks: PaymentStatusView["ranks"] = null;
  const boards: PaymentStatusView["boards"] = [];
  if (row.status === "succeeded") {
    const rules = REGIONS[region];
    const date = localDate(new Date(), rules.timezone);
    const refs: { label: string; key: string }[] = [
      { label: `${rules.name} board`, key: boardKey({ region, scope: { type: "region" }, window: { type: "all" } }) },
      { label: `${rules.name} board · today`, key: boardKey({ region, scope: { type: "region" }, window: { type: "day", date } }) },
    ];
    if (row.catSlug) refs.push({ label: `${row.catName} board`, key: boardKey({ region, scope: { type: "category", slug: row.catSlug }, window: { type: "all" } }) });
    if (region === "in" && row.city)
      refs.push({ label: `${CITY_NAMES[row.city as CitySlug] ?? row.city} board`, key: boardKey({ region, scope: { type: "city", slug: row.city as CitySlug }, window: { type: "all" } }) });
    const results = await Promise.all(refs.map(async (r) => ({ ...r, standings: await getStandingsByKey(db, row.tenantId, r.key) })));
    for (const r of results) {
      const rank = r.standings.find((s) => s.listingId === row.listingId)?.rank;
      if (rank) boards.push({ label: r.label, rank, of: r.standings.length });
    }
    ranks = { allTime: boards.find((b) => b.label === refs[0].label)?.rank ?? null, today: boards.find((b) => b.label === refs[1].label)?.rank ?? null };
    boards.sort((a, b) => a.rank - b.rank);
  }
  return {
    status: row.status,
    region,
    amountMinor: row.amountMinor,
    currency: row.currency,
    listing: { slug: row.slug, title: row.title, logoUrl: row.logoUrl },
    ranks,
    boards,
  };
}
