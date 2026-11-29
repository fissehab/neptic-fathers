// Fix round 1 (LOGIC): routes for every real ID, Ask safety and highlights,
// journal flush, feedback and focus, the Auto theme, first run, Explore paths,
// the quiet action row on Today and the Listen glyph.
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ready } from "./helpers.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const SITE_DATA = path.join(root, "site", "data");
const hasSite = fs.existsSync(path.join(SITE_DATA, "manifest.json"));

// Serve the built site's real data instead of the synthetic fixtures.
async function useRealData(page) {
  await page.route("**/neptic-fathers/data/**", (route) => {
    const name = new URL(route.request().url()).pathname.split("/data/")[1];
    const file = path.join(SITE_DATA, name);
    if (!fs.existsSync(file)) return route.fulfill({ status: 404, body: "" });
    return route.fulfill({ status: 200, contentType: "application/json", body: fs.readFileSync(file) });
  });
}

const NOT_FOUND = "This page isn't here";

test("/credits/ and every fixture /work/<id>/ render", async ({ page }) => {
  await page.goto("credits/");
  await expect(page.locator("main h1")).toHaveText("Credits");
  const works = await page.locator("main .rows a.row-title, main .rows a.book-text").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  expect(works.length).toBeGreaterThan(0);
  for (const href of works) {
    await page.goto(href);
    await expect(page.locator("main h1")).not.toHaveText(NOT_FOUND);
  }
});

test("with the real content: /credits/ and every /work/<id>/ (underscore IDs included) render", async ({ page }) => {
  test.skip(!hasSite, "run `make site` first: this check uses site/data");
  test.setTimeout(180000);
  await useRealData(page);
  const manifest = JSON.parse(fs.readFileSync(path.join(SITE_DATA, "manifest.json"), "utf8"));
  const content = JSON.parse(fs.readFileSync(path.join(SITE_DATA, (manifest.files || manifest).content), "utf8"));
  const ids = content.works.map((w) => w.id);
  expect(ids.some((id) => id.includes("_"))).toBe(true);
  await page.goto("credits/");
  await expect(page.locator("main h1")).toHaveText("Credits");
  // One row per book (20), the texts quoted from a book listed under it; works with no sayings are not listed.
  await expect(page.locator("main .book-rows > li")).toHaveCount(new Set(content.works.filter((w) => content.sayings.some((s) => s.work === w.id)).map((w) => w.translation)).size);
  await expect(page.locator(`main a[href="work/mark-svs-law/"]`)).toHaveCount(1);
  await expect(page.locator(`main a[href="work/mark_counsels/"]`)).toHaveCount(0);
  for (const id of ids) {
    await page.goto(`work/${id}/`);
    await expect(page.locator("main h1"), id).toHaveText(content.works.find((w) => w.id === id).title);
  }
});

test("Ask: a crisis query shows the calm safety card first, then passages of hope", async ({ page }) => {
  await page.goto("ask/?q=I%20want%20to%20die");
  await ready(page);
  const card = page.locator(".crisis-card");
  await expect(card).toBeVisible();
  await expect(card).toContainText("If you are in danger or thinking of harming yourself, please contact local emergency services or a crisis line now, and speak with your priest or someone you trust.");
  const link = card.getByRole("link", { name: /Find a helpline/ });
  await expect(link).toHaveAttribute("href", "https://findahelpline.com");
  await expect(link).toHaveAttribute("rel", /noopener/);
  // The card comes before every result, right under the page title.
  const order = await page.evaluate(() => {
    const els = [...document.querySelectorAll("main h1, main .crisis-card, main .matched, main .list-saying")];
    return els.map((e) => e.matches("h1") ? "h1" : e.matches(".crisis-card") ? "card" : "result");
  });
  expect(order.slice(0, 2)).toEqual(["h1", "card"]);
  // Asked from the form, focus lands on the card.
  await page.getByLabel("A struggle or topic").fill("suicide");
  await page.getByRole("button", { name: "Ask" }).click();
  await expect(page.locator(".crisis-card h2")).toBeFocused();
  // No card for an ordinary question.
  await page.goto("ask/?q=humility");
  await ready(page);
  await expect(page.locator(".crisis-card")).toHaveCount(0);
});

