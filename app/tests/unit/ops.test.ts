import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDb, type DbHandle } from "@/db/client";
import { runMigrations } from "@/db/migrate";
import { alertAdmins, alertEmail, errorSignature, MAX_ALERTS_PER_HOUR, newThrottle, SAME_ERROR_WINDOW_MS, shouldSend, type AlertConfig } from "@/server/ops/alert";
import { checkHealth, EXPECTED_MIGRATIONS } from "@/server/ops/health";
import { directDatabaseUrl } from "../../scripts/vercel-build.mjs";

const config: AlertConfig = {
  production: true,
  resendApiKey: "re_test",
  from: "TopSpot <alerts@example.com>",
  adminEmails: "a@example.com, b@example.com",
  appUrl: "https://topspot.example",
};
const fakeTransport = () => {
  const sent: { to: string; subject: string; text: string; html: string }[] = [];
  return { sent, transport: { name: "resend" as const, send: vi.fn(async (m: { to: string; subject: string; text: string; html: string }) => (sent.push(m), { id: "x" })) } };
};
const quiet = () => vi.spyOn(console, "error").mockImplementation(() => {});

describe("error alerts", () => {
  it("emails every admin once, then stays quiet for the same error", async () => {
    quiet();
    const { sent, transport } = fakeTransport();
    const throttle = newThrottle();
    const err = new Error("db timeout after 5000ms");
    const r1 = await alertAdmins("Server error", err, { path: "/in" }, { config, transport, throttle, now: 0 });
    expect(r1.sent).toBe(2);
    expect(sent.map((m) => m.to)).toEqual(["a@example.com", "b@example.com"]);
    expect(sent[0]!.subject).toContain("Server error");
    expect(sent[0]!.text).toContain("path: /in");
    // same error (numbers differ) within 15 minutes → suppressed
    const r2 = await alertAdmins("Server error", new Error("db timeout after 7000ms"), {}, { config, transport, throttle, now: 60_000 });
    expect(r2.sent).toBe(0);
    // after the window → sent again
    const r3 = await alertAdmins("Server error", err, {}, { config, transport, throttle, now: SAME_ERROR_WINDOW_MS + 1 });
    expect(r3.sent).toBe(2);
  });

  it("only logs outside production, without a Resend key or without admins", async () => {
    quiet();
    const { transport } = fakeTransport();
    for (const c of [{ ...config, production: false }, { ...config, resendApiKey: undefined }, { ...config, adminEmails: "" }]) {
      expect((await alertAdmins("x", new Error("boom"), {}, { config: c, transport, throttle: newThrottle() })).sent).toBe(0);
    }
    expect(transport.send).not.toHaveBeenCalled();
  });

  it("never throws, even when sending fails", async () => {
    quiet();
    const transport = { name: "resend" as const, send: vi.fn(async () => { throw new Error("resend 500"); }) };
    await expect(alertAdmins("x", new Error("boom"), {}, { config, transport, throttle: newThrottle() })).resolves.toEqual({ sent: 0 });
  });

  it("caps alerts per hour", () => {
    const t = newThrottle();
    let sent = 0;
    for (let i = 0; i < 30; i++) if (shouldSend(t, `kind|different error ${String.fromCharCode(97 + i)}`, i * 1000)) sent++;
    expect(sent).toBe(MAX_ALERTS_PER_HOUR);
    expect(shouldSend(t, "kind|fresh", 60 * 60 * 1000 + 30_000)).toBe(true);
  });

  it("groups errors that differ only in numbers or ids", () => {
    expect(errorSignature("k", new Error("listing 123 failed"))).toBe(errorSignature("k", new Error("listing 98765 failed")));
    expect(errorSignature("k", new Error("a"))).not.toBe(errorSignature("other", new Error("a")));
  });

  it("escapes HTML in the email", () => {
    const { html } = alertEmail("k", new Error("<script>x</script>"), { path: "/<b>" }, "https://topspot.example");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });
});

describe("health check", () => {
  let h: DbHandle;
  beforeAll(() => {
    h = createDb("pglite:memory");
  });
  afterAll(() => h.close());

  it("reports behind before migrations, ok after", async () => {
    expect(await checkHealth(h.db)).toEqual({ ok: false, database: "up", migrations: { applied: 0, expected: EXPECTED_MIGRATIONS } });
    await runMigrations(h);
    expect(await checkHealth(h.db)).toEqual({ ok: true, database: "up", migrations: { applied: EXPECTED_MIGRATIONS, expected: EXPECTED_MIGRATIONS } });
    expect(EXPECTED_MIGRATIONS).toBeGreaterThanOrEqual(7);
  });

  it("reports the database down when a query fails", async () => {
    const broken = { execute: async () => { throw new Error("connection refused"); } } as unknown as DbHandle["db"];
    expect(await checkHealth(broken)).toMatchObject({ ok: false, database: "down" });
  });
});

describe("deploy: direct database URL for migrations", () => {
  it("drops -pooler from a Neon host and keeps everything else", () => {
    const url = directDatabaseUrl({ DATABASE_URL: "postgresql://u:p@ep-cool-name-123-pooler.c-2.ap-southeast-1.aws.neon.tech/db?sslmode=require" });
    expect(url).toBe("postgresql://u:p@ep-cool-name-123.c-2.ap-southeast-1.aws.neon.tech/db?sslmode=require");
  });
  it("prefers DATABASE_URL_UNPOOLED and leaves non-Neon URLs alone", () => {
    expect(directDatabaseUrl({ DATABASE_URL: "postgres://x-pooler.a/b", DATABASE_URL_UNPOOLED: "postgres://direct/b" })).toBe("postgres://direct/b");
    expect(directDatabaseUrl({ DATABASE_URL: "postgres://u:p@localhost:5432/db" })).toBe("postgres://u:p@localhost:5432/db");
  });
});
