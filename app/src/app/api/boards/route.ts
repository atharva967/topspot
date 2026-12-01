import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db/client";
import { getActivity, getBoardView } from "@/server/boards/view";
import { parseBoardKey } from "@/server/ranking/windows";
import { getDefaultTenantId } from "@/server/tenant";

const query = z.object({
  key: z.string().max(80),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  feed: z.enum(["0", "1"]).default("0"),
});

/** GET /api/boards?key=in:all&offset=0&limit=50&feed=1 — board rows + stats (+ activity) for live refresh. */
export async function GET(req: Request) {
  const parsed = query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) return NextResponse.json({ error: "bad query" }, { status: 400 });
  const ref = parseBoardKey(parsed.data.key);
  if (!ref) return NextResponse.json({ error: "unknown board" }, { status: 404 });

  const db = getDb();
  const tenantId = await getDefaultTenantId(db);
  const [view, feed] = await Promise.all([
    getBoardView(db, tenantId, ref, { offset: parsed.data.offset, limit: parsed.data.limit }),
    parsed.data.feed === "1" ? getActivity(db, tenantId, ref.region) : Promise.resolve(undefined),
  ]);
  return NextResponse.json({ ...view, feed }, { headers: { "cache-control": "no-store" } });
}
