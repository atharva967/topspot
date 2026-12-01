import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { isRegionCode } from "@/server/config/regions";
import { randomDemoBid } from "@/server/dev/demo";
import { env } from "@/server/env";
import { onPaymentApplied } from "@/server/deps";

/** DEV ONLY: POST /api/dev/random-bid?region=in — a random listing climbs, to watch live animations. */
export async function POST(req: Request) {
  if (!env().devTools || env().paymentsProvider !== "fake") return NextResponse.json({ error: "not found" }, { status: 404 });
  const region = new URL(req.url).searchParams.get("region");
  if (!isRegionCode(region)) return NextResponse.json({ error: "bad region" }, { status: 400 });
  const result = await randomDemoBid(getDb(), region, new Date(), onPaymentApplied);
  return NextResponse.json({ result: result?.status ?? "skipped" });
}
