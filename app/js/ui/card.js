// card.js: quote cards and the theme card, drawn on a canvas on the device,
// offline, with the bundled fonts (DESIGN §5.14).
//
// Public interface (DESIGN §11.9):
//   card.render(saying, format)  format "square" | "portrait"  -> Promise<Blob> (PNG)
//   card.renderTheme(day)                                        -> Promise<Blob> (PNG, portrait)
// Both reject with a CardUnavailableError when the words do not fit at 44 px;
// a card is disabled, never truncated.
// Helpers: availability(saying), themeAvailability(day), fileName(id, format),
// drawLayout(ctx, layout), canvasMeasure(ctx), ensureFonts(sources).
//
// Cards carry the Fathers' words only, with the saint, the reference, the
// translation credit, the app name and the link. Never commentary.
//
// The single-saying card has its own layout here (layoutCard), built on the
// pure wrapping helpers of cardlayout.js: legible small print (26 px and up
// on a 1080 px card), the saint in EB Garamond, the app name and the link on
// two lines, and the whole block centred on the card. The theme card and the
// OG images use cardlayout.js; drawLayout() draws all of them.

import {
  layoutTheme, themeFit, FORMATS, ORNAMENT, OPEN_QUOTE, SINGLE_SIZES, MIN_SAYING_PX,
  wrapQuoted, wrapText, paragraphs, memoMeasure, personWithPrefix,
} from "../core/cardlayout.js";
import * as share from "./share.js"; // live bindings: share.js imports this module too

// Light parchment palette. Contrast against the background (WCAG):
// ink 13.9:1, accent 8.1:1, muted 6.8:1, gilt 6.1:1 (checked in tests/js/share.test.mjs).
// The same paper, ink, oxblood and gilt as the app's Light theme (app/css/tokens.css).
export const PALETTE = Object.freeze({
  background: "#F7F1E4",
  frame: "#DCCBA6",
  ink: "#2A221C",
  accent: "#8A1F2C",
  muted: "#5E5145",
  gilt: "#74560F",
});

// The night card: the app's Dark theme (ink 13.8:1, accent 7.3:1, muted 7.1:1,
// gilt 9:1 on the background; checked in tests/js/tokens.test.mjs).
export const DARK_PALETTE = Object.freeze({
  background: "#1B1714",
  frame: "#4A3F2C",
  ink: "#EAE2D4",
  accent: "#D8968A",
  muted: "#AFA391",
  gilt: "#D8B565",
});

// Font families. The NF Card faces are loaded from the bundled files in
// app/fonts/ by ensureFonts(); the second name picks up the front end's own
// @font-face if it uses the standard family names.
export const FAMILIES = Object.freeze({
  saying: '"NF Card Garamond", "EB Garamond", Georgia, "Times New Roman", serif',
  body: '"NF Card Literata", "Literata", Georgia, "Times New Roman", serif',
});

// Bundled font files, relative to the app root (document base URL). The
// first file of each list that loads is used.
export const FONT_SOURCES = {
  saying: ["fonts/eb-garamond-400-latin.woff2", "fonts/EBGaramond-Regular.woff2"],
  body: ["fonts/literata-roman-latin.woff2", "fonts/Literata-Regular.woff2"],
  bodyItalic: ["fonts/literata-italic-400-latin.woff2", "fonts/Literata-Italic.woff2"],
};

const FACE = {
  saying: { family: "NF Card Garamond", style: "normal" },
  body: { family: "NF Card Literata", style: "normal" },
  bodyItalic: { family: "NF Card Literata", style: "italic" },
};

export class CardUnavailableError extends Error {
  constructor(format, reason) {
    super(`card ${format} unavailable: ${reason}`);
    this.name = "CardUnavailableError";
    this.format = format;
    this.reason = reason;
  }
}

let fontsPromise = null;
let fontStatus = "pending";

function fontSet() {
  if (typeof document !== "undefined" && document.fonts) return document.fonts;
  if (typeof self !== "undefined" && self.fonts) return self.fonts;
  return null;
}

