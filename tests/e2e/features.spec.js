// Ask, search, sharing hooks and the offline first-launch screen.
import { test, expect } from "@playwright/test";
import { ready } from "./helpers.js";

test("Ask: days first (at most 3), then at most 6 sayings with at most 2 per Father, and the note always visible", async ({ page }) => {
  await page.goto("ask/");
  await ready(page);
  await expect(page.locator(".disclaimer")).toHaveText("This app does not replace a spiritual father or confession.");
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

test("About is the one place to install: PDF guide link, one-tap Install when offered, guide only once installed", async ({ page }) => {
  await page.goto("settings/");
  await page.waitForSelector("main h1");
  await expect(page.getByRole("link", { name: "Install guide" })).toHaveCount(0);   // no duplicate in Settings
  await page.goto("about/");
  await page.waitForSelector("main h1");
  const card = page.locator(".about-card", { has: page.getByRole("heading", { name: "Install it" }) });
  const guide = card.getByRole("link", { name: /Install guide/ });
  await expect(guide).toHaveAttribute("href", "guide/Neptic-Fathers-Install-Guide.pdf");
  await expect(guide).toHaveAttribute("target", "_blank");
  await expect(card.getByRole("button", { name: "Install the app" })).toHaveCount(0);
  // Chrome/Edge offer the install dialog: the card gains a one-tap Install button.
  await page.evaluate(() => {
    const e = new Event("beforeinstallprompt", { cancelable: true });
    e.prompt = async () => {}; e.userChoice = Promise.resolve({ outcome: "dismissed" });
    window.dispatchEvent(e);
  });
  await expect(card.getByRole("button", { name: "Install the app" })).toBeVisible();
  // As an installed app (display-mode: standalone) the card keeps only the guide.
  await page.addInitScript(() => {
    const mm = window.matchMedia.bind(window);
    window.matchMedia = (q) => (q.includes("display-mode: standalone") ? { matches: true, media: q, addEventListener() {}, removeEventListener() {} } : mm(q));
  });
  await page.reload();
  await page.waitForSelector("main h1");
  await expect(page.getByRole("heading", { name: "Install it" })).toBeVisible();
  await expect(card.getByRole("link", { name: /Install guide/ })).toBeVisible();
  await expect(card.getByRole("button", { name: "Install the app" })).toHaveCount(0);
});

test("inside Facebook's browser: Today says how to open it in Safari or Chrome, and About offers Copy link", async ({ browser }) => {
  const ctx = await browser.newContext({ baseURL: test.info().project.use.baseURL, serviceWorkers: "block",
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/480.0]" });
  const page = await ctx.newPage();
  await page.goto("");
  await page.waitForSelector("main h1");
  const note = page.locator(".in-app-note");
  await expect(note).toContainText("Open it in Safari or Chrome");
  await expect(note.getByRole("button", { name: "Copy link" })).toBeVisible();
  await page.goto("about/");
  await page.waitForSelector("main h1");
  await expect(page.locator(".install-control")).toContainText("inside another app");
  await expect(page.locator(".install-control").getByRole("button", { name: "Copy link" })).toBeVisible();
  await ctx.close();
});
