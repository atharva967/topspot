/**
 * Live region rules (prd F-07 "all values admin-configurable", techspec §4: rules live in `region_settings`).
 * The code in regions.ts is the default; the money rules below can be overridden from /admin/settings
 * without a deploy. Everything that enforces or quotes a price reads rules through getRegionRules().
 */
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db/client";
import { regionSettings } from "@/db/schema";
import { REGIONS, type RegionCode, type RegionRules } from "./regions";

export const EDITABLE_RULES = ["minBidUnits", "raiseStepUnits", "takeFirstAbsUnits", "takeFirstPct", "maxBidUnits"] as const;
export type EditableRule = (typeof EDITABLE_RULES)[number];
export type RuleOverrides = Pick<RegionRules, EditableRule>;

/** Admin input → validated rules. Whole currency units only (money is never a float), except the % for taking #1. */
export const ruleOverridesSchema = z
  .object({
    minBidUnits: z.coerce.number().int().min(1).max(1_000_000),
    raiseStepUnits: z.coerce.number().int().min(1).max(1_000_000),
    takeFirstAbsUnits: z.coerce.number().int().min(0).max(1_000_000),
    takeFirstPct: z.coerce.number().min(0).max(1),
    maxBidUnits: z.coerce.number().int().min(1).max(99_999_999),
  })
  .refine((r) => r.maxBidUnits > r.minBidUnits, { message: "The maximum must be above the minimum.", path: ["maxBidUnits"] });

const CACHE_MS = 30_000;
const cache = new WeakMap<object, Map<RegionCode, { at: number; rules: RegionRules }>>();

export function mergeRules(region: RegionCode, stored: unknown): RegionRules {
  const base = REGIONS[region];
  const parsed = ruleOverridesSchema.safeParse({ ...pick(base), ...(stored && typeof stored === "object" ? pickKnown(stored as Record<string, unknown>) : {}) });
  return parsed.success ? { ...base, ...parsed.data } : base; // a broken row never breaks payments
}

function pick(r: RegionRules): RuleOverrides {
  return Object.fromEntries(EDITABLE_RULES.map((k) => [k, r[k]])) as RuleOverrides;
}
function pickKnown(o: Record<string, unknown>) {
  return Object.fromEntries(EDITABLE_RULES.filter((k) => o[k] !== undefined && o[k] !== null).map((k) => [k, o[k]]));
}

export async function getRegionRules(db: Db, region: RegionCode, now = Date.now()): Promise<RegionRules> {
  const perDb = cache.get(db) ?? new Map();
  cache.set(db, perDb);
  const hit = perDb.get(region);
  if (hit && now - hit.at < CACHE_MS) return hit.rules;
  const [row] = await db.select({ settings: regionSettings.settings }).from(regionSettings).where(eq(regionSettings.region, region));
  const rules = mergeRules(region, row?.settings);
  perDb.set(region, { at: now, rules });
  return rules;
}

export function invalidateRegionRules(db: Db): void {
  cache.delete(db);
}

/** Only the editable numbers, for the client (claim box) — names/locale/cities stay in code. */
export function clientRules(r: RegionRules): RuleOverrides {
  return pick(r);
}