function resolveUrl(path) {
  const base = typeof document !== "undefined" ? document.baseURI : (typeof location !== "undefined" ? location.href : undefined);
  return base ? new URL(path, base).href : path;
}

async function loadFirst(role, candidates) {
  const set = fontSet();
  if (!set || typeof FontFace !== "function") return false;
  for (const src of candidates) {
    try {
      const face = new FontFace(FACE[role].family, `url("${resolveUrl(src)}")`, { style: FACE[role].style, weight: "400" });
      await face.load();
      set.add(face);
      return true;
    } catch { /* try the next candidate */ }
  }
  return false;
}

/**
 * Load the bundled card fonts once. `sources` overrides FONT_SOURCES (the
 * build passes the files it found in app/fonts/). Resolves to "bundled" when
 * every face loaded, "partial" or "fallback" otherwise; cards still render
 * with the fallback serif, and the layout is measured with whatever font is
 * actually drawn, so text never overflows.
 */
export function ensureFonts(sources = FONT_SOURCES) {
  if (!fontsPromise) {
    fontsPromise = (async () => {
      const roles = ["saying", "body", "bodyItalic"];
      const results = await Promise.all(roles.map((r) => loadFirst(r, (sources && sources[r]) || [])));
      const n = results.filter(Boolean).length;
      fontStatus = n === roles.length ? "bundled" : n ? "partial" : "fallback";
      return fontStatus;
    })();
  }
  return fontsPromise;
}

export function fontsStatus() {
  return fontStatus;
}

export function cssFont(f) {
  return `${f.style === "italic" ? "italic " : ""}400 ${f.size}px ${FAMILIES[f.family] || FAMILIES.body}`;
}

/** A measure(text, font) function backed by a 2D context. */
export function canvasMeasure(ctx) {
  return (text, f) => {
    ctx.font = cssFont(f);
    return ctx.measureText(text).width;
  };
}

function makeCanvas(w, h) {
  if (typeof OffscreenCanvas === "function") {
    const c = new OffscreenCanvas(w, h);
    if (c.getContext("2d")) return c;
  }
  if (typeof document !== "undefined") {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c;
  }
  throw new Error("card: no canvas available");
}

let measureCtx = null;
function sharedMeasure() {
  if (!measureCtx) measureCtx = makeCanvas(8, 8).getContext("2d");
  return canvasMeasure(measureCtx);
}

/** Paint a layout (from cardlayout.js) on a 2D context. */
export function drawLayout(ctx, layout, size, palette = PALETTE) {
  ctx.fillStyle = palette.background;
  ctx.fillRect(0, 0, size.w, size.h);
  // A quiet inner frame, well inside the margins.
  ctx.strokeStyle = palette.frame;
  ctx.lineWidth = 2;
  ctx.strokeRect(28, 28, size.w - 56, size.h - 56);
  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  for (const op of layout.ops) {
    ctx.fillStyle = palette[op.color] || palette.ink;
    if (op.t === "rule") ctx.fillRect(op.x, op.y, op.w, op.h);
    else if (op.t === "text" && op.text === ORNAMENT) {
      // One ornament in the whole app: the hedera, from the bundled EB Garamond.
      const f = { family: "saying", size: Math.round(op.font.size * 1.25), style: "normal" };
      ctx.font = cssFont(f);
      ctx.textAlign = "center";
      ctx.fillText(HEDERA, size.w / 2, op.y + Math.round(f.size * 0.08));
      ctx.textAlign = "left";
    } else if (op.t === "text") {
      ctx.font = cssFont(op.font);
      if ("letterSpacing" in ctx) ctx.letterSpacing = op.track ? `${op.track}px` : "0px";
      // The words: straight quotes inside become curly single ones (the card adds “ ”).
      // Our small print: curly quotes and en dashes. Links stay as they are.
      const text = op.font.family === "saying" ? smartQuotes(op.text, { nested: true }) : op.text.includes("/") ? op.text : typeset(op.text);
      ctx.fillText(text, op.x, op.y);
    }
  }
}

