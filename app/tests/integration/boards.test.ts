import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createDb, type DbHandle } from "@/db/client";
import { runMigrations } from "@/db/migrate";
import { seedReferenceData } from "@/db/seed";
import { listings } from "@/db/schema";
import { getListingMeta, getListingView } from "@/server/boards/listing-view";
import { getActivity, getBoardView, getCategories } from "@/server/boards/view";
import { isLiveListingSlug, listingSlugFromPath } from "@/server/listings/exists";
import { DEMO_GLOBAL, DEMO_IN, demoBid, randomDemoBid, seedDemo } from "@/server/dev/demo";

let h: DbHandle;
let tenantId: string;
const now = new Date("2026-12-10T08:00:00Z"); // 13:30 IST

beforeAll(async () => {
  h = createDb("pglite:memory");
  await runMigrations(h);
  ({ tenantId } = await seedReferenceData(h.db));
  await seedDemo(h.db, now);
});
afterAll(() => h.close());

describe("board view", () => {
  it("returns ranked rows with prices to take each spot", async () => {
    const v = await getBoardView(h.db, tenantId, { region: "in", scope: { type: "region" }, window: { type: "all" } }, { now });
    expect(v.total).toBe(DEMO_IN.length);
    expect(v.rows.map((r) => r.rank)).toEqual(v.rows.map((_, i) => i + 1));
    for (let i = 1; i < v.rows.length; i++) expect(v.rows[i - 1].scoreUnits).toBeGreaterThanOrEqual(v.rows[i].scoreUnits);

    const [first, second] = v.rows;
    expect(first.takeThisSpotUnits).toBe(Math.max(first.scoreUnits + 200, Math.ceil(first.scoreUnits * 1.05)));
    expect(second.takeThisSpotUnits).toBe(Math.max(second.scoreUnits + 1, 199));
    expect(first.heldFirstSince).not.toBeNull();
    expect(second.heldFirstSince).toBeNull();
    expect(first.category).toMatchObject({ slug: expect.any(String), name: expect.any(String) });
    expect(v.stats.topUnits).toBe(first.scoreUnits);
    expect(v.stats.takeFirstUnits).toBe(first.takeThisSpotUnits);
    expect(v.stats.raisedUnits).toBeGreaterThanOrEqual(v.rows.reduce((a, r) => a + r.scoreUnits, 0));
  });

  it("pages with offset/limit", async () => {
    const ref = { region: "in" as const, scope: { type: "region" as const }, window: { type: "all" as const } };
    const p1 = await getBoardView(h.db, tenantId, ref, { limit: 5, now });
    const p2 = await getBoardView(h.db, tenantId, ref, { offset: 5, limit: 5, now });
    expect(p1.rows).toHaveLength(5);
    expect(p2.rows[0].rank).toBe(6);
    expect(new Set([...p1.rows, ...p2.rows].map((r) => r.listingId)).size).toBe(10);
  });

  it("category and city boards only include matching listings", async () => {
    const fin = await getBoardView(h.db, tenantId, { region: "in", scope: { type: "category", slug: "fintech" }, window: { type: "all" } }, { now });
    expect(fin.rows.length).toBe(DEMO_IN.filter((d) => d.cat === "fintech").length);
    expect(fin.rows.every((r) => r.category?.slug === "fintech")).toBe(true);
    const jaipur = await getBoardView(h.db, tenantId, { region: "in", scope: { type: "city", slug: "jaipur" }, window: { type: "all" } }, { now });
    expect(jaipur.rows.every((r) => r.city === "jaipur")).toBe(true);
    expect(jaipur.rows.length).toBe(DEMO_IN.filter((d) => d.city === "jaipur").length);
  });

  it("Global and India boards are separate", async () => {
    const g = await getBoardView(h.db, tenantId, { region: "global", scope: { type: "region" }, window: { type: "all" } }, { now });
    expect(g.total).toBe(DEMO_GLOBAL.length);
    expect(g.rows.some((r) => r.slug.endsWith("-in"))).toBe(false);
  });

  it("an empty board still prices #1 at the minimum", async () => {
    const empty = await getBoardView(h.db, tenantId, { region: "in", scope: { type: "category", slug: "real-estate" }, window: { type: "all" } }, { now });
    expect(empty.rows).toEqual([]);
    expect(empty.stats.takeFirstUnits).toBe(199);
  });
});

