import type { Metadata } from "next";
import { CITY_NAMES, INDIA_CITIES, type CitySlug } from "@/server/config/regions";
import { pageMeta } from "@/server/seo/seo";
import { BoardScreen } from "@/components/board/board-screen";

export function generateStaticParams() {
  return INDIA_CITIES.map((city) => ({ region: "in", city }));
}

export async function generateMetadata({ params }: PageProps<"/[region]/city/[city]">): Promise<Metadata> {
  const { city } = await params;
  if (!(city in CITY_NAMES)) return {};
  const name = CITY_NAMES[city as CitySlug];
  return pageMeta({
    title: `${name} leaderboard`,
    description: `Top startups and makers from ${name} on TopSpot India, ranked by what they paid. Pay with UPI to claim a spot.`,
    path: `/in/city/${city}`,
  });
}

export default function CityPage({ params }: PageProps<"/[region]/city/[city]">) {
  return <BoardScreen params={params} kind="city" window="all" />;
}
