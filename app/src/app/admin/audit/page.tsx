import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { getDb } from "@/db/client";
import { requireAdmin } from "@/server/admin/guard";
import { getAuditLog } from "@/server/admin/settings";
import { field } from "@/components/admin/forms";
import { cn } from "@/lib/cn";

export const metadata = { title: "Audit log" };

export default function AuditPage(props: PageProps<"/admin/audit">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-3xl bg-sunken" />}>
      <Audit searchParams={props.searchParams} />
    </Suspense>
  );
}

async function Audit({ searchParams }: { searchParams: PageProps<"/admin/audit">["searchParams"] }) {
  const sp = await searchParams;
  await connection();
  await requireAdmin("/admin/audit");
  const q = typeof sp.q === "string" ? sp.q.slice(0, 200) : "";
  const page = Math.max(1, Number(typeof sp.page === "string" ? sp.page : 1) || 1);
  const rows = await getAuditLog(getDb(), { q, page });

  return (
    <div>
      <h1 className="font-display text-3xl font-extrabold tracking-tight">Audit log</h1>
      <p className="mt-1 text-sm text-muted">Every admin action, owner edit, payment change and 2FA attempt. Newest first; nothing here can be edited.</p>
      <form className="mt-5 flex gap-2" role="search">
        <input name="q" defaultValue={q} placeholder="actor, action or exact target id" className={cn(field, "flex-1")} />
        <button className="rounded-lg bg-fg px-4 py-1.5 text-sm font-semibold text-bg">Filter</button>
      </form>
      <div className="mt-4 overflow-x-auto rounded-3xl border border-line bg-elev">
        <table className="w-full min-w-[760px] text-sm [&_td]:px-3 [&_th]:px-3">
          <thead className="text-left text-xs text-muted uppercase">
            <tr>
              <th className="px-4 py-3">When (UTC)</th>
              <th>Actor</th>
              <th>Action</th>
              <th>Target</th>
              <th className="px-4">Details</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-line align-top">
                <td className="px-4 py-2 font-mono text-xs whitespace-nowrap text-muted">{r.createdAt.replace("T", " ").slice(0, 19)}</td>
                <td className="max-w-[180px] truncate py-2">{r.actor}</td>
                <td className={cn("py-2 font-semibold", /failed|rejected|banned|refund/.test(r.action) && "text-down")}>{r.action}</td>
                <td className="max-w-[160px] truncate py-2 font-mono text-xs text-muted">{r.target}</td>
                <td className="px-4 py-2">
                  {r.data ? <code className="block max-w-[420px] truncate font-mono text-xs text-muted" title={JSON.stringify(r.data)}>{JSON.stringify(r.data)}</code> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <nav className="mt-4 flex justify-between text-sm">
        {page > 1 ? <Link href={`/admin/audit?${new URLSearchParams({ q, page: String(page - 1) })}`}>← Newer</Link> : <span />}
        {rows.length === 100 ? <Link href={`/admin/audit?${new URLSearchParams({ q, page: String(page + 1) })}`}>Older →</Link> : <span />}
      </nav>
    </div>
  );
}
