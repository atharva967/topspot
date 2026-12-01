import type { Metadata } from "next";
import { isRegionCode } from "@/server/config/regions";
import { pageMeta, REGION_LANGUAGES } from "@/server/seo/seo";
import { BoardScreen } from "@/components/board/board-screen";

export async function generateMetadata({ params }: PageProps<"/[region]">): Promise<Metadata> {
  const { region } = await params;
  if (!isRegionCode(region)) return {};
  return pageMeta({
    title: region === "in" ? "India leaderboard — pay with UPI" : "Global leaderboard",
    description:
      region === "in"
        ? "India's pay-to-rank leaderboard for makers: pay with UPI, the biggest total is #1. Outbid alerts and real click stats."
        : "The global pay-to-rank leaderboard for makers: the biggest total is #1. Outbid alerts and real click stats.",
    path: `/${region}`,
    languages: REGION_LANGUAGES,
  });
}

export default function RegionBoardPage({ params }: PageProps<"/[region]">) {
  return <BoardScreen params={params} kind="region" window="all" />;
}
