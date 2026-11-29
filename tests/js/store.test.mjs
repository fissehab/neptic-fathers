// Store tests (DESIGN §2.3, §5.15): favorites, history, journal, paths,
// settings, backup export/import merge, Erase all. Runs on the in-memory backend.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setBackend, createMemoryBackend, shiftDate, localDate, DB_NAME } from "../../app/js/store/db.js";
import * as fav from "../../app/js/store/favorites.js";
import * as hist from "../../app/js/store/history.js";
import * as journal from "../../app/js/store/journal.js";
import * as paths from "../../app/js/store/paths.js";
import * as settings from "../../app/js/store/settings.js";
import * as backup from "../../app/js/store/backup.js";

class FakeStorage {
  constructor(init = {}) { this.m = new Map(Object.entries(init)); }
  get length() { return this.m.size; }
  key(i) { return [...this.m.keys()][i] ?? null; }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
}

let mem;
beforeEach(() => {
  mem = createMemoryBackend();
  setBackend(mem);
  settings.setStorage(new FakeStorage());
});

test("database name is the storage stem", () => {
  assert.equal(DB_NAME, "neptic-fathers");
});

test("favorites are typed: saving a day does not save its sayings, and the reverse", async () => {
  assert.equal(await fav.toggle("day", "humility-07", { title: "Not Judging", saints: ["A", "B", "C"] }), true);
  assert.equal(await fav.has("day", "humility-07"), true);
  assert.equal(await fav.has("saying", "humility-07"), false);
  await fav.add("saying", "ward-poemen-021", { saint: "Abba Poemen", reference: "Poemen 21" });
  assert.deepEqual((await fav.list("day")).map((r) => r.id), ["humility-07"]);
  assert.deepEqual((await fav.list("saying")).map((r) => r.id), ["ward-poemen-021"]);
  assert.equal((await fav.list()).length, 2);
  assert.equal(await fav.toggle("day", "humility-07"), false);
  assert.equal(await fav.has("saying", "ward-poemen-021"), true);
  await assert.rejects(() => fav.add("theme", "x-y"), TypeError);
});

test("favorite snapshots never keep saying text", async () => {
  const rec = await fav.add("saying", "ward-poemen-021", { saint: "Abba Poemen", reference: "Poemen 21", text: "words", excerpt: "words" });
  assert.deepEqual(Object.keys(rec.snapshot).sort(), ["reference", "saint"]);
});

test("favorites list newest first and restore after undo", async () => {
  await fav.add("day", "a-01", {}, "2026-11-01T10:00:00.000Z");
  await fav.add("day", "b-01", {}, "2026-11-03T10:00:00.000Z");
  await fav.add("saying", "c-01", {}, "2026-11-02T10:00:00.000Z");
  assert.deepEqual((await fav.list()).map((r) => r.id), ["b-01", "c-01", "a-01"]);
  const removed = await fav.remove("day", "b-01");
  await fav.restore(removed);
  assert.equal(await fav.has("day", "b-01"), true);
});

test("history keeps one row per local date and pins the first day", async () => {
  await hist.pin("2026-11-28", "humility-07", { title: "Not Judging" });
  const again = await hist.pin("2026-11-28", "prayer-02");
  assert.equal(again.day_id, "humility-07");
  assert.equal((await hist.get("2026-11-28")).day_id, "humility-07");
  await hist.pin("2026-11-28", "prayer-02", {}, { replace: true });
  assert.equal((await hist.get("2026-11-28")).day_id, "prayer-02");
  await hist.pin("2026-11-27", "love-03");
  assert.deepEqual((await hist.list()).map((r) => r.date), ["2026-11-28", "2026-11-27"]);
  assert.equal((await hist.yesterday("2026-11-28")).day_id, "love-03");
  assert.equal(await hist.yesterday("2026-11-27"), null);
  await assert.rejects(() => hist.pin("28/11/2026", "x-01"), TypeError);
});

