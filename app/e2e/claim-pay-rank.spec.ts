import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

/**
 * The money path, clicked through like a customer (CLAUDE.md: claim → pay → rank → alert):
 *  1. Alpha claims a spot on the India board and pays → #1, receipt email
 *  2. Bravo pays to take #1 → Bravo #1, Alpha #2, Alpha gets an outbid email
 *  3. Charlie's payment fails → nothing charged, not on the board
 * Runs against a fresh database with the payment simulator (scripts/e2e.mjs).
 */
test.describe.configure({ mode: "serial" });

const run = Date.now().toString(36).slice(-5);
const ALPHA = `@alpha_${run}`;
const BRAVO = `@bravo_${run}`;
const CHARLIE = `@charlie_${run}`;
const handleText = (h: string) => new RegExp(h.slice(1), "i");

async function startClaim(page: Page, handle: string, email: string, opts: { takeFirst?: boolean } = {}) {
  await page.goto("/in");
  await page.getByLabel("Your website, app link or @handle").fill(handle);
  await page.getByLabel("Category").selectOption({ index: 1 });
  if (opts.takeFirst) await page.getByRole("button", { name: /Take #1 ·/ }).click();
  const claim = page.getByRole("button", { name: /^Claim rank/ });
  await expect(claim).toBeEnabled();
  await claim.click();
  await page.getByLabel("Email for receipt and outbid alerts").fill(email);
  await page.locator('input[name="termsAccepted"]').check();
  await page.getByRole("button", { name: /^Pay / }).click();
  await page.waitForURL(/\/dev\/checkout\?pid=/);
}

async function boardTitles(request: APIRequestContext): Promise<string[]> {
  const res = await request.get("/api/boards?key=in:all");
  expect(res.ok()).toBeTruthy();
  const board = (await res.json()) as { rows: { rank: number; title: string }[] };
  return board.rows.sort((a, b) => a.rank - b.rank).map((r) => r.title);
}

async function expectMail(page: Page, line: RegExp) {
  await expect(async () => {
    await page.goto("/dev/mail");
    await expect(page.getByText(line).first()).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
}

test("a new listing pays and takes #1, with a receipt", async ({ page, request }) => {
  await startClaim(page, ALPHA, "alpha@e2e.test");
  await page.getByRole("button", { name: /simulate success/ }).click();

  await page.waitForURL(/\/success/);
  await expect(page.getByText("Payment confirmed")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(handleText(ALPHA)).first()).toBeVisible();
  await expect(page.getByText("#1", { exact: true }).first()).toBeVisible();

  expect((await boardTitles(request))[0]).toMatch(handleText(ALPHA));
  await expectMail(page, /receipt · alpha@e2e\.test/);
});

test("a rival pays to take #1; the old #1 drops and gets an outbid alert", async ({ page, request }) => {
  await startClaim(page, BRAVO, "bravo@e2e.test", { takeFirst: true });
  await page.getByRole("button", { name: /simulate success/ }).click();

  await page.waitForURL(/\/success/);
  await expect(page.getByText("Payment confirmed")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("#1", { exact: true }).first()).toBeVisible();

  const titles = await boardTitles(request);
  expect(titles[0]).toMatch(handleText(BRAVO));
  expect(titles[1]).toMatch(handleText(ALPHA));

  // The public board shows the new order too
  await page.goto("/in");
  await expect(page.getByText(handleText(BRAVO)).first()).toBeVisible();

  await expectMail(page, /outbid · alpha@e2e\.test/);
  await expectMail(page, /receipt · bravo@e2e\.test/);
});

test("a failed payment charges nothing and never reaches the board", async ({ page, request }) => {
  await startClaim(page, CHARLIE, "charlie@e2e.test");
  await page.getByRole("button", { name: /Simulate failed payment/ }).click();

  await expect(page.getByText("Payment didn't go through")).toBeVisible({ timeout: 30_000 });
  expect((await boardTitles(request)).some((t) => handleText(CHARLIE).test(t))).toBe(false);
});
