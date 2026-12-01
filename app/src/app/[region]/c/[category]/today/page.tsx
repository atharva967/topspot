import type { Metadata } from "next";
import { DEFAULT_CATEGORIES } from "@/server/config/categories";
import { isRegionCode, REGION_CODES, REGIONS } from "@/server/config/regions";
import { pageMeta } from "@/server/seo/seo";
import { BoardScreen } from "@/components/board/board-screen";

export function generateStaticParams() {
  return REGION_CODES.flatMap((region) => DEFAULT_CATEGORIES.map((c) => ({ region, category: c.slug })));
}

export async function generateMetadata({ params }: PageProps<"/[region]/c/[category]/today">): Promise<Metadata> {
  const { region, category } = await params;
  const cat = DEFAULT_CATEGORIES.find((c) => c.slug === category);
  if (!isRegionCode(region) || !cat) return {};
  const name = REGIONS[region].name;
  return pageMeta({
    title: `${cat.name} today · ${name}`,
    description: `Today's ${cat.name} board on TopSpot ${name}: who paid the most today.`,
    path: `/${region}/c/${cat.slug}/today`,
  });
}

export default function CategoryTodayPage({ params }: PageProps<"/[region]/c/[category]/today">) {
  return <BoardScreen params={params} kind="category" window="today" />;
}
