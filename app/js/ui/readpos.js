// Reading position per day (Addendum F): the scroll offset of each day page is
// kept in sessionStorage and in a small LRU of the last 10 days in
// localStorage ("neptic-fathers:readpos", most recent first). It is restored
// when the reader returns to that day, never on the first open of a day.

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
  try { const s = session(); if (s) s.setItem(SESSION_PREFIX + dayId, String(top)); } catch { /* blocked */ }
  const list = (settings.readRaw(KEY) || []).filter((x) => Array.isArray(x) && x[0] !== dayId);
  list.unshift([dayId, top]);
  settings.writeRaw(KEY, list.slice(0, LRU_SIZE));
}

/** The saved offset for a day, or null when this day was never read here. */
export function positionOf(dayId) {
  if (!dayId) return null;
  try {
    const s = session();
    const v = s && s.getItem(SESSION_PREFIX + dayId);
    if (v != null && Number.isFinite(Number(v))) return Number(v);
  } catch { /* blocked */ }
  const hit = (settings.readRaw(KEY) || []).find((x) => Array.isArray(x) && x[0] === dayId);
  return hit && Number.isFinite(hit[1]) ? hit[1] : null;
}
