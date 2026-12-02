import { db, shiftDate } from "./db.js";
import { cleanSnapshot } from "./favorites.js";
const STORE = "history";
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export async function get(date) {
if (!DATE.test(date)) throw new TypeError(`Bad local date: ${date}`);
return (await (await db()).get(STORE, date)) || null;
}
export async function pin(date, dayId, snapshot = {}, { replace = false } = {}) {
if (!DATE.test(date)) throw new TypeError(`Bad local date: ${date}`);
if (typeof dayId !== "string" || !dayId) throw new TypeError("pin needs a day id");
const d = await db();
const existing = await d.get(STORE, date);
if (existing && !replace) return existing;
const row = { date, day_id: dayId, snapshot: cleanSnapshot(snapshot), ts: new Date().toISOString() };
await d.put(STORE, row);
return row;
}
export async function yesterday(date) {
return get(shiftDate(date, -1));
}
export async function list() {
const rows = await (await db()).getAll(STORE);
return rows.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}
export const adapter = {
get: (date) => get(date),
put: (row) => pin(row.date, row.day_id, row.snapshot || {}, { replace: Boolean(row.replace) }),
};
