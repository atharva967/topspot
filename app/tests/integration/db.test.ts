import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createDb, type DbHandle } from "@/db/client";
import { runMigrations } from "@/db/migrate";
import { seedReferenceData } from "@/db/seed";
import { categories, listingRegionTotals, listings, payments, regionSettings } from "@/db/schema";

let h: DbHandle;
let tenantId: string;

beforeAll(async () => {
  h = createDb("pglite:memory");
  await runMigrations(h);
  ({ tenantId } = await seedReferenceData(h.db));
});
afterAll(() => h.close());

const listing = (identityKey: string, slug: string) => ({
  tenantId,
  identityKey,
  kind: "web",
  url: `https://${identityKey.slice(4)}`,
  slug,
  title: slug,
  ownerEmail: "owner@example.com",
});

describe("schema + seed (embedded Postgres)", () => {
  it("seeds categories and both regions idempotently", async () => {
    await seedReferenceData(h.db);
    expect(await h.db.$count(categories)).toBe(25);
    const regions = await h.db.select().from(regionSettings);
    expect(regions.map((r) => r.region).sort()).toEqual(["global", "in"]);
  });

  it("one listing per identity key", async () => {
    await h.db.insert(listings).values(listing("web:acme.com", "acme-com"));
    await expect(h.db.insert(listings).values(listing("web:acme.com", "acme-com-2"))).rejects.toThrow();
  });

  it("enforces enums and non-negative money", async () => {
    const [l] = await h.db.select().from(listings).where(eq(listings.slug, "acme-com"));
    const base = {
      tenantId,
      listingId: l.id,
      region: "in",
      amountMinor: 19_900,
      currency: "INR",
      kind: "new",
      email: "owner@example.com",
      termsAcceptedAt: new Date(),
    };
    await expect(h.db.insert(payments).values({ ...base, region: "us" })).rejects.toThrow();
    await expect(h.db.insert(payments).values({ ...base, status: "paid" })).rejects.toThrow();
    await expect(h.db.insert(payments).values({ ...base, amountMinor: -1 })).rejects.toThrow();
    await expect(h.db.insert(payments).values({ ...base, currency: "EUR" })).rejects.toThrow();
    const [p] = await h.db.insert(payments).values(base).returning();
    expect(p.status).toBe("created");
    expect(p.amountMinor).toBe(19_900);
  });

  it("stores large totals exactly as numbers", async () => {
    const [l] = await h.db.select().from(listings).where(eq(listings.slug, "acme-com"));
    await h.db.insert(listingRegionTotals).values({ listingId: l.id, region: "in", totalMinor: 999_999_900, reachedAt: new Date() });
    const [row] = await h.db.select().from(listingRegionTotals).where(eq(listingRegionTotals.listingId, l.id));
    expect(row.totalMinor).toBe(999_999_900);
    expect(typeof row.totalMinor).toBe("number");
  });
});
