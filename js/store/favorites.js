import { db } from "./db.js";
export const KINDS = Object.freeze(["day", "saying"]);
const STORE = "favorites";
function check(kind, id) {
if (!KINDS.includes(kind)) throw new TypeError(`Unknown favorite kind: ${kind}`);
if (typeof id !== "string" || !id) throw new TypeError("A favorite needs an id");
}
export function keyOf(kind, id) {
return `${kind}:${id}`;
}
export function cleanSnapshot(snapshot = {}) {
const out = {};
for (const k of ["title", "saint", "reference", "theme"]) {
if (typeof snapshot[k] === "string" && snapshot[k]) out[k] = snapshot[k].slice(0, 200);
}
if (Array.isArray(snapshot.saints)) out.saints = snapshot.saints.filter((s) => typeof s === "string").slice(0, 3);
return out;
}
export async function has(kind, id) {
check(kind, id);
return Boolean(await (await db()).get(STORE, keyOf(kind, id)));
}
export async function add(kind, id, snapshot, savedAt = new Date().toISOString()) {
check(kind, id);
const rec = { key: keyOf(kind, id), kind, id, saved_at: savedAt, snapshot: cleanSnapshot(snapshot) };
await (await db()).put(STORE, rec);
return rec;
}
export async function remove(kind, id) {
check(kind, id);
const d = await db();
const prev = await d.get(STORE, keyOf(kind, id));
await d.delete(STORE, keyOf(kind, id));
return prev || null;
}
export async function toggle(kind, id, snapshot) {
if (await has(kind, id)) {
await remove(kind, id);
return false;
}
await add(kind, id, snapshot);
return true;
}
export async function restore(rec) {
check(rec.kind, rec.id);
await (await db()).put(STORE, { ...rec, key: keyOf(rec.kind, rec.id) });
}
export async function list(kind) {
const d = await db();
const rows = kind ? await d.getAllByIndex(STORE, "kind", kind) : await d.getAll(STORE);
return rows.sort((a, b) => (a.saved_at < b.saved_at ? 1 : a.saved_at > b.saved_at ? -1 : 0));
}
export async function savedIds(kind) {
return new Set((await list(kind)).map((r) => r.id));
}