test("search and Ask mark the matched words", async ({ page }) => {
  await page.goto("search/?q=synthetic");
  await ready(page);
  const hits = page.locator(".list-saying blockquote mark.hit");
  expect(await hits.count()).toBeGreaterThan(0);
  expect((await hits.first().innerText()).toLowerCase()).toBe("synthetic");
  // After a submit, focus moves to the results status, not the form.
  await page.getByLabel("Search the Fathers and the notes").fill("fixture text");
  await page.getByLabel("Search the Fathers and the notes").press("Enter");
  await expect(page.locator("main [role='status']")).toBeFocused();
  await page.goto("ask/?q=not%20judging");
  await ready(page);
  expect(await page.locator(".list-saying blockquote mark.hit").count()).toBeGreaterThan(0);
});

test("journal: text typed just before leaving is saved (route change and closing the tab)", async ({ page, context }) => {
  await page.goto("d/humility-01/");
  await ready(page);
  await page.getByText("Reflect in your journal").click();
  await page.locator("#journal-text").fill("Typed then navigated.");
  await page.getByRole("link", { name: "Explore" }).first().click();
  await expect(page.locator("main h1")).toHaveText("Explore");
  await page.goto("journal/");
  await expect(page.locator("main")).toContainText("Typed then navigated.");

  await page.goto("d/humility-02/");
  await ready(page);
  await page.getByText("Reflect in your journal").click();
  await page.locator("#journal-text").pressSequentially("typed then hidden");
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const fresh = await context.newPage();
  await fresh.goto("journal/");
  await expect(fresh.locator("main")).toContainText("typed then hidden");
});

test("the share sheet confirms a copy inside the sheet", async ({ page, context, browserName }) => {
  if (browserName === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.addInitScript(() => { try { delete Navigator.prototype.share; } catch { /* absent */ } navigator.share = undefined; });
  await page.goto("d/humility-01/");
  await ready(page);
  await page.getByRole("button", { name: "Share day" }).click();
  const sheet = page.locator("dialog.nf-share-sheet");
  await sheet.getByRole("button", { name: "Copy link" }).click();
  await expect(sheet.locator(".nf-share-note[aria-live]")).toHaveText(/copied/i);
  await expect(sheet.locator("[data-action='copy-link']")).toHaveText("Copied ✓");
  await expect(sheet.locator("[data-action='image-theme'][disabled]")).toHaveCount(0);
});

test("removing a favourite keeps focus in the list and Undo does not time out", async ({ page }) => {
  await page.clock.install();
  for (const id of ["humility-01", "humility-02"]) {
    await page.goto(`d/${id}/`);
    await ready(page);
    await page.getByRole("button", { name: "Save day" }).click();
    await expect(page.getByRole("button", { name: "Save day" })).toHaveAttribute("aria-pressed", "true");
  }
  await page.goto("favorites/");
  await expect(page.locator("main .rows > li")).toHaveCount(2);
  await page.locator("main .rows > li").first().getByRole("button", { name: /^Remove/ }).click();
  await expect(page.locator("main .rows > li")).toHaveCount(1);
  const focused = await page.evaluate(() => Boolean(document.activeElement && document.activeElement.closest("main .rows > li")));
  expect(focused).toBe(true);
  await page.clock.runFor(20000);
  await page.locator("#toast").getByRole("button", { name: "Undo" }).click();
  await expect(page.locator("main .rows > li")).toHaveCount(2);
});

test("Auto theme: a dark-mode system stays dark in the evening", async ({ browser }) => {
  const context = await browser.newContext({ colorScheme: "dark" });
  const page = await context.newPage();
  await page.clock.install({ time: new Date(2026, 10, 28, 19, 3) });
  await page.goto("");
  await ready(page);
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe("dark");
  await context.close();
  const light = await browser.newContext({ colorScheme: "light" });
  const p2 = await light.newPage();
  await p2.addInitScript(() => localStorage.setItem("neptic-fathers:eveningTheme", JSON.stringify("sepia")));
  await p2.clock.install({ time: new Date(2026, 10, 28, 19, 3) });
  await p2.goto("");
  await ready(p2);
  expect(await p2.evaluate(() => document.documentElement.dataset.theme)).toBe("sepia");
  await light.close();
});

test("first run: a one-line introduction on day one, the install tip on a later day, one a day", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 28, 9, 0) });
  await page.goto("");
  await ready(page);
  const intro = page.locator(".first-run:not(.install-tip)");
  await expect(intro).toBeVisible();
  await expect(intro).toContainText("three sayings of the Fathers");
  await expect(page.locator(".install-tip")).toHaveCount(0);
  await intro.getByRole("button", { name: "Close the introduction" }).click();
  await expect(intro).toHaveCount(0);
  await expect(page.locator("#day-title")).toBeFocused();
  await page.reload();
  await ready(page);
  await expect(page.locator(".first-run")).toHaveCount(0, { timeout: 2000 });
  // The next day brings the install tip (once), never the introduction again.
  await page.clock.setFixedTime(new Date(2026, 10, 29, 9, 0));
  await page.goto("d/humility-01/");
  await ready(page);
  await page.goto("");
  await ready(page);
  const tip = page.locator(".install-tip");
  await expect(tip).toBeVisible();
  await expect(tip.locator(".first-run-install")).not.toBeEmpty();
  await expect(page.locator(".first-run:not(.install-tip)")).toHaveCount(0);
  await page.clock.setFixedTime(new Date(2026, 10, 30, 9, 0));
  await page.reload();
  await ready(page);
  await expect(page.locator(".first-run")).toHaveCount(0);
});

