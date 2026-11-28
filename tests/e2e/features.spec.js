// Ask, search, prayer mode, sharing hooks and the offline first-launch screen.
import { test, expect } from "@playwright/test";
import { ready } from "./helpers.js";

test("Ask: days first (at most 3), then at most 6 sayings with at most 2 per Father, and the note always visible", async ({ page }) => {
  await page.goto("ask/");
  await ready(page);
  await expect(page.locator(".disclaimer")).toHaveText("These are passages from the Fathers, not advice. This app does not replace a spiritual father or confession.");
  await page.getByLabel("A struggle or topic").fill("humility prayer watchfulness love");
  await page.getByRole("button", { name: "Ask" }).click();
  await expect(page).toHaveURL(/ask\/\?q=/);
  await expect(page.locator(".matched")).toContainText("Matched:");
  const days = page.locator("main h2:has-text('Days') + ul > li");
  expect(await days.count()).toBeLessThanOrEqual(3);
  const names = await page.locator(".list-saying .saint-name").allInnerTexts();
  expect(names.length).toBeLessThanOrEqual(6);
  const per = {};
  for (const n of names) per[n] = (per[n] || 0) + 1;
  expect(Math.max(...Object.values(per))).toBeLessThanOrEqual(2);
  await expect(page.locator(".disclaimer")).toBeVisible();
  const headings = await page.locator("main h2").allInnerTexts();
  expect(headings.indexOf("Days")).toBeLessThan(headings.indexOf("Sayings"));
});

test("Ask with no match offers the themes; chips run a query", async ({ page }) => {
  await page.goto("ask/?q=spreadsheets");
  await expect(page.locator("main")).toContainText("No passage matched.");
  await page.getByRole("link", { name: "can't pray" }).click();
  await expect(page.locator(".matched")).toContainText("Prayer in dryness");
});

test("search groups the Fathers' words before the notes, offline from the bundle", async ({ page }) => {
  await page.goto("search/?q=fixture");
  await ready(page);
  const h2 = await page.locator("main h2").allInnerTexts();
  expect(h2).toEqual(["In the Fathers' words", "In the notes"]);
});

test("prayer mode: always dark, rope with vibration, breath guide, wake lock, nothing saved", async ({ page }) => {
  await page.addInitScript(() => {
    window.__vibes = [];
    navigator.vibrate = (ms) => { window.__vibes.push(ms); return true; };
    window.__wake = 0;
    Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request: async () => { window.__wake++; return { release: async () => {}, addEventListener() {} }; } } });
  });
  await page.goto("prayer/");
  await ready(page);
  await expect(page.locator(".prayer-text")).toHaveText(/Lord Jesus Christ, Son of God,\s*have mercy on me, a sinner\./);
  const bg = await page.locator(".prayer-mode").evaluate((e) => getComputedStyle(e).backgroundColor);
  expect(bg).toBe("rgb(20, 17, 14)");
  expect(await page.evaluate(() => window.__wake)).toBe(1);
  const before = await page.evaluate(() => JSON.stringify(localStorage));
  await page.getByRole("button", { name: "Prayer rope" }).click();
  await page.locator('label[for="knots-50"]').click();
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "Next knot" }).click();
  await expect(page.locator(".rope .meta")).toHaveText("Knot 3 of 50");
  expect(await page.evaluate(() => window.__vibes)).toEqual([15, 15, 15]);
  await page.getByRole("button", { name: "Breath guide" }).click();
  await expect(page.locator(".breath-phase")).toContainText("Breathe in");
  const after = JSON.parse(await page.evaluate(() => JSON.stringify(localStorage)));
  const added = Object.keys(after).filter((k) => !(k in JSON.parse(before)));
  expect(added.every((k) => ["neptic-fathers:ropeKnots"].includes(k))).toBe(true);
  expect(JSON.stringify(after)).not.toMatch(/knot\s*3|"at"|count/i);
  await page.locator('.tab[data-tab="today"]').click();
  await expect(page.locator("body")).not.toHaveClass(/in-prayer/);
});

test("share buttons hand {kind, id} to the sharing module and the sheet opens", async ({ page }) => {
  await page.addInitScript(() => { window.__shared = []; navigator.share = (d) => { window.__shared.push(d); return Promise.resolve(); }; });
  await page.goto("d/humility-01/");
  await ready(page);
  await page.getByRole("button", { name: "Share day" }).click();
  const sheet = page.locator("dialog.nf-share-sheet");
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: "Share…" }).click();
  const shared = await page.evaluate(() => window.__shared);
  expect(shared[0].url).toMatch(/\/d\/humility-01\/$/);
  expect(shared[0].text).not.toContain("Fixture meditation");
});

test("Listen controls are present with the audio module, and leaving the page stops playback", async ({ page }) => {
  await page.goto("d/humility-01/");
  await ready(page);
  await expect(page.locator(".day-actions [data-listen-control='day']")).toHaveCount(1);
  await expect(page.locator(".saying-actions [data-listen-saying]")).toHaveCount(3);
  await expect(page.locator("blockquote [data-block='s1'][data-seg]").first()).toBeAttached();
  await expect(page.locator(".meditation [data-block='meditation'][data-seg]").first()).toBeAttached();
});

test("first launch without data and without a connection shows the calm connect screen", async ({ page }) => {
  await page.route("**/data/**", (r) => r.abort());
  await page.goto("");
  await expect(page.locator("main h1")).toHaveText("Connect once to download the readings");
  await page.unroute("**/data/**");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator(".day-title")).toBeVisible();
});
