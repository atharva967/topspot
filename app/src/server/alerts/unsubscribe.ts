import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { alertSubscriptions, listings } from "@/db/schema";
import { verifyLink } from "./tokens";

const FOREVER = new Date("2100-01-01T00:00:00Z");

/** Mutes a subscription from a signed unsubscribe link. Returns the listing title for the confirmation page. */
export async function unsubscribeWithToken(db: Db, token: string, secret: string): Promise<{ ok: true; listingTitle: string } | { ok: false }> {
  const v = verifyLink(token, "unsub", secret);
  if (!v.ok) return { ok: false };
  const [row] = await db
    .update(alertSubscriptions)
    .set({ mutedUntil: FOREVER })
    .where(eq(alertSubscriptions.id, v.payload.s))
    .returning({ listingId: alertSubscriptions.listingId });
  if (!row) return { ok: false };
  const [l] = await db.select({ title: listings.title }).from(listings).where(eq(listings.id, row.listingId));
  return { ok: true, listingTitle: l?.title ?? "this listing" };
}

export async function describeUnsubscribe(db: Db, token: string, secret: string) {
  const v = verifyLink(token, "unsub", secret);
  if (!v.ok) return null;
  const [row] = await db
    .select({ title: listings.title, muted: alertSubscriptions.mutedUntil, target: alertSubscriptions.target })
    .from(alertSubscriptions)
    .innerJoin(listings, eq(listings.id, alertSubscriptions.listingId))
    .where(eq(alertSubscriptions.id, v.payload.s));
  if (!row) return null;
  return { listingTitle: row.title, alreadyMuted: !!row.muted && row.muted > new Date(), email: row.target.replace(/(.).*(@.*)/, "$1***$2") };
}
