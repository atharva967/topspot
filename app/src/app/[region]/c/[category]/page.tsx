import type { Metadata } from "next";
import { DEFAULT_CATEGORIES } from "@/server/config/categories";
import { isRegionCode, REGION_CODES, REGIONS } from "@/server/config/regions";
import { pageMeta } from "@/server/seo/seo";
import { BoardScreen } from "@/components/board/board-screen";

export function generateStaticParams() {
  return REGION_CODES.flatMap((region) => DEFAULT_CATEGORIES.map((c) => ({ region, category: c.slug })));
}

export async function generateMetadata({ params }: PageProps<"/[region]/c/[category]">): Promise<Metadata> {
  const { region, category } = await params;
  const cat = DEFAULT_CATEGORIES.find((c) => c.slug === category);
  if (!isRegionCode(region) || !cat) return {};
  const name = REGIONS[region].name;
  return pageMeta({
    title: `${cat.name} leaderboard · ${name}`,
    description: `Top ${cat.name} products on the TopSpot ${name} board, ranked by what they paid. See their clicks and claim a spot.`,
    path: `/${region}/c/${cat.slug}`,
  });
}

export default function CategoryPage({ params }: PageProps<"/[region]/c/[category]">) {
  return <BoardScreen params={params} kind="category" window="all" />;
}
