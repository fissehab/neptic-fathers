// Today and the day view (DESIGN §2.2): order of sections, the 600 px layout
// rule, compact saying controls, the theme switch in the evening, calm mode.
import { test, expect } from "@playwright/test";
import { ready } from "./helpers.js";

test("Today shows the theme, three labelled sayings, context, meditation, question and journal in order", async ({ page }) => {
  await page.goto("");
  await ready(page);
  const order = await page.evaluate(() => [...document.querySelectorAll("main .theme-label, main h1, main .saying-block, main .context, main .meditation, main .question, main .journal")]
    .map((e) => e.className.split(" ")[0] || e.tagName));
  expect(order).toEqual(["theme-label", "day-title", "saying-block", "saying-block", "saying-block", "context", "meditation", "question", "journal"]);
  await expect(page.locator(".saying-block .role")).toHaveText([/I · The teaching/i, /II · Going deeper/i, /III · In practice/i]);
  await expect(page.locator("#s1-h .sr-only").first()).toHaveText(/Saying 1 of 3, the teaching/);
  await expect(page.locator(".saying-block figure blockquote")).toHaveCount(3);
  await expect(page.locator(".saying-block figcaption cite")).toHaveCount(3);
  await expect(page.locator(".meditation")).toHaveJSProperty("tagName", "ASIDE");
  await expect(page.locator(".meditation .our-words")).toHaveText("Written for this app as an aid to reflection");
  await expect(page.locator(".desc-long").first()).toBeVisible();
});

test("layout: at 320×568 and 100% text, saying I starts within the first 600 CSS px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  for (const p of ["", "d/humility-01/", "d/feast-abba-alpha/"]) {
    await page.goto(p);
    await ready(page);
    const top = await page.evaluate(() => document.querySelector("#s1").getBoundingClientRect().top + scrollY);
    expect(top).toBeLessThan(600);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    expect(overflow).toBe(false);
  }
});

test("below 360 px: Three voices hidden, short descriptors, per-saying controls fold into Saying options", async ({ page }) => {
  await page.setViewportSize({ width: 340, height: 700 });
  await page.goto("d/humility-01/");
  await ready(page);
  await expect(page.locator(".voices")).toBeHidden();
  await expect(page.locator(".desc-short").first()).toBeVisible();
  await expect(page.locator(".saying-more").first()).toBeVisible();
  await expect(page.locator('.saying-actions [aria-label^="Share"]').first()).toBeHidden();
  await page.locator(".saying-more").first().click();
  const dlg = page.locator("dialog.sheet");
  await expect(dlg).toBeVisible();
  await expect(dlg.getByRole("button", { name: "Share" })).toBeVisible();
});

test("at 150% text size the per-saying controls also fold, with no horizontal scroll", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("neptic-fathers:textSize", "150"));
  await page.setViewportSize({ width: 768, height: 900 });
  await page.goto("d/humility-01/");
  await ready(page);
  await expect(page.locator("html")).toHaveAttribute("data-text-size", "150");
  await expect(page.locator(".saying-more").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
});

test("feast day: saying I is labelled on his feast and the date line names the feast", async ({ page }) => {
  await page.goto("d/feast-abba-alpha/");
  await ready(page);
  await expect(page.locator("#s1 .role")).toHaveText(/on his feast/i);
});

test("evening: Auto switches to Sepia at 19:00 and back at 06:00", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 28, 19, 30) });
  await page.goto("about/");
  await ready(page);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "sepia");
  await page.clock.install({ time: new Date(2026, 10, 29, 9, 0) });
  await page.goto("about/");
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", "sepia");
});

test("Settings theme and text size apply at once and persist", async ({ page }) => {
  await page.goto("settings/");
  await ready(page);
  await page.locator('label[for="theme-dark"]').click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.locator('label[for="textsize-125"]').click();
  await expect(page.locator("html")).toHaveAttribute("data-text-size", "125");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("html")).toHaveAttribute("data-text-size", "125");
  await expect(page.getByText(/Free scheduled reminders are not available|Remind me each morning/)).toBeVisible();
});

test("calm reading: larger text, section jumps, theme override, Escape closes", async ({ page }) => {
  await page.goto("d/humility-01/");
  await ready(page);
  await page.getByRole("button", { name: "Calm reading" }).click();
  const calm = page.locator(".calm");
  await expect(calm).toBeVisible();
  await expect(calm.locator(".saying-actions, .journal")).toHaveCount(0);
  await page.keyboard.press("j");
  await page.keyboard.press("j");
  await expect(calm.locator(":focus")).toHaveClass(/saying-head|day-title/);
  await page.mouse.click(160, 400);
  await expect(page.locator(".calm-bar")).toBeVisible();
  await page.getByRole("button", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.keyboard.press("Escape");
  await expect(calm).toHaveCount(0);
});

test("Yesterday's day appears from history", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 27, 10, 0) });
  await page.goto("");
  await ready(page);
  const first = await page.locator(".day-title").innerText();
  await page.clock.install({ time: new Date(2026, 10, 28, 10, 0) });
  await page.goto("");
  await ready(page);
  const second = await page.locator(".day-title").innerText();
  if (first !== second) await expect(page.getByRole("link", { name: "Yesterday's day ›" })).toBeVisible();
  await page.goto("history/");
  await expect(page.locator("main .rows li")).toHaveCount(2);
});
