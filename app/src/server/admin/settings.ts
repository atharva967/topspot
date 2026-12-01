/**
 * Admin: region money rules, categories, listing search/edit, audit log (prd F-29, appflow §3.8).
 * Seasonal boards, feature flags and duplicate merging are Phase 2 (see tracker).
 */
import { and, asc, count, desc, eq, ilike, isNull, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { auditLog, categories, listingRegionTotals, listings, regionSettings, reports } from "@/db/schema";
import { invalidateRegionRules, mergeRules, ruleOverridesSchema } from "../config/region-rules";
import { REGIONS, type RegionCode } from "../config/regions";
import { editListingSchema } from "../dashboard/mutations";
import { cleanText } from "../listings/metadata";
import { audit } from "./access";

export type SettingsResult = { ok: true; message: string } | { ok: false; message: string; field?: string };

const firstIssue = (e: z.ZodError): SettingsResult => ({ ok: false, message: e.issues[0].message, field: e.issues[0].path.join(".") });

// --- region rules ----------------------------------------------------------------

export async function saveRegionRules(db: Db, actor: string, region: RegionCode, raw: unknown): Promise<SettingsResult> {
  const parsed = ruleOverridesSchema.safeParse(raw);
  if (!parsed.success) return firstIssue(parsed.error);
  const [row] = await db.select().from(regionSettings).where(eq(regionSettings.region, region));
  const before = mergeRules(region, row?.settings);
  const settings = { ...((row?.settings as Record<string, unknown> | undefined) ?? REGIONS[region]), ...parsed.data };
  await db
    .insert(regionSettings)
    .values({ region, settings, updatedAt: new Date() })
    .onConflictDoUpdate({ target: regionSettings.region, set: { settings, updatedAt: new Date() } });
  invalidateRegionRules(db);
  const changed = Object.fromEntries(
    Object.entries(parsed.data)
      .filter(([k, v]) => before[k as keyof typeof before] !== v)
      .map(([k, v]) => [k, { from: before[k as keyof typeof before], to: v }]),
  );
  await audit(db, actor, "region_rules_saved", region, { changed });
  return { ok: true, message: Object.keys(changed).length ? `${REGIONS[region].name} rules saved. New prices apply immediately.` : "Nothing changed." };
}

// --- categories ------------------------------------------------------------------

const categorySchema = z.object({
  slug: z.string().trim().regex(/^[a-z0-9][a-z0-9-]{1,39}$/, "Slug: 2–40 lowercase letters, numbers or dashes."),
  name: z.string().trim().min(2, "Name is too short.").max(40),
  emoji: z.string().trim().max(8).optional().default(""),
  sort: z.coerce.number().int().min(0).max(999).optional().default(100),
});

export async function listCategoriesWithCounts(db: Db, tenantId: string) {
  return db
    .select({ id: categories.id, slug: categories.slug, name: categories.name, emoji: categories.emoji, sort: categories.sort, listings: count(listings.id) })
    .from(categories)
    .leftJoin(listings, and(eq(listings.categoryId, categories.id), eq(listings.status, "live")))
    .where(eq(categories.tenantId, tenantId))
    .groupBy(categories.id)
    .orderBy(asc(categories.sort), asc(categories.name));
}

/** Adds a category, or updates name/emoji/order of an existing slug (slugs never change: they are URLs). */
export async function saveCategory(db: Db, actor: string, tenantId: string, raw: unknown): Promise<SettingsResult> {
  const parsed = categorySchema.safeParse(raw);
  if (!parsed.success) return firstIssue(parsed.error);
  const c = parsed.data;
  const [existing] = await db.select().from(categories).where(and(eq(categories.tenantId, tenantId), eq(categories.slug, c.slug)));
  if (existing) {
    await db.update(categories).set({ name: c.name, emoji: c.emoji, sort: c.sort }).where(eq(categories.id, existing.id));
    await audit(db, actor, "category_updated", c.slug, { before: { name: existing.name, emoji: existing.emoji, sort: existing.sort }, after: c });
    return { ok: true, message: `${c.name} saved.` };
  }
  await db.insert(categories).values({ tenantId, slug: c.slug, name: c.name, emoji: c.emoji, sort: c.sort });
  await audit(db, actor, "category_added", c.slug, c);
  return { ok: true, message: `${c.name} added. Its board is at /in/c/${c.slug} and /global/c/${c.slug}.` };
}

// --- listings --------------------------------------------------------------------

const listingSearchSchema = z.object({
  q: z.string().trim().max(200).optional().default(""),
  status: z.enum(["", "pending", "live", "hidden", "rejected"]).optional().default(""),
  page: z.coerce.number().int().min(1).max(10_000).optional().default(1),
});
export const LISTINGS_PAGE_SIZE = 50;

export async function searchListings(db: Db, tenantId: string, raw: z.input<typeof listingSearchSchema>) {
  const f = listingSearchSchema.parse(raw);
  const conds: (SQL | undefined)[] = [eq(listings.tenantId, tenantId)];
  if (f.status) conds.push(eq(listings.status, f.status));
  if (f.q) {
    const like = `%${f.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    conds.push(or(ilike(listings.title, like), ilike(listings.slug, like), ilike(listings.url, like), ilike(listings.ownerEmail, like)));
  }
  const where = and(...conds);
  const [rows, [{ n }]] = await Promise.all([
    db
      .select({
        l: listings,
        category: categories.slug,
        totals: sql<{ region: string; totalMinor: number }[]>`coalesce((select json_agg(json_build_object('region', t.region, 'totalMinor', t.total_minor)) from ${listingRegionTotals} t where t.listing_id = ${listings.id} and t.total_minor > 0), '[]'::json)`,
        openReports: sql<number>`(select count(*)::int from ${reports} r where r.listing_id = ${listings.id} and r.resolved_at is null)`,
      })
      .from(listings)
      .leftJoin(categories, eq(categories.id, listings.categoryId))
      .where(where)
      .orderBy(desc(listings.updatedAt))
      .limit(LISTINGS_PAGE_SIZE)
      .offset((f.page - 1) * LISTINGS_PAGE_SIZE),
    db.select({ n: count() }).from(listings).where(where),
  ]);
  return {
    page: f.page,
    total: n,
    rows: rows.map((r) => ({
      id: r.l.id,
      slug: r.l.slug,
      title: r.l.title,
      tagline: r.l.tagline,
      url: r.l.url,
      status: r.l.status,
      ownerEmail: r.l.ownerEmail,
      categorySlug: r.category,
      city: r.l.city,
      updatedAt: r.l.updatedAt.toISOString(),
      flagged: (r.l.moderation as { verdict?: string } | null)?.verdict === "review" && !r.l.reviewedAt,
      totals: (typeof r.totals === "string" ? JSON.parse(r.totals) : r.totals) as { region: RegionCode; totalMinor: number }[],
      openReports: Number(r.openReports),
    })),
  };
}

/** Admin text fixes (typos, misleading taglines). Ranks and money can never be edited. */
export async function adminEditListing(db: Db, actor: string, raw: unknown): Promise<SettingsResult> {
  const parsed = editListingSchema.safeParse(raw);
  if (!parsed.success) return firstIssue(parsed.error);
  const input = parsed.data;
  const [l] = await db.select().from(listings).where(eq(listings.id, input.listingId));
  if (!l) return { ok: false, message: "Listing not found." };
  const [cat] = await db.select({ id: categories.id }).from(categories).where(and(eq(categories.tenantId, l.tenantId), eq(categories.slug, input.categorySlug)));
  if (!cat) return { ok: false, message: "Pick a category.", field: "categorySlug" };
  const after = {
    title: cleanText(input.title, 90) ?? l.title,
    tagline: cleanText(input.tagline, 160),
    description: cleanText(input.description, 500),
    logoUrl: input.logoUrl || l.logoUrl,
    categoryId: cat.id,
    city: input.city || null,
  };
  await db.update(listings).set({ ...after, updatedAt: new Date() }).where(eq(listings.id, l.id));
  await audit(db, actor, "listing_edit_admin", l.id, {
    before: { title: l.title, tagline: l.tagline, description: l.description, logoUrl: l.logoUrl, categoryId: l.categoryId, city: l.city },
    after,
  });
  return { ok: true, message: "Saved." };
}

// --- audit log -------------------------------------------------------------------

export async function getAuditLog(db: Db, opts: { q?: string; page?: number } = {}) {
  const page = Math.max(1, opts.page ?? 1);
  const q = opts.q?.trim();
  const where = q ? or(ilike(auditLog.actor, `%${q}%`), ilike(auditLog.action, `%${q}%`), eq(auditLog.target, q)) : undefined;
  const rows = await db
    .select()
    .from(auditLog)
    .where(where)
    .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
    .limit(100)
    .offset((page - 1) * 100);
  return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
}

export async function openReportCount(db: Db): Promise<number> {
  const [r] = await db.select({ n: count() }).from(reports).where(isNull(reports.resolvedAt));
  return r?.n ?? 0;
}
