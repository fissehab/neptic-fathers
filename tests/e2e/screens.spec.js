// Every route kind renders, Back reaches Today, /today/ is never the
// canonical URL, the 404 shell, and axe-core on every screen.
import { test, expect } from "@playwright/test";
import { watchErrors, ready, axe, axeSource } from "./helpers.js";

const ROUTES = [
  ["", "Keeping Watch|Not Judging|Seeing|When the Mind|Attention|Calling|Praying|Prayer of|Tears|Beginning|Blessing|The Way"],
  ["today/", null], ["d/humility-01/", "Not Judging Your Brother"], ["s/fixture-abba-001/", "Abba Alpha"],
  ["explore/", "Explore"], ["explore/?by=saints", "Explore"], ["explore/?by=works", "Explore"], ["explore/?by=scripture", "Explore"],
  ["theme/humility/", "Humility"], ["saint/gamma-elder/", "St Gamma the Elder"], ["work/fixture-arena/", "The Fixture Arena"],
  ["scripture/psalms/", "Psalms"], ["paths/", "Reading paths"], ["path/seven-days-humility/", "Seven Days on Humility"],
  ["lives/", "Lives of the Fathers"], ["glossary/", "Glossary"], ["search/?q=fixture", "Search"], ["ask/?q=anger", "Ask the Fathers"],
  ["notebook/", "Notebook"], ["favorites/", "Favorites"], ["journal/", "Journal"],
  ["history/", "History"], ["settings/", "Settings"], ["about/", "About"], ["credits/", "Credits"], ["no-such-page/", "This page isn't here"],
];

for (const [path, heading] of ROUTES) {
  test(`renders /${path}`, async ({ page }) => {
    const errors = watchErrors(page);
    if (path === "") await page.clock.setFixedTime(new Date(2026, 10, 28, 9, 0));   // Today: pinned to a date the heading list covers
    await page.goto(path);
    await ready(page);
    if (heading) await expect(page.locator("main h1").first()).toHaveText(new RegExp(heading));
    expect(errors).toEqual([]);
  });
}

test("/today/ resolves to a day whose canonical is /d/<id>/ and carries noindex", async ({ page }) => {
  await page.goto("today/");
  await ready(page);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/neptic-fathers\/d\/[a-z0-9-]+\/$/);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");
});

test("Back from a deep link reaches Today", async ({ page }) => {
  await page.goto("s/fixture-gamma-002/");
  await ready(page);
  await page.goBack();
  await expect(page).toHaveURL(/\/neptic-fathers\/$/);
  await expect(page.locator(".day-title")).toBeVisible();
});

test("in-app navigation uses real URLs and the tab state follows", async ({ page }) => {
  await page.goto("");
  await ready(page);
  await page.locator('.tab[data-tab="explore"]').click();
  await expect(page).toHaveURL(/\/explore\/$/);
  await expect(page.locator('.tab[data-tab="explore"]')).toHaveAttribute("aria-current", "page");
  await page.getByRole("link", { name: "Humility", exact: true }).first().click();
  await expect(page).toHaveURL(/\/theme\/humility\/$/);
  await page.getByRole("link", { name: "Back" }).click();
  await expect(page).toHaveURL(/\/explore\/$/);
});

test("five tabs in the bar and the rail: Today, Explore, Ask, Notebook, About", async ({ page }) => {
  for (const width of [390, 800, 1200]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("");
    await ready(page);
    await expect(page.locator(".tabs .tab")).toHaveText(["Today", "Explore", "Ask", "Notebook", "About"]);
    await expect(page.locator('.tab[data-tab="today"]')).toHaveAttribute("aria-current", "page");
    await expect(page.locator('.tab[aria-current="page"]')).toHaveCount(1);
  }
  await page.locator('.tab[data-tab="about"]').click();
  await expect(page).toHaveURL(/\/about\/$/);
  await expect(page.locator("main h1")).toHaveText("About");
  await expect(page.locator('.tab[data-tab="about"]')).toHaveAttribute("aria-current", "page");
});

test("the removed /prayer/ URL falls back to the 404 page", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("prayer/");
  await ready(page);
  await expect(page.locator("main h1")).toHaveText("This page isn't here");
  await expect(page.locator('.tab[aria-current="page"]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("withdrawn and unknown IDs never show content", async ({ page }) => {
  await page.goto("d/humility-99/");
  await expect(page.locator("main h1")).toHaveText("This page isn't here");
});

test("no streaks, points, badges or 'missed' messages anywhere", async ({ page }) => {
  for (const p of ["", "notebook/", "history/", "journal/", "settings/"]) {
    await page.goto(p);
    await ready(page);
    const text = (await page.locator("main").innerText()).toLowerCase();
    expect(text).not.toMatch(/streak|badge|points|you missed|in a row/);
  }
});

const AXE_SCREENS = ["", "d/humility-01/", "s/fixture-abba-001/", "explore/", "theme/humility/", "saint/abba-alpha/", "work/fixture-arena/",
  "scripture/psalms/", "paths/", "path/seven-days-humility/", "lives/", "glossary/", "search/?q=fixture", "ask/?q=anger",
  "notebook/", "journal/", "history/", "settings/", "about/", "credits/", "no-such-page/"];

for (const theme of ["light", "sepia", "dark"]) {
  test(`axe-core: no WCAG 2.2 AA violations (${theme})`, async ({ page }) => {
    test.skip(!axeSource(), "axe-core is not installed");
    await page.addInitScript((t) => localStorage.setItem("neptic-fathers:theme", JSON.stringify(t)), theme);
    const found = [];
    for (const p of AXE_SCREENS) {
      await page.goto(p);
      await ready(page);
      await page.waitForTimeout(150);
      const v = await axe(page);
      if (v && v.length) found.push({ page: p, v });
    }
    expect(found).toEqual([]);
  });
}

test("the Install guide button opens the PDF guide in a new tab, not the app's 404", async ({ page }) => {
  await page.goto("about/");
  await ready(page);
  const link = page.locator('main a.btn[href="guide/Neptic-Fathers-Install-Guide.pdf"]').first();
  await expect(link).toHaveAttribute("target", "_blank");
  const res = await page.request.get("guide/Neptic-Fathers-Install-Guide.pdf");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("pdf");
});
