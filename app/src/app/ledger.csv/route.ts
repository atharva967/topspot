import { connection } from "next/server";
import { getDb } from "@/db/client";
import { isRegionCode } from "@/server/config/regions";
import { env } from "@/server/env";
import { getLedgerRows, LEDGER_CSV_MAX_ROWS, ledgerCsv } from "@/server/ledger/ledger";
import { getDefaultTenantId } from "@/server/tenant";

/** GET /ledger.csv?region=in|global — the whole public ledger as a spreadsheet (prd F-21). */
export async function GET(req: Request) {
  await connection();
  const r = new URL(req.url).searchParams.get("region");
  const region = isRegionCode(r) ? r : null;
  const db = getDb();
  const rows = await getLedgerRows(db, await getDefaultTenantId(db), { region, limit: LEDGER_CSV_MAX_ROWS });
  const day = new Date().toISOString().slice(0, 10);
  return new Response(ledgerCsv(rows, env().APP_URL), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="topspot-ledger-${region ?? "all"}-${day}.csv"`,
      "cache-control": "public, max-age=60, s-maxage=300",
    },
  });
}
