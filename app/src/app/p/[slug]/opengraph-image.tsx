import { ImageResponse } from "next/og";
import { ogFonts } from "@/server/seo/og-fonts";
import { connection } from "next/server";
import { getDb } from "@/db/client";
import { getListingView } from "@/server/boards/listing-view";
import { REGIONS } from "@/server/config/regions";
import { formatUnits } from "@/server/money";
import { getDefaultTenantId } from "@/server/tenant";
import { BrandCard, ListingCard, OG_SIZE } from "@/components/seo/og-card";

export const alt = "Listing rank on TopSpot";
export const size = OG_SIZE;
export const contentType = "image/png";

/** Share image for a listing page: its best rank, total paid and clicks. */
export default async function Image({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  await connection();
  const db = getDb();
  const l = await getListingView(db, await getDefaultTenantId(db), slug);
  if (!l)
    return new ImageResponse(<BrandCard />, {
      ...size,
      fonts: await ogFonts(),
    });
  const r = l.regions[0];
  const main = r?.ranks[0];
  return new ImageResponse(
    <ListingCard
      region={r?.region ?? null}
      boardName={r ? `${REGIONS[r.region].name} board` : "Leaderboard"}
      title={l.title}
      tagline={l.tagline}
      rank={main?.rank ?? null}
      of={main?.of ?? null}
      paid={r ? formatUnits(r.totalUnits, REGIONS[r.region]) : null}
      clicks={r?.clicks ?? null}
    />,
    { ...size, fonts: await ogFonts() },
  );
}
