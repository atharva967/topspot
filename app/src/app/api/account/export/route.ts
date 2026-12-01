import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { exportMyData } from "@/server/account/privacy";
import { currentUser } from "@/server/auth/session";

/** GET /api/account/export — the signed-in user's data as a JSON download (DPDP / GDPR access + portability). */
export async function GET() {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Please log in." }, { status: 401 });
  const data = await exportMyData(getDb(), user.email);
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="topspot-my-data-${new Date().toISOString().slice(0, 10)}.json"`,
      "cache-control": "no-store",
    },
  });
}
