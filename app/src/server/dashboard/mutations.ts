/** Owner edits + alert settings (prd F-17/F-18). Every edit is permission-checked, validated, moderated and audit-logged. */
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { alertSubscriptions, auditLog, categories, listings } from "@/db/schema";
import { INDIA_CITIES } from "../config/regions";
import { DEFAULT_ALERT_RULES } from "../alerts/detect";
import { cleanText } from "../listings/metadata";
import { moderateListing } from "../listings/moderation";
import { accessFor } from "./view";

export type MutationResult = { ok: true; message: string } | { ok: false; message: string; field?: string };

const httpsUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => {
    try {
      const u = new URL(v);
      return u.protocol === "https:" && u.hostname.includes(".") && !/^\d+\.\d+\.\d+\.\d+$/.test(u.hostname) && !u.hostname.endsWith(".local");
    } catch {
      return false;
    }
  }, "Logo must be an https:// image link.");

export const editListingSchema = z.object({
  listingId: z.uuid(),
  title: z.string().trim().min(2, "Title is too short.").max(90),
  tagline: z.string().trim().max(160).optional().default(""),
  description: z.string().trim().max(500).optional().default(""),
  logoUrl: z.union([z.literal(""), httpsUrl]).optional().default(""),
  categorySlug: z.string().regex(/^[a-z0-9-]+$/),
  city: z.union([z.literal(""), z.enum(INDIA_CITIES)]).optional().default(""),
});

export async function updateListing(db: Db, userEmail: string, raw: unknown, now = new Date()): Promise<MutationResult> {
  const parsed = editListingSchema.safeParse(raw);
  if (!parsed.success) {
    const i = parsed.error.issues[0];
    return { ok: false, message: i.message, field: i.path.join(".") };
  }
  const input = parsed.data;
  const access = await accessFor(db, userEmail, input.listingId);
  if (access !== "owner") return { ok: false, message: "Only the listing owner can edit it." };

  const [l] = await db.select().from(listings).where(eq(listings.id, input.listingId));
  if (!l || l.status === "rejected") return { ok: false, message: "This listing can't be edited." };
  const [cat] = await db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.tenantId, l.tenantId), eq(categories.slug, input.categorySlug)));
  if (!cat) return { ok: false, message: "Pick a category.", field: "categorySlug" };

  const title = cleanText(input.title, 90) ?? l.title;
  const tagline = cleanText(input.tagline, 160);
  const description = cleanText(input.description, 500);
  const verdict = await moderateListing(
    db,
    { key: l.identityKey, kind: l.kind as never, url: l.url, display: l.title },
    { title, tagline, description, logoUrl: input.logoUrl || null, ogImageUrl: null, textSample: "" },
  );
  if (verdict.verdict === "reject") return { ok: false, message: "That text isn't allowed under our rules." };

  const changes = {
    title,
    tagline,
    description,
    logoUrl: input.logoUrl || l.logoUrl,
    categoryId: cat.id,
    city: input.city || null,
    updatedAt: now,
    ...(verdict.verdict === "review"
      ? {
          moderation: { verdict: "review", reasons: verdict.reasons, checks: verdict.checks, at: now.toISOString(), source: "owner_edit" },
          reviewedAt: null, // back into the moderation queue, even if it was approved before
          reviewedBy: null,
        }
      : {}),
  };
  await db.update(listings).set(changes).where(eq(listings.id, l.id));
  await db.insert(auditLog).values({
    actor: `owner:${userEmail.toLowerCase()}`,
    action: "listing_edit",
    target: l.id,
    data: {
      before: { title: l.title, tagline: l.tagline, logoUrl: l.logoUrl, categoryId: l.categoryId, city: l.city },
      after: { title, tagline, logoUrl: changes.logoUrl, categoryId: cat.id, city: changes.city },
    },
  });
  return { ok: true, message: verdict.verdict === "review" ? "Saved — a moderator will take a quick look." : "Saved." };
}

export const alertSettingsSchema = z.object({
  listingId: z.uuid(),
  lostFirst: z.boolean(),
  todayCrownLost: z.boolean(),
  leftTop: z.union([z.literal(0), z.literal(3), z.literal(10)]),
  pause: z.enum(["none", "24h", "off"]),
});

export async function updateAlertSettings(db: Db, userEmail: string, raw: unknown, now = new Date()): Promise<MutationResult> {
  const parsed = alertSettingsSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, message: "Invalid alert settings." };
  const s = parsed.data;
  if (!(await accessFor(db, userEmail, s.listingId))) return { ok: false, message: "You can't manage alerts for this listing." };
  const rules = { ...DEFAULT_ALERT_RULES, lostFirst: s.lostFirst, todayCrownLost: s.todayCrownLost, leftTop: s.leftTop === 0 ? null : s.leftTop };
  const mutedUntil = s.pause === "24h" ? new Date(now.getTime() + 86_400_000) : s.pause === "off" ? new Date("2100-01-01T00:00:00Z") : null;
  const target = userEmail.toLowerCase();
  await db
    .insert(alertSubscriptions)
    .values({ listingId: s.listingId, channel: "email", target, rules, mutedUntil, verifiedAt: now })
    .onConflictDoUpdate({
      target: [alertSubscriptions.listingId, alertSubscriptions.channel, alertSubscriptions.target],
      set: { rules, mutedUntil },
    });
  return {
    ok: true,
    message: s.pause === "off" ? "Alerts turned off." : s.pause === "24h" ? "Alerts paused for 24 hours." : "Alert settings saved.",
  };
}
