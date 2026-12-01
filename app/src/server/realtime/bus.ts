/**
 * In-process pub/sub for live board updates (techspec §10).
 * Same-instance subscribers are notified instantly; the SSE endpoint also watches the latest
 * event id in Postgres, so updates still arrive (within ~3 s) when the payment webhook ran on a
 * different server instance. (Upstash Redis pub/sub can replace the DB check later.)
 */
import { EventEmitter } from "node:events";
import type { RegionCode } from "../config/regions";

export interface BoardUpdate {
  region: RegionCode;
  boardKeys: string[];
  /** Listing that just took #1 on some board (for client-side celebrations). */
  newLeaders: { boardKey: string; listingId: string }[];
  at: string;
}

const g = globalThis as unknown as { __topspotBus?: EventEmitter };
const bus = (g.__topspotBus ??= Object.assign(new EventEmitter(), {}).setMaxListeners(10_000));

export function publishBoardUpdate(update: BoardUpdate): void {
  bus.emit(`region:${update.region}`, update);
}

export function subscribeBoardUpdates(region: RegionCode, fn: (u: BoardUpdate) => void): () => void {
  const ch = `region:${region}`;
  bus.on(ch, fn);
  return () => bus.off(ch, fn);
}