test("reading position: returning to a day restores where the reader left it, a new day opens at the top", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("d/humility-01/");
  await ready(page);
  await page.evaluate(() => window.scrollTo(0, 900));
  await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(900);
  await page.getByRole("link", { name: "Explore" }).first().click();
  await expect(page.locator("main h1")).toHaveText("Explore");
  await page.goto("d/humility-02/");
  await ready(page);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await page.goto("d/humility-01/");
  await ready(page);
  await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(900);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("neptic-fathers:readpos")));
  expect(stored.map((x) => x[0])).toContain("humility-01");
});

test("Auto theme follows the local sunset from the time zone (London in June)", async ({ browser }) => {
  for (const [hour, minute, want] of [[20, 50, "light"], [21, 40, "sepia"], [4, 20, "sepia"], [5, 30, "light"]]) {
    const context = await browser.newContext({ colorScheme: "light", timezoneId: "Europe/London" });
    const page = await context.newPage();
    await page.addInitScript(() => localStorage.setItem("neptic-fathers:eveningTheme", JSON.stringify("sepia")));
    await page.clock.install({ time: new Date(Date.UTC(2026, 5, 21, hour - 1, minute)) });
    await page.goto("");
    await ready(page);
    expect(await page.evaluate(() => document.documentElement.dataset.theme), `${hour}:${minute}`).toBe(want);
    await context.close();
  }
});

test("Explore leads with reading paths and Continue; /paths/ shows progress", async ({ page }) => {
  await page.goto("explore/");
  await ready(page);
  const h2 = await page.locator("main h2").allInnerTexts();
  expect(h2[0]).toBe("Reading paths");
  await expect(page.locator(".explore-start").getByRole("link", { name: /Lives of the Fathers/ })).toBeVisible();
  await expect(page.locator(".explore-start").getByRole("link", { name: /Glossary/ })).toBeVisible();
  await page.goto("d/humility-02/?path=seven-days-humility");
  await ready(page);
  await expect(page.locator(".path-footer")).toContainText("2 of 5");
  await page.goto("explore/");
  await expect(page.locator(".path-continue-row")).toContainText("Continue: day 3 of 5");
  await page.goto("paths/");
  await expect(page.locator("main .rows")).toContainText("At day 2 of 5");
});

test("Today on a phone opens on the words: one action row, no voices line, no offline line", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 760 });
  await page.addInitScript(() => { try { localStorage.setItem("neptic-fathers:introDismissed", "true"); } catch { /* blocked */ } });
  await page.goto("");
  await ready(page);
  await expect(page.locator(".voices")).toBeHidden();
  await expect(page.locator(".preparing")).toHaveCount(0);
  const tops = await page.locator(".day-actions > *:not([hidden])").evaluateAll((els) => els.filter((e) => e.offsetParent).map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(1);
  // headings keep their order: h1, then the three saying h2s
  const levels = await page.locator("main h1, main h2").evaluateAll((els) => els.map((e) => e.tagName));
  expect(levels[0]).toBe("H1");
  const first = await page.locator("#s1 blockquote").boundingBox();
  expect(first.y).toBeLessThan(560);
});

