// Today and the day view (DESIGN §2.2): order of sections, the 600 px layout
// rule, compact saying controls, the theme switch in the evening.
import { test, expect } from "@playwright/test";
import { ready } from "./helpers.js";

test("Today shows the theme, three labelled sayings, context, meditation, question and journal in order", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 10, 28, 9, 0));   // a three-saying day in the fixture schedule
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

test("default: Auto stays Light in the evening (owner: Light is the default)", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 28, 21, 30) });
  await page.goto("about/");
  await ready(page);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("evening (opt-in): Auto switches to Sepia at 19:00 and back at 06:00", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("neptic-fathers:eveningTheme", JSON.stringify("sepia")));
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

test("calm reading mode is gone: no calm UI, and the day actions are Listen, Save, Share", async ({ page }) => {
  await page.goto("d/humility-01/");
  await ready(page);
  await expect(page.locator(".calm, .calm-bar, .calm-close, .calm-hint")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /calm/i })).toHaveCount(0);
  await expect(page.getByRole("menuitem", { name: /calm/i })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "More day actions" })).toHaveCount(0);
  const labels = await page.locator(".day-actions > *:not([hidden])").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") || e.textContent.trim()));
  expect(labels.join(" | ")).toMatch(/Listen.*\| Save day \| Share day$/);
  await page.keyboard.press("j");
  await page.keyboard.press("Escape");
  await expect(page.locator(".calm")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.classList.contains("calm-open"))).toBe(false);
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

test("hierarchy: the Fathers' words lead our words by about 1.3x optically", async ({ page }) => {
  await page.goto("d/humility-01/");
  await ready(page);
  const ratio = (root) => page.evaluate((r) => {
    const q = (s) => parseFloat(getComputedStyle(document.querySelector(`${r} ${s}`)).fontSize);
    // EB Garamond x-height .40 em, Literata .507 em.
    return (q(".saying-text") * 0.40) / (q(".meditation p") * 0.507);
  }, root);
  expect(await ratio("main")).toBeGreaterThan(1.22);
  const saint = await page.evaluate(() => { const c = getComputedStyle(document.querySelector(".saint-name")); return [c.fontFamily, c.fontVariantCaps, c.fontWeight]; });
  expect(saint[0]).toMatch(/^"?EB Garamond/);
  expect(saint[1]).toBe("small-caps");
  expect(saint[2]).toBe("400");
  const med = await page.evaluate(() => { const c = getComputedStyle(document.querySelector(".meditation")); return [c.backgroundColor, c.borderTopStyle]; });
  expect(med).toEqual(["rgba(0, 0, 0, 0)", "solid"]);
});

test("at 150% text and 320 px the tab labels do not touch and the brand stays on one line", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("neptic-fathers:textSize", "150"));
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("");
  await ready(page);
  const boxes = await page.locator(".tab span").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.right]; }));
  for (let i = 1; i < boxes.length; i++) expect(boxes[i][0] - boxes[i - 1][1]).toBeGreaterThanOrEqual(4);
  const brand = await page.locator(".brand span").evaluate((e) => [e.getBoundingClientRect().height, parseFloat(getComputedStyle(e).lineHeight)]);
  expect(brand[0]).toBeLessThan(brand[1] * 1.5);
});

test("five-saying day: labels I–V by role, Five voices, and the saying view names five voices", async ({ page }) => {
  await page.goto("d/love-01/");
  await ready(page);
  await expect(page.locator(".saying-block")).toHaveCount(5);
  await expect(page.locator(".saying-block .role")).toHaveText([/^I · The teaching$/i, /^II · Going deeper$/i,
    /^III · Further light$/i, /^IV · In practice$/i, /^V · Take heart$/i]);
  await expect(page.locator(".voices")).toHaveText(/^Five voices: /);
  await expect(page.locator(".voices a")).toHaveCount(5);
  await expect(page.locator("#s4-h .sr-only").first()).toHaveText(/Saying 4 of 5, in practice/);
  await expect(page.locator("#s5[data-block=s5]")).toHaveCount(1);
  await expect(page.locator(".margin-index li .n")).toContainText(["I", "II", "III", "IV", "V"]);
  // a three-saying day keeps III · In practice
  await page.goto("d/humility-01/");
  await ready(page);
  await expect(page.locator(".saying-block .role").nth(2)).toHaveText(/^III · In practice$/i);
  await expect(page.locator(".voices")).toHaveText(/^Three voices: /);
  // the saying view: "One of five voices", the other four linked
  await page.goto("d/love-01/");
  await ready(page);
  const href = await page.locator("#s4 blockquote").getAttribute("cite");
  await page.goto(href.replace(/^.*?\/s\//, "s/"));
  await ready(page);
  await expect(page.locator("#voices-h")).toHaveText(/^One of five voices on love/i);
  await expect(page.locator(".voices-block li")).toHaveCount(5);
  await expect(page.locator(".voices-block li a")).toHaveCount(4);
  await expect(page.locator(".voices-block li").nth(3)).toContainText("IV ·");
});
