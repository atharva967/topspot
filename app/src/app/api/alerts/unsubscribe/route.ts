import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { unsubscribeWithToken } from "@/server/alerts/unsubscribe";
import { env } from "@/server/env";

/** RFC 8058 one-click unsubscribe (mail clients POST here from the List-Unsubscribe header). */
export async function POST(req: Request) {
  const t = new URL(req.url).searchParams.get("t") ?? "";
  const res = await unsubscribeWithToken(getDb(), t, env().RETAKE_LINK_SECRET);
  return NextResponse.json({ ok: res.ok }, { status: res.ok ? 200 : 400 });
}
