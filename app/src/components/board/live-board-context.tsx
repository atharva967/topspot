"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { ActivityItem, BoardRow, BoardView } from "@/server/boards/view";
import type { RegionCode } from "@/server/config/regions";

/** Movement since the previous refresh: +2 = moved up two places, "new" = just entered. */
export type Movement = number | "new";

interface LiveBoardState {
  region: RegionCode;
  boardKey: string;
  view: BoardView;
  feed: ActivityItem[];
  movement: Map<string, Movement>;
  /** Listing that just became #1 during this session (drives the celebration). */
  newLeaderId: string | null;
  /** True while the live stream is connected. */
  live: boolean;
  loadingMore: boolean;
  loadMore: () => Promise<void>;
  refresh: () => Promise<void>;
}

const Ctx = createContext<LiveBoardState | null>(null);

export function useLiveBoard(): LiveBoardState {
  const v = useContext(Ctx);
  if (!v) throw new Error("useLiveBoard outside LiveBoardProvider");
  return v;
}

/** Optional variant for components that also render outside a board (e.g. the claim box on /claim). */
export function useLiveBoardOptional(): LiveBoardState | null {
  return useContext(Ctx);
}

const MOVEMENT_TTL = 8000;

/** Cheap fingerprints: everything a row or the stats can show. Equal → nothing to re-render. */
const boardSignature = (v: BoardView) =>
  `${v.key}|${v.total}|${v.stats.raisedUnits}|${v.stats.raisedTodayUnits}|${v.stats.takeFirstUnits}|` +
  v.rows.map((r) => `${r.listingId}:${r.rank}:${r.scoreUnits}:${r.takeThisSpotUnits}:${r.clicks}:${r.cpcUnits}:${r.title}:${r.tagline}:${r.heldFirstSince}`).join(",");
const feedSignature = (f: ActivityItem[]) => f.map((a) => a.id).join(",");

/**
 * Keeps a board fresh. Step 3: polls every `pollMs` while the tab is visible.
 * Step 4 swaps polling for server-sent events; consumers don't change.
 */
export function LiveBoardProvider({
  initial,
  initialFeed,
  pollMs = 8000,
  children,
}: {
  initial: BoardView;
  initialFeed: ActivityItem[];
  pollMs?: number;
  children: React.ReactNode;
}) {
  const [view, setView] = useState(initial);
  const [feed, setFeed] = useState(initialFeed);
  const [movement, setMovement] = useState<Map<string, Movement>>(new Map());
  const [newLeaderId, setNewLeaderId] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);
  const feedRef = useRef(feed);
  useEffect(() => {
    feedRef.current = feed;
  }, [feed]);

  // A different board was navigated to → reset to the server-rendered data.
  const [key, setKey] = useState(initial.key);
  if (key !== initial.key) {
    setKey(initial.key);
    setView(initial);
    setFeed(initialFeed);
    setMovement(new Map());
    setNewLeaderId(null);
  }

  const apply = useCallback((next: BoardView, nextFeed?: ActivityItem[]) => {
    const prev = viewRef.current;
    if (next.key !== prev.key) return;
    const prevRank = new Map(prev.rows.map((r) => [r.listingId, r.rank]));
    const moves = new Map<string, Movement>();
    for (const r of next.rows) {
      const before = prevRank.get(r.listingId);
      if (before === undefined) {
        if (prev.rows.length === 0 || r.rank <= prev.rows.length) moves.set(r.listingId, "new");
      } else if (before !== r.rank) moves.set(r.listingId, before - r.rank);
    }
    if (moves.size) {
      setMovement(moves);
      setTimeout(() => setMovement((m) => (m === moves ? new Map() : m)), MOVEMENT_TTL);
    }
    const prevLeader = prev.rows[0]?.listingId;
    const nextLeader = next.rows[0]?.listingId;
    if (nextLeader && prevLeader && nextLeader !== prevLeader) setNewLeaderId(nextLeader);
    // Skip re-rendering 50+ animated rows when a background refresh brings nothing new (keeps phones smooth).
    if (boardSignature(next) !== boardSignature(prev)) setView(next);
    if (nextFeed && feedSignature(nextFeed) !== feedSignature(feedRef.current)) setFeed(nextFeed);
  }, []);

  const fetchView = useCallback(async (limit: number, offset = 0, withFeed = false): Promise<(BoardView & { feed?: ActivityItem[] }) | null> => {
    const q = new URLSearchParams({ key: viewRef.current.key, limit: String(limit), offset: String(offset), feed: withFeed ? "1" : "0" });
    const res = await fetch(`/api/boards?${q}`, { cache: "no-store" }).catch(() => null);
    return res?.ok ? res.json() : null;
  }, []);

  const refresh = useCallback(async () => {
    const limit = Math.min(100, Math.max(50, viewRef.current.rows.length));
    const next = await fetchView(limit, 0, true);
    if (next) apply(next, next.feed);
  }, [apply, fetchView]);

  const loadMore = useCallback(async () => {
    setLoadingMore(true);
    const cur = viewRef.current;
    const next = await fetchView(50, cur.rows.length);
    if (next && next.key === cur.key) {
      const seen = new Set(cur.rows.map((r) => r.listingId));
      setView({ ...next, rows: [...cur.rows, ...next.rows.filter((r: BoardRow) => !seen.has(r.listingId))] });
    }
    setLoadingMore(false);
  }, [fetchView]);

  // Live updates: server-sent events push "something changed" → we refetch the board.
  // Polling stays on as a safety net (slow while the stream is healthy, fast if it isn't).
  const streamOk = useRef(false);
  const [live, setLive] = useState(false);
  const region = view.region;
  useEffect(() => {
    if (pollMs > 600_000 || typeof EventSource === "undefined") return; // archives don't stream
    let debounce: ReturnType<typeof setTimeout> | undefined;
    const es = new EventSource(`/api/stream?region=${region}`);
    es.addEventListener("ready", () => {
      streamOk.current = true;
      setLive(true);
    });
    es.addEventListener("update", () => {
      clearTimeout(debounce);
      debounce = setTimeout(() => void refresh(), 250);
    });
    es.onerror = () => {
      streamOk.current = false;
      setLive(false); // EventSource reconnects by itself
    };
    return () => {
      clearTimeout(debounce);
      es.close();
      streamOk.current = false;
    };
  }, [region, refresh, pollMs]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const loop = async () => {
      if (document.visibilityState === "visible") await refresh();
      timer = setTimeout(loop, streamOk.current ? Math.max(pollMs, 30_000) : pollMs);
    };
    timer = setTimeout(loop, pollMs);
    const onVisible = () => document.visibilityState === "visible" && refresh();
    const onBid = () => refresh();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("topspot:refresh", onBid);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("topspot:refresh", onBid);
    };
  }, [refresh, pollMs]);

  return (
    <Ctx.Provider value={{ region: view.region, boardKey: view.key, view, feed, movement, newLeaderId, live, loadingMore, loadMore, refresh }}>
      {children}
    </Ctx.Provider>
  );
}

/** Ask the claim box to prefill an amount and scroll into view. */
export function requestClaim(amountUnits: number) {
  window.dispatchEvent(new CustomEvent("topspot:claim", { detail: { amountUnits } }));
}
