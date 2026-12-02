import * as settings from "../store/settings.js";
export const LRU_SIZE = 10;
const KEY = "readpos";
const SESSION_PREFIX = "neptic-fathers:readpos:";
function session() {
try { return globalThis.sessionStorage || null; } catch { return null; }
}
export function savePosition(dayId, y) {
if (!dayId || !Number.isFinite(y)) return;
const top = Math.max(0, Math.round(y));
try { const s = session(); if (s) s.setItem(SESSION_PREFIX + dayId, String(top)); } catch {   }
const list = (settings.readRaw(KEY) || []).filter((x) => Array.isArray(x) && x[0] !== dayId);
list.unshift([dayId, top]);
settings.writeRaw(KEY, list.slice(0, LRU_SIZE));
}
export function positionOf(dayId) {
if (!dayId) return null;
try {
const s = session();
const v = s && s.getItem(SESSION_PREFIX + dayId);
if (v != null && Number.isFinite(Number(v))) return Number(v);
} catch {   }
const hit = (settings.readRaw(KEY) || []).find((x) => Array.isArray(x) && x[0] === dayId);
return hit && Number.isFinite(hit[1]) ? hit[1] : null;
}
