import { ImageResponse } from "next/og";
import { ogFonts } from "@/server/seo/og-fonts";
import { connection } from "next/server";
import { getDb } from "@/db/client";
import { getRegionMoney } from "@/server/boards/view";
import { isRegionCode } from "@/server/config/regions";
import { getRegionRules } from "@/server/config/region-rules";
import { formatUnits } from "@/server/money";
import { topListings } from "@/server/seo/seo";
import { getDefaultTenantId } from "@/server/tenant";
import { BoardCard, BrandCard, OG_SIZE } from "@/components/seo/og-card";

export const alt = "TopSpot leaderboard: the current top 3";
export const size = OG_SIZE;
export const contentType = "image/png";

/** Share image for /in and /global (and their sub-boards): live top 3 + money raised. */
export default async function Image({
  params,
}: {
  params: Promise<{ region: string }>;
}) {
  const { region } = await params;
  if (!isRegionCode(region))
    return new ImageResponse(<BrandCard />, {
      ...size,
      fonts: await ogFonts(),
    });
  await connection();
  const db = getDb();
  const tenantId = await getDefaultTenantId(db);
  const rules = await getRegionRules(db, region);
  const [top, money] = await Promise.all([
    topListings(db, tenantId, region, 3),
    getRegionMoney(db, tenantId, region),
  ]);
  return new ImageResponse(
    <BoardCard
      region={region}
      name={rules.name}
      rows={top.map((t) => ({
        rank: t.rank,
        title: t.title,
        amount: formatUnits(t.totalUnits, rules),
      }))}
      raised={formatUnits(money.raisedUnits, rules)}
      from={formatUnits(rules.minBidUnits, rules)}
    />,
    { ...size, fonts: await ogFonts() },
  );
}