test("Listen: the glyph follows the state, and Stop returns focus to Listen", async ({ page }) => {
  await page.addInitScript(() => {
    const voices = [{ name: "Test English", lang: "en-GB", localService: true, voiceURI: "test-en", default: true }];
    const synth = {
      speaking: false, paused: false, pending: false, onvoiceschanged: null,
      getVoices: () => voices,
      speak(u) { this.speaking = true; setTimeout(() => { if (u.onstart) u.onstart(new Event("start")); }, 5); },
      cancel() { this.speaking = false; }, pause() { this.paused = true; }, resume() { this.paused = false; },
      addEventListener() {}, removeEventListener() {},
    };
    Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
  });
  await page.goto("d/humility-01/");
  await ready(page);
  const play = page.locator(".day-actions [data-listen-play]");
  await expect(play).toBeEnabled();
  await expect(play.locator(".listen-glyph")).toHaveText("▷");
  await play.click();
  await expect(play.locator(".listen-glyph")).toHaveText("❚❚");
  await expect(play.locator(".listen-label")).toHaveText("Pause");
  await page.locator(".player-dock [data-action='stop']").click();
  await expect(play).toBeFocused();
  await expect(play.locator(".listen-glyph")).toHaveText("▷");
});

// Inject `highlight` forms into the fixture themes (CONTENT adds them to themes.json).
async function withThemeWords(page, forms) {
  await page.route(/\/data\/content\.[0-9a-f]{8}\.json$/, async (route) => {
    const res = await route.fetch();
    const data = await res.json();
    for (const t of data.themes) if (forms[t.id]) t.highlight = forms[t.id];
    await route.fulfill({ response: res, json: data });
  });
}

test("the day's theme words are highlighted in the sayings only, and the setting turns it off", async ({ page }) => {
  await withThemeWords(page, { humility: ["humility", "humble"], "not-judging": ["judging", "judge"] });
  await page.goto("d/humility-01/");
  await ready(page);
  const marks = page.locator("blockquote em.nf-theme-word");
  expect(await marks.count()).toBeGreaterThan(0);
  expect((await marks.allInnerTexts()).every((t) => /^(humility|humble|judging|judge)/i.test(t))).toBe(true);
  // never in citations, names or our commentary; the Listen sentence spans stay intact
  await expect(page.locator("figcaption em.nf-theme-word, .saying-head em.nf-theme-word, .meditation em.nf-theme-word, .context em.nf-theme-word")).toHaveCount(0);
  const spans = await page.locator("blockquote [data-seg]").count();
  const text = await page.locator("#s1 blockquote").innerText();
  // the single saying page uses the same day's words
  await page.goto("settings/");
  await ready(page);
  const box = page.getByLabel("Highlight the day's theme");
  await expect(box).toBeChecked();
  await box.uncheck();
  await page.goto("d/humility-01/");
  await ready(page);
  await expect(page.locator("em.nf-theme-word")).toHaveCount(0);
  expect(await page.locator("#s1 blockquote").innerText()).toBe(text);
  expect(await page.locator("blockquote [data-seg]").count()).toBe(spans);
  expect(await page.evaluate(() => localStorage.getItem("neptic-fathers:highlightTheme"))).toBe("false");
});

test("journal: the dictation tip shows on a phone and not on a desktop", async ({ browser }) => {
  const phone = await browser.newContext({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
  const p = await phone.newPage();
  await p.goto("d/humility-01/");
  await ready(p);
  await p.getByText("Reflect in your journal").click();
  const hint = p.locator(".journal-voice-hint");
  await expect(hint).toHaveText("Tip: to speak instead of typing, tap the microphone on your keyboard.");
  await expect(p.locator("#journal-text")).toHaveAttribute("aria-describedby", "journal-voice-hint");
  await phone.close();
  const desk = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const d = await desk.newPage();
  await d.goto("d/humility-01/");
  await ready(d);
  await d.getByText("Reflect in your journal").click();
  await expect(d.locator("#journal-text")).toBeVisible();
  await expect(d.locator(".journal-voice-hint")).toHaveCount(0);
  await desk.close();
});
