/**
 * Pure outbid detection (techspec §8). Given the rank changes one payment caused, decide which
 * listings lost something their subscription cares about. No I/O — fully unit-tested.
 */
import type { BoardChange } from "../payments/apply-payment";
import { parseBoardKey } from "../ranking/windows";

export interface AlertRules {
  /** Lost #1 on an all-time board (region, category or city). */
  lostFirst: boolean;
  /** Dropped out of the top N of the region all-time board (null = off). */
  leftTop: number | null;
  /** Lost #1 on today's region board. */
  todayCrownLost: boolean;
}

export const DEFAULT_ALERT_RULES: AlertRules = { lostFirst: true, leftTop: 3, todayCrownLost: true };

export type LossKind = "lost_first" | "left_top" | "lost_today_crown";

export interface Loss {
  boardKey: string;
  kind: LossKind;
  before: number;
  after: number | null;
  /** Who now holds the rank you lost (null if unknown). */
  rivalListingId: string | null;
}

/** Higher = more important; the most important loss becomes the email headline. */
export function lossPriority(l: Loss): number {
  const ref = parseBoardKey(l.boardKey);
  const scope = ref?.scope.type === "region" ? 30 : ref?.scope.type === "category" ? 20 : 10;
  const kind = l.kind === "lost_first" ? 3 : l.kind === "lost_today_crown" ? 2 : 1;
  return scope + kind;
}

export function detectLosses(boards: readonly BoardChange[], listingId: string, rules: AlertRules): Loss[] {
  const losses: Loss[] = [];
  for (const b of boards) {
    const ref = parseBoardKey(b.boardKey);
    if (!ref) continue;
    const change = b.changes.find((c) => c.listingId === listingId);
    if (!change || change.before === null) continue;
    const worsened = change.after === null || change.after > change.before;
    if (!worsened) continue;
    const isDay = ref.window.type === "day";
    const rival = b.newLeader !== listingId ? b.newLeader : null;

    if (change.before === 1) {
      if (isDay && ref.scope.type === "region" && rules.todayCrownLost) {
        losses.push({ boardKey: b.boardKey, kind: "lost_today_crown", before: 1, after: change.after, rivalListingId: rival });
        continue;
      }
      if (!isDay && rules.lostFirst) {
        losses.push({ boardKey: b.boardKey, kind: "lost_first", before: 1, after: change.after, rivalListingId: rival });
        continue;
      }
    }
    if (!isDay && ref.scope.type === "region" && rules.leftTop && change.before <= rules.leftTop && (change.after === null || change.after > rules.leftTop)) {
      // whoever now sits at your old rank isn't tracked here; the payer is the usual culprit
      losses.push({ boardKey: b.boardKey, kind: "left_top", before: change.before, after: change.after, rivalListingId: null });
    }
  }
  return losses.sort((a, b) => lossPriority(b) - lossPriority(a));
}

/** One-line subject start for the alert email. */
export function summarizeLoss(
  l: Loss,
  listingTitle: string,
  rivalTitle: string | null,
  names: { category?: string; city?: string } = {},
): string {
  const ref = parseBoardKey(l.boardKey);
  const where = ref?.scope.type === "category" ? ` in ${names.category ?? "its category"}` : ref?.scope.type === "city" ? ` in ${names.city ?? "its city"}` : "";
  if (l.kind === "lost_first") return `${rivalTitle ?? "Someone"} took #1${where} from ${listingTitle}`;
  if (l.kind === "lost_today_crown") return `${rivalTitle ?? "Someone"} took today's #1 from ${listingTitle}`;
  return `${listingTitle} dropped to #${l.after ?? "–"}`;
}

export function describeLoss(l: Loss, names: { region: string; category?: string; city?: string }): string {
  const ref = parseBoardKey(l.boardKey);
  const where =
    ref?.scope.type === "category"
      ? `${names.category ?? "category"} board`
      : ref?.scope.type === "city"
        ? `${names.city ?? "city"} board`
        : `${names.region} board`;
  if (l.kind === "lost_today_crown") return `#1 today on the ${where}`;
  if (l.kind === "lost_first") return `#1 on the ${where}`;
  return `your top-${l.before <= 3 ? 3 : l.before} spot on the ${where} (now #${l.after ?? "–"})`;
}
