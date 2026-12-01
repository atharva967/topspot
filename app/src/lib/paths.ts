import type { RegionCode } from "@/server/config/regions";

export type ScopeLink = { type: "region" } | { type: "category"; slug: string } | { type: "city"; slug: string };

/** URL for a board view: /in · /in/today · /in/c/saas · /in/c/saas/today · /in/city/jaipur/today */
export function boardPath(region: RegionCode, scope: ScopeLink, window: "all" | "today"): string {
  let p = `/${region}`;
  if (scope.type === "category") p += `/c/${scope.slug}`;
  if (scope.type === "city") p += `/city/${scope.slug}`;
  return window === "today" ? `${p}/today` : p;
}

/** Parses a board URL back into scope + window (used by tabs and the region switcher). */
export function parseBoardPath(pathname: string): { region: RegionCode; scope: ScopeLink; window: "all" | "today" } | null {
  const m = /^\/(in|global)(?:\/(c|city)\/([a-z0-9-]+))?(\/today)?\/?$/.exec(pathname);
  if (!m) return null;
  const region = m[1] as RegionCode;
  const scope: ScopeLink = m[2] === "c" ? { type: "category", slug: m[3] } : m[2] === "city" ? { type: "city", slug: m[3] } : { type: "region" };
  return { region, scope, window: m[4] ? "today" : "all" };
}
