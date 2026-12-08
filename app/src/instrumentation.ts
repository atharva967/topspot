import type { Instrumentation } from "next";

/** Next.js calls this for every unexpected server error (pages, server actions, API routes). */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // notFound(), redirect() and similar are normal control flow, not failures.
  const digest = (err as { digest?: unknown })?.digest;
  if (typeof digest === "string" && /^(NEXT_|DYNAMIC_SERVER_USAGE|BAILOUT_TO_CLIENT_SIDE_RENDERING)/.test(digest)) return;
  const { alertAdmins } = await import("./server/ops/alert");
  await alertAdmins("Server error", err, {
    route: context.routePath,
    type: context.routeType,
    method: request.method,
    path: request.path.split("?")[0],
  });
};
