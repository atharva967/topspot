// `npm run dev` — the Next.js dev server, plus a background "warm-up": dev mode compiles each page the first
// time it's opened (3–4 s each), so we open the main pages once ourselves as soon as the server is up.
// Plain dev server without warm-up: `npm run dev:plain`.
import { spawn } from "node:child_process";

const args = process.argv.slice(2);
const portIdx = args.indexOf("--port");
const port = portIdx >= 0 ? args[portIdx + 1] : process.env.PORT || "3000";
const base = `http://localhost:${port}`;

const child = spawn("npx", ["next", "dev", "-p", port, ...args.filter((a, i) => a !== "--port" && args[i - 1] !== "--port")], {
  stdio: "inherit",
  shell: true,
});
child.on("exit", (code) => process.exit(code ?? 0));
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => child.kill(sig));

const PAGES = [
  "/in",
  "/global",
  "/in/today",
  "/in/c/saas",
  "/in/city/bengaluru",
  "/in/day/2026-01-01",
  "/ledger",
  "/login",
  "/dev/mail",
  "/dev/claim",
  "/auth/verify",
  "/claim",
  "/success?pid=00000000-0000-0000-0000-000000000000",
  "/api/boards?key=in:all",
  "/api/claim-preview?region=in&amount=500",
];

async function up() {
  for (let i = 0; i < 120; i++) {
    try {
      await fetch(`${base}/api/boards?key=in:all`, { signal: AbortSignal.timeout(60_000) });
      return true;
    } catch {
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  return false;
}

async function warm() {
  if (!(await up())) return;
  const started = Date.now();
  const extra = [];
  try {
    const board = await (await fetch(`${base}/api/boards?key=in:all&limit=1`)).json();
    const slug = board?.rows?.[0]?.slug;
    if (slug) extra.push(`/p/${slug}`, `/badge/${slug}.svg`, `/dashboard/${slug}`);
  } catch {
    // no demo data yet — fine
  }
  let ok = 0;
  for (const path of [...PAGES, ...extra, "/dashboard", "/admin"]) {
    try {
      await fetch(base + path, { redirect: "manual", signal: AbortSignal.timeout(90_000) });
      ok++;
    } catch {
      // a page that fails here will just compile on first visit
    }
  }
  console.log(`\n✔ TopSpot dev: ${ok} pages pre-compiled in ${Math.round((Date.now() - started) / 1000)}s — clicks are fast now. ${base}\n`);
}

void warm();
