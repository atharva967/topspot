import type { Metadata } from "next";
import { CITY_NAMES, INDIA_CITIES, type CitySlug } from "@/server/config/regions";
import { pageMeta } from "@/server/seo/seo";
import { BoardScreen } from "@/components/board/board-screen";

export function generateStaticParams() {
  return INDIA_CITIES.map((city) => ({ region: "in", city }));
}

export async function generateMetadata({ params }: PageProps<"/[region]/city/[city]/today">): Promise<Metadata> {
  const { city } = await params;
  if (!(city in CITY_NAMES)) return {};
  const name = CITY_NAMES[city as CitySlug];
  return pageMeta({ title: `${name} today`, description: `Today's ${name} board on TopSpot India: who paid the most today.`, path: `/in/city/${city}/today` });
}

export default function CityTodayPage({ params }: PageProps<"/[region]/city/[city]/today">) {
  return <BoardScreen params={params} kind="city" window="today" />;
}
