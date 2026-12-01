import type { Metadata } from "next";
import { isRegionCode, REGIONS } from "@/server/config/regions";
import { pageMeta } from "@/server/seo/seo";
import { BoardScreen } from "@/components/board/board-screen";

export async function generateMetadata({ params }: PageProps<"/[region]/today">): Promise<Metadata> {
  const { region } = await params;
  if (!isRegionCode(region)) return {};
  const name = REGIONS[region].name;
  return pageMeta({
    title: `Today on the ${name} board`,
    description: `Who paid the most today on the TopSpot ${name} board. The daily board resets at midnight ${region === "in" ? "IST" : "UTC"}, so anyone can be #1 today.`,
    path: `/${region}/today`,
  });
}

export default function TodayPage({ params }: PageProps<"/[region]/today">) {
  return <BoardScreen params={params} kind="region" window="today" />;
}
