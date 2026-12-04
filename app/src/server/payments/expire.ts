/**
 * techspec.md §7.3 expiry cron: stale checkouts → expired; abandoned pending listings → deleted after 7 days.
 *
 * `payments` is append-only (CLAUDE.md): this job never deletes a payment row. An "expired" checkout can still
 * be paid late (applySucceeded accepts it), so its row must stay findable. A pending listing is only deleted when
 * it has no payment rows at all, in one atomic statement, so a checkout created at the same moment can't be lost.
 */
import { and, eq, lt, notExists, sql } from "drizzle-orm";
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

  // Pending listings untouched for 7 days (a re-claim refreshes updatedAt) that never got a payment row.
  const deleted = await db
    .delete(listings)
    .where(
      and(
        eq(listings.status, "pending"),
        lt(listings.updatedAt, new Date(now.getTime() - PENDING_LISTING_TTL_MS)),
        notExists(db.select({ one: sql`1` }).from(payments).where(eq(payments.listingId, listings.id))),
      ),
    )
    .returning({ id: listings.id });
  return { expiredPayments: expired.length, deletedListings: deleted.length };
}
