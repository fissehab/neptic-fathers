export const ROLE_TEXT = {
core: { label: "The teaching", spoken: "the teaching" },
deepening: { label: "Going deeper", spoken: "going deeper" },
illumination: { label: "Further light", spoken: "further light" },
application: { label: "In practice", spoken: "in practice" },
encouragement: { label: "Take heart", spoken: "take heart" },
};
export const ROLE_ORDERS = {
3: ["core", "deepening", "application"],
5: ["core", "deepening", "illumination", "application", "encouragement"],
};
export const MAX_SAYINGS = 5;
export const NUMERALS = ["I", "II", "III", "IV", "V"];
export const ORDINALS = ["first", "second", "third", "fourth", "fifth"];
export const SAYING_BLOCKS = ["s1", "s2", "s3", "s4", "s5"];
const COUNT_WORDS = { 1: "one", 2: "two", 3: "three", 4: "four", 5: "five" };
export function roleOrder(n) {
return n > 3 ? ROLE_ORDERS[5] : ROLE_ORDERS[3];
}
export function roleInfo(role, n = 3) {
const t = ROLE_TEXT[role];
if (!t) return null;
const i = roleOrder(n).indexOf(role);
return { numeral: i >= 0 ? NUMERALS[i] : "", label: t.label, spoken: t.spoken };
}
export function countWord(n) {
return COUNT_WORDS[n] || String(n);
}
export function countWordCap(n) {
const w = countWord(n);
return w.charAt(0).toUpperCase() + w.slice(1);
}
export function sayingBlocks(n) {
return SAYING_BLOCKS.slice(0, Math.max(0, Math.min(n, MAX_SAYINGS)));
}
