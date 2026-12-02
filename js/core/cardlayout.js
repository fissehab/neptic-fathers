export const MIN_SAYING_PX = 44;
export const OPEN_QUOTE = "“";
export const CLOSE_QUOTE = "”";
export const ORNAMENT = "·  ✠  ·";
export const FORMATS = Object.freeze({
square: Object.freeze({ w: 1080, h: 1080, margin: 96, textBox: Object.freeze({ w: 888, h: 640 }) }),
portrait: Object.freeze({ w: 1080, h: 1350, margin: 96, textBox: Object.freeze({ w: 888, h: 860 }) }),
theme: Object.freeze({ w: 1080, h: 1350, margin: 72 }),
og: Object.freeze({ w: 1200, h: 630, margin: 64 }),
});
export const SINGLE_SIZES = sizes(64, MIN_SAYING_PX);
export const THEME_SIZES = sizes(56, MIN_SAYING_PX);
export const OG_SIZES = sizes(64, MIN_SAYING_PX);
const SAYING_LH = 1.34;
const BODY_LH = 1.3;
const THEME_SAYING_LH = 1.24;
const THEME_PADDING = 0.08;
function sizes(from, to) {
const out = [];
for (let s = from; s >= to; s -= 2) out.push(s);
return Object.freeze(out);
}
function font(family, size, style = "normal") {
return { family, size, style };
}
export function memoMeasure(measure) {
const cache = new Map();
return (text, f) => {
const key = `${f.family}|${f.size}|${f.style || "normal"}|${text}`;
let w = cache.get(key);
if (w === undefined) {
w = measure(text, f);
cache.set(key, w);
}
return w;
};
}
export function paragraphs(text) {
return String(text)
.split(/\n\s*\n|\r?\n/)
.map((p) => p.trim().split(/\s+/).filter(Boolean))
.filter((words) => words.length > 0);
}
export function wrapWords(words, maxWidth, f, measure) {
if (words.length === 0) return [];
const lines = [];
let cur = [];
for (const word of words) {
if (measure(word, f) > maxWidth) return null;
const candidate = cur.length ? cur.join(" ") + " " + word : word;
if (cur.length && measure(candidate, f) > maxWidth) {
lines.push(cur);
cur = [word];
} else {
cur.push(word);
}
}
lines.push(cur);
if (!fixWidow(lines, maxWidth, f, measure)) return null;
return lines.map((l) => l.join(" "));
}
function fixWidow(lines, maxWidth, f, measure) {
if (lines.length < 2) return true;
const last = lines[lines.length - 1];
if (last.length >= 2) return true;
const prev = lines[lines.length - 2];
if (prev.length < 3) return false;
const moved = prev[prev.length - 1];
const newLast = [moved, ...last];
if (measure(newLast.join(" "), f) > maxWidth) return false;
prev.pop();
lines[lines.length - 1] = newLast;
return true;
}
export function wrapText(text, maxWidth, f, measure) {
const out = [];
for (const words of paragraphs(text)) {
const lines = wrapWords(words, maxWidth, f, measure);
if (!lines) return null;
out.push(...lines);
}
return out;
}
export function wrapQuoted(text, maxWidth, f, measure) {
const paras = paragraphs(text);
if (paras.length === 0) return null;
const lastPara = paras[paras.length - 1];
lastPara[lastPara.length - 1] += CLOSE_QUOTE;
const out = [];
for (const words of paras) {
const lines = wrapWords(words, maxWidth, f, measure);
if (!lines) return null;
out.push(...lines);
}
return out;
}
function wrapSmall(text, maxWidth, f, measure) {
if (!text) return [];
const lines = wrapText(text, maxWidth, f, measure);
if (lines) return lines;
const out = [];
for (const words of paragraphs(text)) {
let cur = [];
for (const word of words) {
if (measure(word, f) > maxWidth) return null;
const cand = cur.length ? cur.join(" ") + " " + word : word;
if (cur.length && measure(cand, f) > maxWidth) {
out.push(cur.join(" "));
cur = [word];
} else cur.push(word);
}
out.push(cur.join(" "));
}
return out;
}
function baseline(lineTop, lineHeight, size) {
return Math.round(lineTop + lineHeight / 2 + size * 0.34);
}
function textOps(lines, x, top, f, lineHeight, color) {
return lines.map((text, i) => ({
t: "text",
text,
x,
y: baseline(top + i * lineHeight, lineHeight, f.size),
font: f,
color,
}));
}
export function personWithPrefix(prefix, name) {
const p = String(prefix || "").trim();
if (!p) return name;
if (/\b(to|by)$/i.test(p)) return `${p} ${name}`;
return `${name}, ${p.charAt(0).toLocaleLowerCase("en")}${p.slice(1)}`;
}
function upper(s) {
return String(s || "").toLocaleUpperCase("en");
}
export function layoutSaying(input, formatName, rawMeasure) {
const fmt = FORMATS[formatName];
if (!fmt || !fmt.textBox) throw new Error(`unknown single-card format: ${formatName}`);
const measure = memoMeasure(rawMeasure);
const m = fmt.margin;
const innerW = fmt.w - 2 * m;
const innerH = fmt.h - 2 * m;
const attr = attributionBlock(input, innerW, measure, {
nameSize: 30, citeSize: 26, creditSize: 23, footSize: 23,
});
if (!attr) return { ok: false, format: formatName, reason: "attribution-overflow" };
const gap = 40;
const boxH = Math.min(fmt.textBox.h, innerH - attr.height - gap);
const boxW = fmt.textBox.w;
if (boxH <= 0) return { ok: false, format: formatName, reason: "attribution-overflow" };
for (const size of SINGLE_SIZES) {
const f = font("saying", size);
const lines = wrapQuoted(input.text, boxW, f, measure);
if (!lines) continue;
const lh = Math.round(size * SAYING_LH);
const h = lines.length * lh;
if (h > boxH) continue;
const top = m + Math.round((boxH - h) / 2);
const ops = [];
ops.push({
t: "text", text: OPEN_QUOTE, x: m - Math.ceil(measure(OPEN_QUOTE, f)),
y: baseline(top, lh, size), font: f, color: "accent",
});
ops.push(...textOps(lines, m, top, f, lh, "ink"));
ops.push(...attr.place(m, fmt.h - m - attr.height));
return { ok: true, format: formatName, fontPx: size, lines, ops };
}
return { ok: false, format: formatName, reason: "too-long" };
}
function attributionBlock(input, width, measure, s) {
const parts = [];
const add = (lines, f, color, lhf = BODY_LH) => {
if (!lines) return false;
if (lines.length) parts.push({ lines, f, color, lh: Math.round(f.size * lhf) });
return true;
};
const ruleH = 2;
const ruleGap = 26;
if (input.prefix && !add(wrapSmall(input.prefix, width, font("body", s.citeSize, "italic"), measure),
font("body", s.citeSize, "italic"), "muted")) return null;
const nameText = "— " + upper(input.name) + (input.descriptor ? " · " + input.descriptor : "");
if (!add(wrapSmall(nameText, width, font("body", s.nameSize), measure), font("body", s.nameSize), "accent")) return null;
if (!add(wrapSmall(input.citation, width, font("body", s.citeSize), measure), font("body", s.citeSize), "muted")) return null;
if (!add(wrapSmall(input.credit, width, font("body", s.creditSize, "italic"), measure),
font("body", s.creditSize, "italic"), "muted")) return null;
const footText = [input.appName, input.link].filter(Boolean).join(" · ");
const footF = font("body", s.footSize);
const foot = wrapSmall(footText, width, footF, measure);
if (!foot) return null;
const footLh = Math.round(s.footSize * BODY_LH);
const footGap = 22;
const body = parts.reduce((a, p) => a + p.lines.length * p.lh, 0);
const height = ruleH + ruleGap + body + footGap + foot.length * footLh;
return {
height,
place(x, top) {
const ops = [{ t: "rule", x, y: top, w: 96, h: ruleH, color: "gilt" }];
let y = top + ruleH + ruleGap;
for (const p of parts) {
ops.push(...textOps(p.lines, x, y, p.f, p.lh, p.color));
y += p.lines.length * p.lh;
}
y += footGap;
ops.push(...textOps(foot, x, y, footF, footLh, "gilt"));
return ops;
},
};
}
export function layoutTheme(input, rawMeasure) {
const fmt = FORMATS.theme;
const measure = memoMeasure(rawMeasure);
const m = fmt.margin;
const W = fmt.w - 2 * m;
const n = Array.isArray(input.sayings) ? input.sayings.length : 0;
if (n !== 3 && n !== 5) {
return { ok: false, format: "theme", reason: "needs-three-or-five-sayings" };
}
const labelF = font("body", 28);
const titleF = font("body", 42);
const subF = font("body", 24, "italic");
const label = wrapSmall(upper(input.themeLabel), W, labelF, measure);
const title = wrapSmall(input.title, W, titleF, measure);
const sub = wrapSmall(`${n === 5 ? "Five" : "Three"} sayings of the Fathers`, W, subF, measure);
if (!label || !title || !sub) return { ok: false, format: "theme", reason: "header-overflow" };
const labelLh = Math.round(28 * BODY_LH), titleLh = Math.round(42 * 1.18), subLh = Math.round(24 * BODY_LH);
const headerOps = [];
let y = m;
headerOps.push(...textOps(label, m, y, labelF, labelLh, "gilt")); y += label.length * labelLh + 4;
headerOps.push(...textOps(title, m, y, titleF, titleLh, "ink")); y += title.length * titleLh;
headerOps.push(...textOps(sub, m, y, subF, subLh, "muted")); y += sub.length * subLh + 14;
headerOps.push({ t: "rule", x: m, y, w: 96, h: 2, color: "gilt" }); y += 2 + 12;
const boxTop = y;
const footF = font("body", 22);
const footItF = font("body", 22, "italic");
const footLh = Math.round(22 * BODY_LH);
const pages = wrapSmall(input.pages, W, footF, measure);
const credits = wrapSmall(input.credits, W, footItF, measure);
const app = wrapSmall([input.appName, input.link].filter(Boolean).join(" · "), W, footF, measure);
if (!pages || !credits || !app) return { ok: false, format: "theme", reason: "footer-overflow" };
const footH = 2 + 16 + (pages.length + credits.length) * footLh + 8 + app.length * footLh;
const footTop = fmt.h - m - footH;
const footerOps = [{ t: "rule", x: m, y: footTop, w: 96, h: 2, color: "gilt" }];
let fy = footTop + 2 + 16;
footerOps.push(...textOps(pages, m, fy, footF, footLh, "muted")); fy += pages.length * footLh;
footerOps.push(...textOps(credits, m, fy, footItF, footLh, "muted")); fy += credits.length * footLh + 8;
footerOps.push(...textOps(app, m, fy, footF, footLh, "gilt"));
const boxH = footTop - 12 - boxTop;
const avail = Math.floor(boxH * (1 - THEME_PADDING));
if (avail <= 0) return { ok: false, format: "theme", reason: "header-footer-overflow" };
const attrF = font("body", 28);
const attrLh = Math.round(28 * 1.25);
const attrs = input.sayings.map((s) => wrapSmall(s.attribution, W, attrF, measure));
if (attrs.some((a) => !a)) return { ok: false, format: "theme", reason: "attribution-overflow" };
const ornF = font("body", 28);
const ornLh = 32;
const blockGap = 14;
const attrGap = 6;
const sepH = blockGap + ornLh + blockGap;
for (const size of THEME_SIZES) {
const f = font("saying", size);
const lh = Math.round(size * THEME_SAYING_LH);
const wrapped = input.sayings.map((s) => wrapQuoted(s.text, W, f, measure));
if (wrapped.some((l) => !l)) continue;
const blocksH = wrapped.reduce((a, l, i) => a + l.length * lh + attrGap + attrs[i].length * attrLh, 0);
const total = blocksH + (n - 1) * sepH;
if (total > avail) continue;
const ops = [...headerOps];
let by = boxTop + Math.round((boxH - total) / 2);
wrapped.forEach((lines, i) => {
ops.push({
t: "text", text: OPEN_QUOTE, x: m - Math.ceil(measure(OPEN_QUOTE, f)),
y: baseline(by, lh, size), font: f, color: "accent",
});
ops.push(...textOps(lines, m, by, f, lh, "ink"));
by += lines.length * lh + attrGap;
ops.push(...textOps(attrs[i], m, by, attrF, attrLh, "accent"));
by += attrs[i].length * attrLh;
if (i < n - 1) {
by += blockGap;
const ow = measure(ORNAMENT, ornF);
ops.push({ t: "text", text: ORNAMENT, x: Math.round(m + (W - ow) / 2), y: baseline(by, ornLh, 28), font: ornF, color: "gilt" });
by += ornLh + blockGap;
}
});
ops.push(...footerOps);
return { ok: true, format: "theme", fontPx: size, lines: wrapped, ops };
}
return { ok: false, format: "theme", reason: "too-long" };
}
export function layoutOgSaying(input, rawMeasure) {
const fmt = FORMATS.og;
const measure = memoMeasure(rawMeasure);
const m = fmt.margin;
const W = fmt.w - 2 * m;
const nameF = font("body", 28);
const citeF = font("body", 22);
const footF = font("body", 22);
const nameText = "— " + personWithPrefix(input.prefix, upper(input.name)) +
(input.descriptor ? " · " + input.descriptor : "");
const nameLines = wrapSmall(nameText, W, nameF, measure);
const citeLines = wrapSmall(input.citation, W, citeF, measure);
const footLines = wrapSmall([input.appName, input.link].filter(Boolean).join(" · "), W, footF, measure);
if (nameLines && citeLines && footLines) {
const nLh = Math.round(28 * BODY_LH), cLh = Math.round(22 * BODY_LH), fLh = Math.round(22 * BODY_LH);
const attrH = nameLines.length * nLh + citeLines.length * cLh + 18 + footLines.length * fLh;
const boxH = fmt.h - 2 * m - attrH - 28;
for (const size of OG_SIZES) {
const f = font("saying", size);
const lines = wrapQuoted(input.text, W, f, measure);
if (!lines) continue;
const lh = Math.round(size * SAYING_LH);
if (lines.length * lh > boxH) continue;
const top = m + Math.round((boxH - lines.length * lh) / 2);
const ops = [{
t: "text", text: OPEN_QUOTE, x: m - Math.ceil(measure(OPEN_QUOTE, f)),
y: baseline(top, lh, size), font: f, color: "accent",
}];
ops.push(...textOps(lines, m, top, f, lh, "ink"));
let y = fmt.h - m - attrH;
ops.push(...textOps(nameLines, m, y, nameF, nLh, "accent")); y += nameLines.length * nLh;
ops.push(...textOps(citeLines, m, y, citeF, cLh, "muted")); y += citeLines.length * cLh + 18;
ops.push(...textOps(footLines, m, y, footF, fLh, "gilt"));
return { ok: true, mode: "full", fontPx: size, lines, ops };
}
}
return ogTitleLayout({
kicker: "A SAYING OF THE FATHERS",
title: input.name,
titleFamily: "body",
sub: input.themeLabel ? `on ${input.themeLabel.toLocaleLowerCase("en")}` : "",
names: "",
appName: input.appName,
link: input.link,
}, measure, "fallback");
}
export function layoutOgDay(input, rawMeasure) {
return ogTitleLayout({
kicker: upper(input.themeLabel),
title: input.title,
titleFamily: "body",
sub: "",
names: (input.names || []).join("  ·  "),
appName: input.appName,
link: input.link,
}, memoMeasure(rawMeasure), "day");
}
function ogTitleLayout(p, measure, mode) {
const fmt = FORMATS.og;
const m = fmt.margin;
const W = fmt.w - 2 * m;
const kF = font("body", 30);
const subF = font("body", 34, "italic");
const namesF = font("body", 30);
const footF = font("body", 24);
const kLh = Math.round(30 * BODY_LH), subLh = Math.round(34 * BODY_LH), nLh = Math.round(30 * BODY_LH), fLh = Math.round(24 * BODY_LH);
const kicker = wrapSmall(p.kicker, W, kF, measure) || [];
const sub = wrapSmall(p.sub, W, subF, measure) || [];
const names = wrapSmall(p.names, W, namesF, measure) || [];
const foot = wrapSmall([p.appName, p.link].filter(Boolean).join(" · "), W, footF, measure) || [];
const fixedH = kicker.length * kLh + 16 + sub.length * subLh + (names.length ? 28 + names.length * nLh : 0);
const footH = foot.length * fLh;
const boxH = fmt.h - 2 * m - footH - 24;
for (let size = 72; size >= 28; size -= 2) {
const tF = font(p.titleFamily, size);
const tLh = Math.round(size * 1.18);
const title = wrapSmall(p.title, W, tF, measure);
if (!title) continue;
const total = fixedH + title.length * tLh;
if (total > boxH) continue;
const ops = [];
let y = m + Math.round((boxH - total) / 2);
ops.push(...textOps(kicker, m, y, kF, kLh, "gilt")); y += kicker.length * kLh + 16;
ops.push(...textOps(title, m, y, tF, tLh, "ink")); y += title.length * tLh;
ops.push(...textOps(sub, m, y, subF, subLh, "muted")); y += sub.length * subLh;
if (names.length) {
y += 12;
ops.push({ t: "rule", x: m, y, w: 96, h: 2, color: "gilt" });
y += 16;
ops.push(...textOps(names, m, y, namesF, nLh, "accent"));
}
ops.push({ t: "rule", x: m, y: fmt.h - m - footH - 14, w: W, h: 1, color: "gilt" });
ops.push(...textOps(foot, m, fmt.h - m - footH, footF, fLh, "gilt"));
return { ok: true, mode, fontPx: size, ops };
}
return { ok: false, mode, reason: "title-overflow" };
}
export function singleFit(input, measure) {
const mm = memoMeasure(measure);
return {
square: layoutSaying(input, "square", mm).ok,
portrait: layoutSaying(input, "portrait", mm).ok,
};
}
export function themeFit(input, measure) {
return { portrait: layoutTheme(input, measure).ok };
}
