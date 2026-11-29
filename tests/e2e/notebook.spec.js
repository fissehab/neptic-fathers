// Favorites typed as day or saying, the journal (one entry per day and
// date, earlier reflections collapsed), export, import with merge, Erase all.
import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { ready } from "./helpers.js";

test("saving a day does not save its sayings; Notebook filters by kind; undo after removal", async ({ page }) => {
  await page.goto("d/humility-01/");
  await ready(page);
  await page.getByRole("button", { name: "Save day" }).click();
  await expect(page.getByRole("button", { name: "Save day" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".saying-actions [aria-label^='Save']").first()).toHaveAttribute("aria-pressed", "false");
  await page.locator(".saying-actions [aria-label^='Save']").nth(1).click();
  await expect(page.locator("#toast")).toContainText("Saying saved");
  await page.goto("favorites/");
  await expect(page.locator("main .rows > li")).toHaveCount(2);
  await page.getByRole("button", { name: "Days" }).click();
  await expect(page.locator("main .rows > li")).toHaveCount(1);
  await page.getByRole("button", { name: "Sayings" }).click();
  await expect(page.locator("main .rows > li")).toHaveCount(1);
  await page.getByRole("button", { name: "Days" }).click();
  await page.getByRole("button", { name: /Remove Not Judging Your Brother/ }).click();
  await expect(page.locator("main .rows > li")).toHaveCount(0);
  await page.locator("#toast").getByRole("button", { name: "Undo" }).click();
  await expect(page.locator("main .rows > li")).toHaveCount(1);
});

test("journal: autosave, a returning day opens empty with earlier reflections collapsed", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 2, 12, 9, 0) });
  await page.goto("d/humility-01/");
  await ready(page);
  await page.getByText("Reflect in your journal").click();
  await expect(page.locator(".journal .warning")).toContainText("Your journal stays only on this device");
  await page.locator("#journal-text").fill("A first reflection on this fixture day.");
  await page.clock.runFor(1000);
  await expect(page.locator(".journal-status")).toContainText("Saved on this device");

  await page.clock.install({ time: new Date(2026, 6, 2, 9, 0) });
  await page.goto("d/humility-01/");
  await ready(page);
  await page.getByText("Reflect in your journal").click();
  await expect(page.locator("#journal-text")).toHaveValue("");
  const earlier = page.locator(".earlier");
  await expect(earlier).not.toHaveAttribute("open", "");
  await earlier.locator("summary").click();
  await expect(earlier).toContainText("A first reflection");
  expect((await page.locator("main").innerText()).toLowerCase()).not.toMatch(/missed|\d+ entr/);

  await page.goto("journal/");
  await expect(page.locator("main")).toContainText("Not Judging Your Brother");
  await page.getByLabel("Search your journal").fill("first reflection");
  await expect(page.locator("main .rows > li")).toHaveCount(1);
});

test("export, import (merge) and Erase all, which removes only our own names", async ({ page }, info) => {
  // Where share({files}) exists the backup goes to the share sheet; test the download path.
  await page.addInitScript(() => { try { delete Navigator.prototype.canShare; } catch { /* absent */ } navigator.canShare = undefined; });
  await page.goto("d/humility-02/");
  await ready(page);
  await page.getByRole("button", { name: "Save day" }).click();
  await expect(page.getByRole("button", { name: "Save day" })).toHaveAttribute("aria-pressed", "true");
  await page.getByText("Reflect in your journal").click();
  await page.locator("#journal-text").fill("Kept for the backup test.");
  await page.locator("#journal-text").blur();
  // Wait for the write to land before leaving the page (the old race).
  await expect(page.locator(".journal-status [role='status']")).toHaveText("Saved on this device");
  await page.evaluate(() => localStorage.setItem("another-app:key", "keep"));

  await page.goto("settings/");
  await ready(page);
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export" }).click()]);
  const file = info.outputPath("backup.json");
  await download.saveAs(file);
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  expect(data.format).toBe("neptic-fathers-backup");
  expect(data.journal).toHaveLength(1);
  expect(data.favorites).toHaveLength(1);
  expect(JSON.stringify(data)).not.toContain("synthetic fixture text");

  await page.getByRole("button", { name: "Erase all" }).click();
  // The confirmation opens on Cancel, never on the destructive button.
  await expect(page.locator("dialog").getByRole("button", { name: "Cancel" })).toBeFocused();
  await Promise.all([
    page.waitForEvent("load"),
    page.locator("dialog").getByRole("button", { name: "Erase all" }).click(),
  ]);
  await ready(page);
  const left = await page.evaluate(async () => ({
    keys: Object.keys(localStorage),
    dbs: indexedDB.databases ? (await indexedDB.databases()).map((d) => d.name) : null,
  }));
  expect(left.keys).toContain("another-app:key");
  // Every neptic-fathers:* key is erased. On the reload the app recomputes its two
  // small device caches (the evening window and the text-size check); nothing of
  // the reader's own (settings, reading places, tips) comes back.
  const BOOT_CACHES = ["neptic-fathers:osTextChecked", "neptic-fathers:sun"];
  expect(left.keys.filter((k) => k.startsWith("neptic-fathers:") && !BOOT_CACHES.includes(k))).toEqual([]);

  await page.goto("favorites/");
  await expect(page.locator("main .rows > li")).toHaveCount(0);
  await page.goto("settings/");
  await page.locator("#import-file").setInputFiles(file);
  await expect(page.locator("#toast")).toContainText("Backup merged: 1 journal entry, 1 favorite added.");
  await page.locator("#import-file").setInputFiles(file);
  await expect(page.locator("#toast")).toContainText("Everything in this file is already here.");
  await page.goto("journal/");
  await expect(page.locator("main .rows > li")).toHaveCount(1);
  await page.goto("favorites/");
  await expect(page.locator("main .rows > li")).toHaveCount(1);
});

test("an invalid backup is refused before anything is written", async ({ page }, info) => {
  const bad = info.outputPath("bad.json");
  fs.writeFileSync(bad, JSON.stringify({ format: "something-else" }));
  await page.goto("settings/");
  await ready(page);
  await page.locator("#import-file").setInputFiles(bad);
  await expect(page.locator("#toast")).toContainText("not a valid Neptic Fathers backup");
});
