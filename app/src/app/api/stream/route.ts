import { getDb } from "@/db/client";
import { hashForAbuse } from "@/server/claims/start-claim";
import { isRegionCode } from "@/server/config/regions";
import { env } from "@/server/env";
import { subscribeBoardUpdates } from "@/server/realtime/bus";
import { releaseStreamSlot, reserveStreamSlot, watchRegionEvents } from "@/server/realtime/region-watch";
import { clientKey } from "@/server/security/client-ip";
import { hit } from "@/server/security/rate-limit";

/**
 * GET /api/stream?region=in — Server-Sent Events: "update" whenever a board in the region changes.
 * Closes after ~55 s (serverless time limits); EventSource reconnects automatically.
 * Limits (audit issue 14): opens per caller are rate-limited, each server instance caps open streams, and
 * all streams on an instance share one database check per region. When refused, the page keeps polling.
 */
const MAX_MS = 55_000;
const HEARTBEAT_MS = 20_000;

export async function GET(req: Request) {
  const region = new URL(req.url).searchParams.get("region");
  if (!isRegionCode(region)) return new Response("bad region", { status: 400 });
  const db = getDb();
  const limit = await hit(db, "streamPerIp", hashForAbuse(clientKey(req.headers), env().IP_HASH_SALT));
  if (!limit.ok) return new Response("too many connections", { status: 429, headers: { "retry-after": String(limit.retryAfterSec) } });
  if (!reserveStreamSlot()) return new Response("busy", { status: 503, headers: { "retry-after": "30" } });

  const enc = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          close();
        }
      };
      const unsubscribe = subscribeBoardUpdates(region, (u) => send("update", u));
      const unwatch = watchRegionEvents(db, region, () =>
        send("update", { region, boardKeys: [], newLeaders: [], at: new Date().toISOString() }),
      );
      const heartbeat = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(enc.encode(`: ping\n\n`));
        } catch {
          close();
        }
      }, HEARTBEAT_MS);
      const endTimer = setTimeout(() => close(), MAX_MS);
      function close() {
        if (closed) return;
        closed = true;
        releaseStreamSlot();
        unsubscribe();
        unwatch();
        clearInterval(heartbeat);
        clearTimeout(endTimer);
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
      cleanup = close;
      req.signal.addEventListener("abort", close);
      controller.enqueue(enc.encode(`retry: 2000\n\n`));
      send("ready", { region, at: new Date().toISOString() });
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}
