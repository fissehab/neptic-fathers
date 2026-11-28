// The private journal (DESIGN §2.3). One entry per occurrence of a day, keyed
// to {day_id, local date}: a returning day opens an empty box, and earlier
// reflections on that day are listed separately. Entries never leave the device.

import { db, uuid } from "./db.js";

const STORE = "journal";
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function primaryKey(dayId, localDate) {
  return `${dayId}|${localDate}`;
}

export function backupKey(dayId, localDate, id) {
  return `${dayId}|${localDate}|backup|${id}`;
}

function check(dayId, localDate) {
  if (typeof dayId !== "string" || !dayId) throw new TypeError("A journal entry needs a day id");
  if (!DATE.test(localDate)) throw new TypeError(`Bad local date: ${localDate}`);
}

const byDateDesc = (a, b) =>
  a.local_date < b.local_date ? 1 : a.local_date > b.local_date ? -1 : (a.updated < b.updated ? 1 : -1);

// The device's entry for this day on this date, or null.
export async function entryFor(dayId, localDate) {
  check(dayId, localDate);
  return (await (await db()).getByIndex(STORE, "key", primaryKey(dayId, localDate))) || null;
}

export async function hasAny() {
  return (await (await db()).getAll(STORE)).length > 0;
}

// Create or update the entry for {day, date}. Clearing the text removes it.
export async function save({ dayId, localDate, text, snapshot = {} }, now = new Date()) {
  check(dayId, localDate);
  const d = await db();
  const existing = await d.getByIndex(STORE, "key", primaryKey(dayId, localDate));
  const body = String(text || "");
  if (!body.trim()) {
    if (existing) await d.delete(STORE, existing.id);
    return null;
  }
  const iso = now.toISOString();
  const rec = existing
    ? { ...existing, text: body, updated: iso, snapshot: { ...existing.snapshot, ...pickSnapshot(snapshot) } }
    : { id: uuid(), key: primaryKey(dayId, localDate), day_id: dayId, local_date: localDate, text: body,
        created: iso, updated: iso, from_backup: false, snapshot: pickSnapshot(snapshot) };
  await d.put(STORE, rec);
  return rec;
}

export function pickSnapshot(s = {}) {
  const out = {};
  if (typeof s.title === "string" && s.title) out.title = s.title.slice(0, 200);
  if (typeof s.theme === "string" && s.theme) out.theme = s.theme.slice(0, 200);
  return out;
}

// Earlier reflections on the same day, excluding the device entry for `localDate`.
export async function earlier(dayId, localDate) {
  check(dayId, localDate);
  const rows = await (await db()).getAllByIndex(STORE, "day_id", dayId);
  return rows.filter((r) => r.key !== primaryKey(dayId, localDate)).sort(byDateDesc);
}

export async function forDay(dayId) {
  return (await (await db()).getAllByIndex(STORE, "day_id", dayId)).sort(byDateDesc);
}

export async function get(id) {
  return (await (await db()).get(STORE, id)) || null;
}

export async function list() {
  return (await (await db()).getAll(STORE)).sort(byDateDesc);
}

export async function remove(id) {
  await (await db()).delete(STORE, id);
}

// Case- and accent-insensitive search across the text and the day title.
export async function search(query) {
  const fold = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/\p{M}+/gu, "");
  const words = fold(query).split(/\s+/).filter(Boolean);
  const rows = await list();
  if (!words.length) return rows;
  return rows.filter((r) => {
    const hay = fold(`${r.text} ${(r.snapshot && r.snapshot.title) || ""} ${(r.snapshot && r.snapshot.theme) || ""}`);
    return words.every((w) => hay.includes(w));
  });
}
