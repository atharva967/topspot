import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { tenants } from "@/db/schema";

export const DEFAULT_TENANT_SLUG = "topspot";

const cache = new WeakMap<object, string>();

/** The flagship tenant (multi-tenant boards come in Phase 3). */
export async function getDefaultTenantId(db: Db): Promise<string> {
  const hit = cache.get(db);
  if (hit) return hit;
  const [row] = await db.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, DEFAULT_TENANT_SLUG));
  if (!row) throw new Error("Default tenant missing — run `npm run db:setup`.");
  cache.set(db, row.id);
  return row.id;
}
