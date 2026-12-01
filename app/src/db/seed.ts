/** Seeds reference data: tenant, categories, region settings. Idempotent — safe to run repeatedly. */
import { sql } from "drizzle-orm";
import { DEFAULT_CATEGORIES } from "../server/config/categories";
import { REGIONS } from "../server/config/regions";
import { createDb, type Db, type DbHandle } from "./client";
import { runMigrations } from "./migrate";
import { categories, regionSettings, tenants } from "./schema";

export const DEFAULT_TENANT_SLUG = "topspot";

export async function seedReferenceData(db: Db): Promise<{ tenantId: string }> {
  await db
    .insert(tenants)
    .values({ slug: DEFAULT_TENANT_SLUG, name: "TopSpot" })
    .onConflictDoNothing({ target: tenants.slug });
  const [tenant] = await db.select({ id: tenants.id }).from(tenants).where(sql`${tenants.slug} = ${DEFAULT_TENANT_SLUG}`);

  await db
    .insert(categories)
    .values(DEFAULT_CATEGORIES.map((c, i) => ({ tenantId: tenant.id, slug: c.slug, name: c.name, emoji: c.emoji, sort: i })))
    .onConflictDoUpdate({
      target: [categories.tenantId, categories.slug],
      set: { name: sql`excluded.name`, emoji: sql`excluded.emoji`, sort: sql`excluded.sort` },
    });

  for (const region of Object.values(REGIONS)) {
    await db
      .insert(regionSettings)
      .values({ region: region.code, settings: region })
      .onConflictDoNothing({ target: regionSettings.region }); // never overwrite admin changes
  }
  return { tenantId: tenant.id };
}

async function main() {
  const handle: DbHandle = createDb();
  await runMigrations(handle);
  const { tenantId } = await seedReferenceData(handle.db);
  const count = await handle.db.$count(categories);
  console.log(`✔ seeded tenant ${tenantId} · ${count} categories · ${Object.keys(REGIONS).length} regions (${handle.kind})`);
  await handle.close();
}

if (process.argv[1]?.endsWith("seed.ts")) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
