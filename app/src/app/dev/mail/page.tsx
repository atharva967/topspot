import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { emailLog } from "@/db/schema";
import { env } from "@/server/env";

/** DEV ONLY mailbox: every email the app "sent" (receipts, outbid alerts). Open one to see it rendered. */
export default function DevMailPage(props: PageProps<"/dev/mail">) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-10">
      <p className="text-xs font-semibold tracking-widest text-amber-600 uppercase">Dev mailbox</p>
      <Suspense fallback={<p className="mt-6">Loading…</p>}>
        <Mailbox searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}

async function Mailbox({ searchParams }: { searchParams: PageProps<"/dev/mail">["searchParams"] }) {
  await connection();
  if (!env().devTools) notFound();
  const id = Number((await searchParams).id ?? 0);
  const db = getDb();
  const list = await db
    .select({ id: emailLog.id, kind: emailLog.kind, to: emailLog.to, subject: emailLog.subject, status: emailLog.status, at: emailLog.createdAt })
    .from(emailLog)
    .orderBy(desc(emailLog.id))
    .limit(40);
  const [open] = id ? await db.select().from(emailLog).where(eq(emailLog.id, id)) : list.length ? await db.select().from(emailLog).where(eq(emailLog.id, list[0].id)) : [];

  return (
    <div className="mt-4 grid gap-6 lg:grid-cols-[360px_1fr]">
      <ul className="space-y-1">
        {list.length === 0 && <li className="text-muted">No emails yet — make a payment or click “Simulate a bid”.</li>}
        {list.map((m) => (
          <li key={m.id}>
            <Link
              href={`/dev/mail?id=${m.id}`}
              className={`block rounded-xl border px-3 py-2 text-sm ${open?.id === m.id ? "border-accent bg-accent-soft" : "border-line hover:bg-sunken"}`}
            >
              <span className="flex justify-between gap-2 text-xs text-muted">
                <span>
                  {m.kind === "outbid" ? "🔔 outbid" : m.kind === "receipt" ? "🧾 receipt" : m.kind} · {m.to}
                </span>
                <span>{m.at.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</span>
              </span>
              <span className="mt-0.5 line-clamp-2 font-medium">{m.subject}</span>
              {m.status !== "sent" && <span className="text-xs text-down">{m.status}</span>}
            </Link>
          </li>
        ))}
      </ul>
      {open && (
        <div className="overflow-hidden rounded-2xl border border-line">
          <div className="border-b border-line bg-sunken px-4 py-3 text-sm">
            <p>
              <b>To:</b> {open.to} · <b>via</b> {open.provider}
            </p>
            <p className="mt-1 font-semibold">{open.subject}</p>
          </div>
          <iframe title="Email preview" srcDoc={open.html} sandbox="allow-popups allow-popups-to-escape-sandbox" className="h-[720px] w-full bg-white" />
        </div>
      )}
    </div>
  );
}
