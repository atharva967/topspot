import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { events } from "@/db/schema";
import { isRegionCode } from "@/server/config/regions";
import { subscribeBoardUpdates } from "@/server/realtime/bus";

/**
 * GET /api/stream?region=in — Server-Sent Events: "update" whenever a board in the region changes.
 * Closes after ~55 s (serverless time limits); EventSource reconnects automatically.
 */
const MAX_MS = 55_000;
const DB_CHECK_MS = 3_000;
const HEARTBEAT_MS = 20_000;

export async function GET(req: Request) {
  const region = new URL(req.url).searchParams.get("region");
  if (!isRegionCode(region)) return new Response("bad region", { status: 400 });
  const db = getDb();
  const latestId = async () =>
    (await db.select({ id: events.id }).from(events).where(eq(events.region, region)).orderBy(desc(events.id)).limit(1))[0]?.id ?? 0;
  let lastSeen = await latestId();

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
      const dbTimer = setInterval(async () => {
        try {
          const id = await latestId();
          if (id > lastSeen) {
            lastSeen = id;
            send("update", { region, boardKeys: [], newLeaders: [], at: new Date().toISOString() });
          }
        } catch {
          /* transient DB error — next tick retries */
        }
      }, DB_CHECK_MS);
      const heartbeat = setInterval(() => {
        if (!closed) controller.enqueue(enc.encode(`: ping\n\n`));
      }, HEARTBEAT_MS);
      const endTimer = setTimeout(() => close(), MAX_MS);
      function close() {
        if (closed) return;
        closed = true;
        unsubscribe();
        clearInterval(dbTimer);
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