async function toPng(canvas) {
  if (typeof canvas.convertToBlob === "function") return canvas.convertToBlob({ type: "image/png" });
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("card: PNG encoding failed"))), "image/png"));
}

async function paint(layout, fmt, palette = PALETTE) {
  const canvas = makeCanvas(fmt.w, fmt.h);
  drawLayout(canvas.getContext("2d"), layout, fmt, palette);
  return toPng(canvas);
}

// ---------------------------------------------------------------------------
// Typography for the card text
// ---------------------------------------------------------------------------

const HEDERA = "❧";

/**
 * Curly quotes for straight ones. Inside the Fathers' words (which the card
 * already wraps in “ ”), double quotes become single ones, as in print.
 * Only the quotation marks change; no word is touched.
 */
export function smartQuotes(text, { nested = false } = {}) {
  const open = nested ? "‘" : "“", close = nested ? "’" : "”";
  return String(text)
    .replace(/(^|[\s([{\u2014\u2013-])"/g, `$1${open}`)
    .replace(/"/g, close)
    .replace(/(^|[\s([{\u2014\u2013-])'/g, "$1‘")
    .replace(/'/g, "’");
}

/** Our own small print: curly quotes and en dashes in number ranges. */
export function typeset(text) {
  return smartQuotes(String(text).replace(/(\d)(st|nd|rd|th)?-(?=\d)/g, "$1$2–"));
}

// ---------------------------------------------------------------------------
// The single-saying card (square 1080x1080, portrait 1080x1350)
// ---------------------------------------------------------------------------

const CARD = Object.freeze({
  sizes: { square: SINGLE_SIZES, portrait: Object.freeze([72, 70, 68, 66, ...SINGLE_SIZES]) },
  lh: 1.34, // the Fathers' words
  smallLh: 1.32, // attribution and footer lines
  name: 38, // EB Garamond, accent
  prefix: 30, // Literata italic
  cite: 28, // Literata
  credit: 26, // Literata: the short translator line ("tr. Ward")
  app: 30, // EB Garamond, gilt
  link: [26, 24, 22], // Literata, gilt: the largest size at which the link fits on one line
  gap: 56, // between the words and the attribution
});

const cardFont = (family, size, style = "normal") => ({ family, size, style });
const baselineIn = (top, lh, size) => Math.round(top + lh / 2 + size * 0.34);

// Wrap our own small print; a widow is acceptable there, a broken word is not.
function wrapSmall(text, width, f, measure) {
  if (!text) return [];
  const clean = wrapText(text, width, f, measure);
  if (clean) return clean;
  const out = [];
  for (const words of paragraphs(text)) {
    let cur = [];
    for (const w of words) {
      if (measure(w, f) > width) return null;
      const cand = cur.length ? `${cur.join(" ")} ${w}` : w;
      if (cur.length && measure(cand, f) > width) { out.push(cur.join(" ")); cur = [w]; } else cur.push(w);
    }
    out.push(cur.join(" "));
  }
  return out;
}

// Split wrapped reference lines into roman and italic runs: the work title is
// italic. Lines are wrapped in roman, which is wider than Literata italic, so
// a run never overflows. Returns lines of runs [{ text, f, x }].
function citeRuns(lines, title, f, measure) {
  const full = lines.join(" ");
  const at = title ? full.indexOf(title) : -1;
  const it = { ...f, style: "italic" };
  let offset = 0;
  return lines.map((line) => {
    const cuts = at < 0 ? [] : [at - offset, at + title.length - offset].map((c) => Math.max(0, Math.min(line.length, c)));
    offset += line.length + 1;
    const pieces = cuts.length ? [[line.slice(0, cuts[0]), f], [line.slice(cuts[0], cuts[1]), it], [line.slice(cuts[1]), f]] : [[line, f]];
    let x = 0;
    return pieces.filter(([t]) => t).map(([text, font]) => { const r = { text, f: font, x }; x += measure(text, font); return r; });
  });
}

function attribution(input, width, measure) {
  const parts = [];
  const add = (text, f, color, after = 0) => {
    const lines = wrapSmall(text, width, f, measure);
    if (lines === null) return false;
    if (lines.length) parts.push({ lines, f, color, lh: Math.round(f.size * CARD.smallLh), after });
    return true;
  };
  const prefixed = /\b(to|by)$/i.test(String(input.prefix || "").trim());
  if (prefixed && !add(input.prefix, cardFont("body", CARD.prefix, "italic"), "muted", 2)) return null;
  const who = prefixed ? input.name : personWithPrefix(input.prefix, input.name);
  if (!add(who + (input.descriptor ? ` · ${input.descriptor}` : ""), cardFont("saying", CARD.name), "accent", 6)) return null;
  // Line 1, the reference, with the work title in italic; line 2, the translator.
  const citeF = cardFont("body", CARD.cite);
  const cite = wrapSmall(input.citation, width, citeF, measure);
  if (cite === null) return null;
  if (cite.length) parts.push({ rich: citeRuns(cite, input.citationTitle, citeF, measure), f: citeF, color: "muted", lh: Math.round(CARD.cite * CARD.smallLh), after: 0 });
  if (!add(input.credit, cardFont("body", CARD.credit), "muted")) return null;
  // The app name and the link on two lines: no separator to strand at a line start.
  const appF = cardFont("saying", CARD.app);
  let linkF = null;
  for (const size of CARD.link) {
    const f = cardFont("body", size);
    if (!input.link || measure(input.link, f) <= width) { linkF = f; break; }
  }
  if (!linkF) return null;
  const foot = [{ text: input.appName, f: appF }, { text: input.link, f: linkF }].filter((x) => x.text);
  const ruleH = 2, ruleGap = 30, footGap = 28;
  const body = parts.reduce((a, p) => a + (p.rich || p.lines).length * p.lh + p.after, 0);
  const footH = foot.reduce((a, x) => a + Math.round(x.f.size * CARD.smallLh), 0);
  return {
    height: ruleH + ruleGap + body + footGap + footH,
    place(x, top) {
      const ops = [{ t: "rule", x, y: top, w: 96, h: ruleH, color: "gilt" }];
      let y = top + ruleH + ruleGap;
      for (const p of parts) {
        if (p.rich) {
          p.rich.forEach((line, i) => {
            for (const run of line) ops.push({ t: "text", text: run.text, x: x + run.x, y: baselineIn(y + i * p.lh, p.lh, p.f.size), font: run.f, color: p.color });
          });
          y += p.rich.length * p.lh + p.after;
          continue;
        }
        p.lines.forEach((text, i) => ops.push({ t: "text", text, x, y: baselineIn(y + i * p.lh, p.lh, p.f.size), font: p.f, color: p.color }));
        y += p.lines.length * p.lh + p.after;
      }
      y += footGap;
      for (const { text, f } of foot) {
        const lh = Math.round(f.size * CARD.smallLh);
        ops.push({ t: "text", text, x, y: baselineIn(y, lh, f.size), font: f, color: "gilt" });
        y += lh;
      }
      return ops;
    },
  };
}

/**
 * Lay out a single-saying card. The words are never truncated or altered
 * (only straight quotation marks become curly ones); if they do not fit at
 * 44 px the format is reported as not fitting. The words and the attribution
 * are centred together on the card.
 * Returns { ok, format, fontPx, lines, ops } or { ok: false, format, reason }.
 */
export function layoutCard(rawInput, format, rawMeasure) {
  const fmt = FORMATS[format];
  if (!fmt || !fmt.textBox) throw new Error(`card: unknown format ${format}`);
  const measure = memoMeasure(rawMeasure);
  const input = {
    ...rawInput,
    text: smartQuotes(rawInput.text, { nested: true }),
    prefix: rawInput.prefix ? typeset(rawInput.prefix) : rawInput.prefix,
    citation: typeset(rawInput.citation || ""),
    citationTitle: rawInput.citationTitle ? typeset(rawInput.citationTitle) : "",
    credit: typeset(rawInput.credit || ""),
    descriptor: rawInput.descriptor ? typeset(rawInput.descriptor) : rawInput.descriptor,
  };
  const m = fmt.margin;
  const innerW = fmt.w - 2 * m, innerH = fmt.h - 2 * m;
  const attr = attribution(input, innerW, measure);
  if (!attr) return { ok: false, format, reason: "attribution-overflow" };
  const boxH = Math.min(fmt.textBox.h, innerH - attr.height - CARD.gap);
  if (boxH <= 0) return { ok: false, format, reason: "attribution-overflow" };
  for (const size of CARD.sizes[format]) {
    if (size < MIN_SAYING_PX) break;
    const f = cardFont("saying", size);
    const lines = wrapQuoted(input.text, fmt.textBox.w, f, measure);
    if (!lines) continue;
    const lh = Math.round(size * CARD.lh);
    const textH = lines.length * lh;
    if (textH > boxH) continue;
    const top = m + Math.round((innerH - (textH + CARD.gap + attr.height)) / 2);
    const ops = [{ t: "text", text: OPEN_QUOTE, x: m - Math.ceil(measure(OPEN_QUOTE, f)), y: baselineIn(top, lh, size), font: f, color: "accent" }];
    lines.forEach((text, i) => ops.push({ t: "text", text, x: m, y: baselineIn(top + i * lh, lh, size), font: f, color: "ink" }));
    ops.push(...attr.place(m, top + textH + CARD.gap));
    return { ok: true, format, fontPx: size, lines, ops };
  }
  return { ok: false, format, reason: "too-long" };
}

// The card input plus the part of the reference to set in italic: LOGIC's
// citationTitle(s) when it exists ("Philokalia" in a Philokalia reference),
// otherwise the work's short title.
export function richInput(saying) {
  const input = share.cardInput(saying);
  let title = "";
  try { title = (typeof share.citationTitle === "function" ? share.citationTitle(saying) : share.workTitle(saying)) || ""; } catch { title = ""; }
  return { ...input, citationTitle: title && String(input.citation || "").includes(title) ? title : "" };
}

function cardFit(input, measure) {
  const mm = memoMeasure(measure);
  return { square: layoutCard(input, "square", mm).ok, portrait: layoutCard(input, "portrait", mm).ok };
}

/**
 * Render a single-saying card. Resolves to a PNG Blob.
 * options.theme: "light" (parchment, the default) or "dark" (the night card).
 */
export async function render(saying, format = "square", { theme = "light" } = {}) {
  if (format !== "square" && format !== "portrait") throw new Error(`card: unknown format ${format}`);
  await ensureFonts();
  const layout = layoutCard(richInput(saying), format, sharedMeasure());
  if (!layout.ok) throw new CardUnavailableError(format, layout.reason);
  return paint(layout, FORMATS[format], theme === "dark" ? DARK_PALETTE : PALETTE);
}

/** Render the theme card (portrait, all the day's sayings). Resolves to a PNG Blob. */
export async function renderTheme(day) {
  await ensureFonts();
  const layout = layoutTheme(share.themeCardInput(day), sharedMeasure());
  if (!layout.ok) throw new CardUnavailableError("theme", layout.reason);
  return paint(layout, FORMATS.theme);
}

/**
 * Which single-card formats fit. Uses the build's precheck result (`card`)
 * when present; otherwise measures now.
 */
export function availability(saying) {
  if (saying.card && typeof saying.card === "object") {
    return { square: !!saying.card.square, portrait: !!saying.card.portrait };
  }
  return cardFit(richInput(saying), sharedMeasure());
}

/** Whether the theme card fits. Uses the build's `theme_card` when present. */
export function themeAvailability(day) {
  if (day.theme_card && typeof day.theme_card === "object") return { portrait: !!day.theme_card.portrait };
  return themeFit(share.themeCardInput(day), sharedMeasure());
}

/** neptic-fathers-<id>-<square|portrait|theme>.png */
export function fileName(id, format) {
  return `neptic-fathers-${id}-${format}.png`;
}
