"use server";

import { redirect } from "next/navigation";
import { getDb } from "@/db/client";
import { unsubscribeWithToken } from "@/server/alerts/unsubscribe";
import { env } from "@/server/env";

export async function unsubscribeAction(form: FormData): Promise<void> {
  const t = String(form.get("t") ?? "");
  await unsubscribeWithToken(getDb(), t, env().RETAKE_LINK_SECRET);
  redirect(`/alerts/unsubscribe?t=${encodeURIComponent(t)}&done=1`);
}
