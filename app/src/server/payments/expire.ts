/** techspec.md §7.3 expiry cron: stale checkouts → expired; never-paid pending listings → deleted after 7 days. */
import { and, eq, inArray, lt, notExists, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { listings, payments } from "@/db/schema";

export const CHECKOUT_TTL_MS = 2 * 60 * 60 * 1000;
export const PENDING_LISTING_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export async function expireStalePayments(db: Db, now = new Date()): Promise<{ expiredPayments: number; deletedListings: number }> {
  const expired = await db
    .update(payments)
    .set({ status: "expired" })
    .where(and(eq(payments.status, "created"), lt(payments.createdAt, new Date(now.getTime() - CHECKOUT_TTL_MS))))
    .returning({ id: payments.id });

  // Pending listings with no live checkout and no successful payment ever.
  const stale = await db
    .select({ id: listings.id })
    .from(listings)
    .where(
      and(
        eq(listings.status, "pending"),
        lt(listings.createdAt, new Date(now.getTime() - PENDING_LISTING_TTL_MS)),
        notExists(
          db
            .select({ one: sql`1` })
            .from(payments)
            .where(and(eq(payments.listingId, listings.id), inArray(payments.status, ["created", "succeeded", "refunded", "disputed"]))),
        ),
      ),
    );
  let deletedListings = 0;
  if (stale.length) {
    const ids = stale.map((s) => s.id);
    await db.delete(payments).where(inArray(payments.listingId, ids)); // only failed/expired rows remain
    deletedListings = (await db.delete(listings).where(inArray(listings.id, ids)).returning({ id: listings.id })).length;
  }
  return { expiredPayments: expired.length, deletedListings };
}
