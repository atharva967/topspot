"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

/** Polls payment status every 1.5 s for up to 60 s while the webhook lands (techspec §11.3). */
export function StatusPoller({ pid }: { pid: string }) {
  const router = useRouter();
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const started = Date.now();
    const timer = setInterval(async () => {
      if (Date.now() - started > 60_000) {
        setSlow(true);
        clearInterval(timer);
        return;
      }
      const res = await fetch(`/api/payments/${pid}/status`, { cache: "no-store" }).catch(() => null);
      const json = res?.ok ? ((await res.json()) as { status: string }) : null;
      if (json && json.status !== "created") {
        clearInterval(timer);
        router.refresh();
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [pid, router]);

  return (
    <div>
      <h1 className="text-2xl font-bold">Confirming your payment…</h1>
      <p className="mt-2 text-zinc-500">
        {slow ? "This is taking longer than usual. We'll email you as soon as it's confirmed." : "This usually takes a few seconds."}
      </p>
    </div>
  );
}
