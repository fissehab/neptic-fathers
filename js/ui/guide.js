import * as settings from "../store/settings.js";
const KEY = "guide";
export function localDay(now = new Date()) {
return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}
function state() {
const s = settings.readRaw(KEY);
return s && typeof s === "object" && s.shown && typeof s.shown === "object" ? s : { shown: {} };
}
export function wasShown(id) {
return Boolean(state().shown[id]);
}
export function claim(id, now = new Date()) {
const today = localDay(now);
const s = state();
if (s.shown[id]) return s.shown[id] === today;
if (Object.values(s.shown).includes(today)) return false;
s.shown[id] = today;
settings.writeRaw(KEY, s);
return true;
}