test("history adapter for schedule.js todayDay()", async () => {
  await hist.adapter.put({ date: "2026-11-28", day_id: "humility-07" });
  assert.equal((await hist.adapter.get("2026-11-28")).day_id, "humility-07");
});

test("local dates follow the device calendar", () => {
  assert.equal(localDate(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
  assert.equal(shiftDate("2026-03-01", -1), "2026-02-28");
  assert.equal(shiftDate("2024-03-01", -1), "2024-02-29");
  assert.equal(shiftDate("2026-12-31", 1), "2027-01-01");
});

test("journal: one entry per day and local date; a returning day opens empty", async () => {
  const first = await journal.save({ dayId: "humility-07", localDate: "2026-03-12", text: "First reflection", snapshot: { title: "Not Judging" } });
  assert.equal(first.day_id, "humility-07");
  const upd = await journal.save({ dayId: "humility-07", localDate: "2026-03-12", text: "First reflection, edited" });
  assert.equal(upd.id, first.id, "same occurrence updates the same entry");
  assert.equal((await journal.list()).length, 1);

  assert.equal(await journal.entryFor("humility-07", "2026-07-02"), null, "the day returns months later: empty box");
  const earlier = await journal.earlier("humility-07", "2026-07-02");
  assert.equal(earlier.length, 1);
  assert.equal(earlier[0].text, "First reflection, edited");

  await journal.save({ dayId: "humility-07", localDate: "2026-07-02", text: "Second occurrence" });
  assert.equal((await journal.forDay("humility-07")).length, 2);
  assert.deepEqual((await journal.earlier("humility-07", "2026-07-02")).map((e) => e.local_date), ["2026-03-12"]);
});

test("journal: clearing the text removes the entry; snapshot keeps no saying text", async () => {
  const e = await journal.save({ dayId: "prayer-02", localDate: "2026-11-28", text: "x", snapshot: { title: "T", text: "saying words" } });
  assert.deepEqual(Object.keys(e.snapshot), ["title"]);
  assert.equal(await journal.save({ dayId: "prayer-02", localDate: "2026-11-28", text: "   " }), null);
  assert.equal(await journal.hasAny(), false);
});

test("journal search is case and accent insensitive across text and title", async () => {
  await journal.save({ dayId: "a-01", localDate: "2026-11-01", text: "Stillness in the café", snapshot: { title: "Silence" } });
  await journal.save({ dayId: "b-01", localDate: "2026-11-02", text: "Anger at work", snapshot: { title: "Meekness" } });
  assert.deepEqual((await journal.search("CAFE")).map((e) => e.day_id), ["a-01"]);
  assert.deepEqual((await journal.search("meekness")).map((e) => e.day_id), ["b-01"]);
  assert.equal((await journal.search("")).length, 2);
});

test("paths keep a continue position", async () => {
  assert.equal(await paths.getPosition("seven-days-humility"), null);
  await paths.setPosition("seven-days-humility", 2);
  assert.equal(await paths.getPosition("seven-days-humility"), 2);
  await assert.rejects(() => paths.setPosition("x-y", -1), TypeError);
});

test("settings validate values and use the neptic-fathers: prefix", () => {
  const st = new FakeStorage();
  settings.setStorage(st);
  assert.equal(settings.get("theme"), "auto");
  settings.set("theme", "sepia");
  settings.set("textSize", 150);
  assert.equal(st.getItem("neptic-fathers:theme"), '"sepia"');
  assert.throws(() => settings.set("textSize", 130), RangeError);
  assert.throws(() => settings.set("nope", 1));
  st.setItem("neptic-fathers:textSize", "not json");
  assert.equal(settings.get("textSize"), 100);
  assert.ok(settings.ownKeys().every((k) => k.startsWith("neptic-fathers:")));
});

test("evening theme: Sepia 19:00-06:00 under Auto, never lighter than a dark system", () => {
  const s = { theme: "auto", eveningTheme: "sepia" };
  assert.equal(settings.resolveTheme(s, new Date(2026, 10, 28, 18, 59)), "light");
  assert.equal(settings.resolveTheme(s, new Date(2026, 10, 28, 18, 59), true), "dark");
  assert.equal(settings.resolveTheme(s, new Date(2026, 10, 28, 19, 0)), "sepia");
  assert.equal(settings.resolveTheme(s, new Date(2026, 10, 29, 5, 59)), "sepia");
  assert.equal(settings.resolveTheme(s, new Date(2026, 10, 29, 6, 0)), "light");
  assert.equal(settings.resolveTheme({ ...s, eveningTheme: "dark" }, new Date(2026, 10, 28, 22)), "dark");
  assert.equal(settings.resolveTheme({ ...s, eveningTheme: "off" }, new Date(2026, 10, 28, 22)), "light");
  assert.equal(settings.resolveTheme({ ...s, theme: "light" }, new Date(2026, 10, 28, 22)), "light");
  // ux H6: a dark-mode system is never made lighter in the evening.
  assert.equal(settings.resolveTheme(s, new Date(2026, 10, 28, 19, 3), true), "dark");
  assert.equal(settings.resolveTheme(s, new Date(2026, 10, 29, 5, 0), true), "dark");
  assert.equal(settings.resolveTheme({ ...s, eveningTheme: "off" }, new Date(2026, 10, 28, 22), true), "dark");
  const at = new Date(2026, 10, 28, 20, 30);
  assert.deepEqual(settings.nextBoundary(at), new Date(2026, 10, 29, 6));
  assert.deepEqual(settings.nextBoundary(new Date(2026, 10, 28, 3)), new Date(2026, 10, 28, 6));
  assert.deepEqual(settings.nextBoundary(new Date(2026, 10, 28, 12)), new Date(2026, 10, 28, 19));
  // Calm reading's manual theme override is gone (DESIGN Addendum E).
  assert.ok(!("themeOverride" in settings.DEFAULTS));
  assert.equal(typeof settings.overrideTheme, "undefined");
});

test("backup schema file and the embedded schema are identical", () => {
  const file = JSON.parse(readFileSync(new URL("../../schema/backup.schema.json", import.meta.url), "utf8"));
  assert.deepEqual(backup.BACKUP_SCHEMA, file);
});

async function seed() {
  await journal.save({ dayId: "humility-07", localDate: "2026-11-27", text: "Device entry", snapshot: { title: "Not Judging" } });
  await fav.add("day", "humility-07", { title: "Not Judging" });
  await fav.add("saying", "ward-poemen-021", { saint: "Abba Poemen" });
  await hist.pin("2026-11-27", "humility-07", { title: "Not Judging" });
  await paths.setPosition("seven-days-humility", 3, "2026-11-20T10:00:00.000Z");
}

test("export produces a valid backup; history is optional", async () => {
  await seed();
  const b = await backup.exportBackup({ appVersion: "1.0.0" });
  assert.equal(backup.validate(b).valid, true, backup.validate(b).errors.join("; "));
  assert.equal(b.history, undefined);
  assert.equal(b.journal.length, 1);
  assert.equal(b.favorites.length, 2);
  const withHist = await backup.exportBackup({ includeHistory: true });
  assert.equal(withHist.history.length, 1);
  assert.equal(backup.validate(withHist).valid, true);
  assert.match(backup.backupFileName(new Date(2026, 10, 28)), /^neptic-fathers-backup-2026-11-28\.json$/);
});

test("import validates before writing anything", async () => {
  await seed();
  const before = JSON.stringify(mem._dump());
  await assert.rejects(() => backup.importBackup("{not json"), backup.BackupError);
  await assert.rejects(() => backup.importBackup({ format: "other", version: 1 }), backup.BackupError);
  const bad = await backup.exportBackup();
  bad.journal.push({ id: "nope", day_id: "x-01", local_date: "2026-11-01", text: "t", created: "2026-11-01T00:00:00Z", updated: "2026-11-01T00:00:00Z" });
  await assert.rejects(() => backup.importBackup(bad), (e) => e.errors.some((m) => m.includes("journal[1].id")));
  const extra = await backup.exportBackup();
  extra.favorites[0].snapshot.text = "saying words";
  assert.equal(backup.validate(extra).valid, false, "snapshots may not carry text");
  assert.equal(JSON.stringify(mem._dump()), before);
});

test("import merges: dedupe identical, keep both on conflict labelled from backup, combine favorites and history, later path wins", async () => {
  await seed();
  const file = await backup.exportBackup({ includeHistory: true });
  // Re-importing your own backup changes nothing.
  let s = await backup.importBackup(JSON.stringify(file));
  assert.equal(s.journalSkipped, 1);
  assert.equal(s.journalConflicts, 0);
  assert.equal((await journal.list()).length, 1);

  const devEntry = (await journal.list())[0];
  const other = {
    ...file,
    journal: [
      { ...file.journal[0], text: "Edited on another phone", updated: "2026-11-28T08:00:00.000Z" }, // same UUID, different text
      { id: "11111111-2222-4333-8444-555555555555", day_id: "humility-07", local_date: "2026-11-27", text: "Written elsewhere the same day", created: "2026-11-27T09:00:00.000Z", updated: "2026-11-27T09:00:00.000Z" },
      { id: "22222222-2222-4333-8444-555555555555", day_id: "prayer-02", local_date: "2026-10-01", text: "New entry", created: "2026-10-01T09:00:00.000Z", updated: "2026-10-01T09:00:00.000Z" },
    ],
    favorites: [{ kind: "saying", id: "isaac-hom-064-12", saved_at: "2026-11-01T00:00:00.000Z", snapshot: { saint: "St Isaac" } }, file.favorites[0]],
    history: [{ date: "2026-11-27", day_id: "prayer-02" }, { date: "2026-11-01", day_id: "prayer-02" }],
    paths: [{ path_id: "seven-days-humility", position: 5, updated: "2026-11-25T10:00:00.000Z" }, { path_id: "stillness-path", position: 1, updated: "2026-01-01T00:00:00.000Z" }],
  };
  s = await backup.importBackup(other);
  assert.equal(s.journalConflicts, 2);
  assert.equal(s.journalAdded, 1);
  const all = await journal.list();
  assert.equal(all.length, 4);
  const kept = all.find((e) => e.id === devEntry.id);
  assert.equal(kept.text, "Device entry", "the device entry is never overwritten");
  const fromBackup = all.filter((e) => e.from_backup);
  assert.equal(fromBackup.length, 2);
  assert.ok(fromBackup.every((e) => e.id !== devEntry.id));
  assert.equal((await journal.entryFor("humility-07", "2026-11-27")).id, devEntry.id);
  assert.equal((await journal.earlier("humility-07", "2026-11-28")).length, 3);

  assert.equal((await fav.list()).length, 3);
  assert.equal((await hist.get("2026-11-27")).day_id, "humility-07", "the device's pinned day stays");
  assert.equal((await hist.get("2026-11-01")).day_id, "prayer-02");
  assert.equal(await paths.getPosition("seven-days-humility"), 5);
  assert.equal(await paths.getPosition("stillness-path"), 1);

  // Importing the same file again is idempotent.
  s = await backup.importBackup(other);
  assert.equal(s.journalConflicts + s.journalAdded, 0);
  assert.equal((await journal.list()).length, 4);

  // An older path position never wins.
  await backup.importBackup({ ...file, journal: [], favorites: [], history: [], paths: [{ path_id: "seven-days-humility", position: 1, updated: "2026-01-01T00:00:00.000Z" }] });
  assert.equal(await paths.getPosition("seven-days-humility"), 5);
});

test("import is one transaction: a failure part-way writes nothing", async () => {
  await seed();
  const before = JSON.stringify(mem._dump());
  const file = await backup.exportBackup();
  const origPut = mem.put;
  let calls = 0;
  const failing = { ...mem, tx: (names, fn) => mem.tx(names, (t) => fn({ ...t, put: async (s, v) => { if (++calls === 2) throw new Error("disk full"); return t.put(s, v); } })) };
  setBackend(failing);
  file.journal.push({ id: "33333333-2222-4333-8444-555555555555", day_id: "z-01", local_date: "2026-01-01", text: "a", created: "2026-01-01T00:00:00.000Z", updated: "2026-01-01T00:00:00.000Z" });
  file.favorites.push({ kind: "day", id: "z-02", saved_at: "2026-01-01T00:00:00.000Z" });
  await assert.rejects(() => backup.importBackup(file), /disk full/);
  assert.equal(JSON.stringify(mem._dump()), before);
  assert.equal(origPut, mem.put);
});

test("Erase all removes only our own names", async () => {
  const st = new FakeStorage({ "other-app:token": "keep", "neptic-fathersX": "keep", theme: "keep" });
  settings.setStorage(st);
  settings.set("theme", "dark");
  settings.set("textSize", 125);
  await seed();
  const deleted = [];
  const cacheStorage = { delete: async (name) => { deleted.push(name); return true; } };
  const res = await backup.eraseAll({ cacheStorage });
  assert.deepEqual(deleted, ["neptic-fathers-audio-v1"]);
  assert.deepEqual(res.caches, ["neptic-fathers-audio-v1"]);
  assert.equal(res.database, "neptic-fathers");
  assert.deepEqual(res.keys.sort(), ["neptic-fathers:textSize", "neptic-fathers:theme"]);
  assert.equal(st.getItem("other-app:token"), "keep");
  assert.equal(st.getItem("neptic-fathersX"), "keep");
  assert.equal(st.getItem("theme"), "keep");
  assert.equal((await journal.list()).length, 0);
  assert.equal((await fav.list()).length, 0);
  assert.deepEqual(backup.OWN_NAMES, { database: "neptic-fathers", storagePrefix: "neptic-fathers:", cachePrefix: "neptic-fathers-" });
});

// code_quality M2: export -> Erase all -> import must give back the same roles,
// whatever order the records come back in (IndexedDB returns them by uuid).
test("backup round trip keeps the device entry primary and the imported one alongside", async () => {
  await journal.save({ dayId: "love-01", localDate: "2026-11-28", text: "device text", snapshot: { title: "Love" } });
  const device = await journal.entryFor("love-01", "2026-11-28");
  const elsewhere = {
    format: "neptic-fathers-backup", version: 1, app_version: null, exported_at: "2026-11-28T10:00:00.000Z",
    journal: [{ id: "00000000-0000-4000-8000-000000000001", day_id: "love-01", local_date: "2026-11-28", text: "other device text",
      created: "2026-11-28T09:00:00.000Z", updated: "2026-11-28T09:00:00.000Z" }],
    favorites: [], paths: [],
  };
  let s = await backup.importBackup(elsewhere);
  assert.equal(s.journalConflicts, 1);
  assert.equal((await journal.entryFor("love-01", "2026-11-28")).text, "device text", "import never swaps the device entry");

  const file = await backup.exportBackup();
  assert.equal(file.journal.length, 2);
  for (const order of [file.journal, [...file.journal].reverse()]) {
    await backup.eraseAll({ cacheStorage: null });
    setBackend(mem = createMemoryBackend());
    s = await backup.importBackup({ ...file, journal: order });
    assert.equal(s.journalAdded, 2, "a faithful restore is not a conflict");
    assert.equal(s.journalConflicts, 0);
    const primary = await journal.entryFor("love-01", "2026-11-28");
    assert.equal(primary.text, "device text");
    assert.equal(primary.id, device.id);
    assert.equal(primary.from_backup, false);
    assert.equal(primary.key, journal.primaryKey("love-01", "2026-11-28"));
    const others = await journal.earlier("love-01", "2026-11-28");
    assert.equal(others.length, 1);
    assert.equal(others[0].text, "other device text");
    assert.equal(others[0].from_backup, true);
    assert.equal(others[0].key, journal.backupKey("love-01", "2026-11-28", others[0].id));
  }
});
