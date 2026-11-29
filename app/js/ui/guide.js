// A quieter first week (Addendum F): at most one piece of guidance a day (the
// first-run note, the install tip, "Ready to read offline" and the like). Each
// is shown once, ever, on the day it is first claimed (it may re-render that
// day); the others wait for a later day. Stored under "neptic-fathers:guide"
// as {shown: {id: "YYYY-MM-DD"}}.

import * as settings from "../store/settings.js";

const KEY = "guide";

export function localDay(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function state() {
  const s = settings.readRaw(KEY);
  return s && typeof s === "object" && s.shown && typeof s.shown === "object" ? s : { shown: {} };
}

/** Has this guidance ever been shown? */
export function wasShown(id) {
  return Boolean(state().shown[id]);
}

/**
 * May this guidance show now? True on the day it was first shown, or when it
 * has never been shown and no other guidance has been shown today (then it is
 * recorded as shown today). False otherwise: it waits for a later day.
 */
export function claim(id, now = new Date()) {
  const today = localDay(now);
  const s = state();
  if (s.shown[id]) return s.shown[id] === today;
  if (Object.values(s.shown).includes(today)) return false;
  s.shown[id] = today;
  settings.writeRaw(KEY, s);
  return true;
}
