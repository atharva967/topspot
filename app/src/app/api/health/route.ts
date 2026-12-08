import { NextResponse, connection } from "next/server";
import { getDb } from "@/db/client";
import { checkHealth } from "@/server/ops/health";

/**
 * GET /api/health → 200 {"ok":true,…} when the site can serve customers, 503 when not.
 * Point an uptime monitor (e.g. UptimeRobot) here: it alerts you if the database is down or behind.
 */
export async function GET() {
  await connection();
  const health = await checkHealth(getDb());
  return NextResponse.json(health, {
    status: health.ok ? 200 : 503,
    headers: { "cache-control": "no-store", "x-robots-tag": "noindex" },
  });
}
