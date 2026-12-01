import type { Metadata } from "next";
import { isRegionCode, REGIONS } from "@/server/config/regions";
import { pageMeta } from "@/server/seo/seo";
import { BoardScreen } from "@/components/board/board-screen";

export async function generateMetadata({ params }: PageProps<"/[region]/day/[date]">): Promise<Metadata> {
  const { region, date } = await params;
  if (!isRegionCode(region) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return {};
  const nice = new Date(`${date}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
  const name = REGIONS[region].name;
  return pageMeta({
    title: `${name} board on ${nice}`,
    description: `Final standings of the TopSpot ${name} daily board for ${nice}: who paid the most that day.`,
    path: `/${region}/day/${date}`,
  });
}

/** Daily archive: /in/day/2026-12-15 (prd F-04). */
export default function DayArchivePage({ params }: PageProps<"/[region]/day/[date]">) {
  return <BoardScreen params={params} kind="day" window="today" />;
}