describe("activity + live changes", () => {
  it("feed is newest first and includes #1 changes", async () => {
    const feed = await getActivity(h.db, tenantId, "in", { now, limit: 50 });
    expect(feed.length).toBeGreaterThan(5);
    for (let i = 1; i < feed.length; i++) expect(feed[i - 1].at >= feed[i].at).toBe(true);
    expect(feed.some((f) => f.type === "took_first")).toBe(true);
    expect(feed.every((f) => f.listing.title.length > 0)).toBe(true);
  });

  it("a climbing bid shows up in the next board read", async () => {
    const ref = { region: "in" as const, scope: { type: "region" as const }, window: { type: "all" as const } };
    const before = await getBoardView(h.db, tenantId, ref, { now });
    const last = before.rows.at(-1)!;
    await demoBid(h.db, { listingId: last.listingId, tenantId, region: "in", units: before.rows[0].scoreUnits, at: new Date(now.getTime() + 60_000) });
    const after = await getBoardView(h.db, tenantId, ref, { now });
    expect(after.rows[0].listingId).toBe(last.listingId);
    expect(after.rows[0].heldFirstSince).toBe(new Date(now.getTime() + 60_000).toISOString());
    expect(await randomDemoBid(h.db, "in", new Date(now.getTime() + 120_000))).toMatchObject({ status: "applied" });
  });
});

describe("listing page data", () => {
  it("has ranks on every board, history and neighbours", async () => {
    const [l] = await h.db.select().from(listings).where(eq(listings.slug, "ledgerly-in"));
    const v = await getListingView(h.db, tenantId, "ledgerly-in", now);
    expect(v?.title).toBe(l.title);
    const india = v!.regions.find((r) => r.region === "in")!;
    expect(india.ranks.map((r) => r.boardKey)).toEqual(expect.arrayContaining(["in:all", "in:cat:fintech:all", "in:city:bengaluru:all"]));
    expect(india.totalUnits).toBeGreaterThan(0);
    expect(india.neighbours.length).toBeGreaterThan(0);
    expect(india.neighbours.every((n) => n.slug !== "ledgerly-in")).toBe(true);
    expect(india.history.length).toBeGreaterThan(0);

    const meta = await getListingMeta(h.db, tenantId, "ledgerly-in");
    expect(meta).toMatchObject({ region: "in", rank: india.ranks[0].rank });
  });

  it("returns null for unknown or hidden listings", async () => {
    expect(await getListingView(h.db, tenantId, "nope", now)).toBeNull();
    expect(await isLiveListingSlug(h.db, "kiranaos-in")).toBe(true);
    await h.db.update(listings).set({ status: "hidden" }).where(eq(listings.slug, "kiranaos-in"));
    expect(await getListingView(h.db, tenantId, "kiranaos-in", now)).toBeNull();
    expect(await getListingMeta(h.db, tenantId, "kiranaos-in")).toBeNull();
  });

  it("the Proxy 404 check agrees with the listing page (live = exists; unknown or hidden = 404)", async () => {
    expect(await isLiveListingSlug(h.db, "ledgerly-in")).toBe(true);
    expect(await getListingView(h.db, tenantId, "ledgerly-in", now)).not.toBeNull();
    expect(await isLiveListingSlug(h.db, "nope")).toBe(false);
    expect(await isLiveListingSlug(h.db, "kiranaos-in")).toBe(false); // hidden in the test above
  });

  it("only plain /p/<slug> paths are checked by Proxy", () => {
    expect(listingSlugFromPath("/p/ledgerly-in")).toBe("ledgerly-in");
    expect(listingSlugFromPath("/p/ledgerly-in/")).toBe("ledgerly-in");
    expect(listingSlugFromPath("/p/caf%C3%A9")).toBe("café");
    expect(listingSlugFromPath("/p/ledgerly-in/opengraph-image")).toBeNull();
    expect(listingSlugFromPath("/p/")).toBeNull();
    expect(listingSlugFromPath("/in")).toBeNull();
    expect(listingSlugFromPath("/p/%E0%A4")).toBeNull();
  });

  it("lists categories in order", async () => {
    const cats = await getCategories(h.db, tenantId);
    expect(cats[0].slug).toBe("ai");
    expect(cats).toHaveLength(25);
  });
});
