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

import { layoutSaying, layoutTheme, singleFit, themeFit, FORMATS } from "../core/cardlayout.js";
import { cardInput, themeCardInput } from "./share.js";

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
    else if (op.t === "text") {
      ctx.font = cssFont(op.font);
      ctx.fillText(op.text, op.x, op.y);
    }
  }
}

async function toPng(canvas) {
  if (typeof canvas.convertToBlob === "function") return canvas.convertToBlob({ type: "image/png" });
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("card: PNG encoding failed"))), "image/png"));
}

async function paint(layout, fmt) {
  const canvas = makeCanvas(fmt.w, fmt.h);
  drawLayout(canvas.getContext("2d"), layout, fmt);
  return toPng(canvas);
}

/** Render a single-saying card. Resolves to a PNG Blob. */
export async function render(saying, format = "square") {
  if (format !== "square" && format !== "portrait") throw new Error(`card: unknown format ${format}`);
  await ensureFonts();
  const layout = layoutSaying(cardInput(saying), format, sharedMeasure());
  if (!layout.ok) throw new CardUnavailableError(format, layout.reason);
  return paint(layout, FORMATS[format]);
}

/** Render the theme card (portrait, all three sayings). Resolves to a PNG Blob. */
export async function renderTheme(day) {
  await ensureFonts();
  const layout = layoutTheme(themeCardInput(day), sharedMeasure());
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
  return singleFit(cardInput(saying), sharedMeasure());
}

/** Whether the theme card fits. Uses the build's `theme_card` when present. */
export function themeAvailability(day) {
  if (day.theme_card && typeof day.theme_card === "object") return { portrait: !!day.theme_card.portrait };
  return themeFit(themeCardInput(day), sharedMeasure());
}

/** neptic-fathers-<id>-<square|portrait|theme>.png */
export function fileName(id, format) {
  return `neptic-fathers-${id}-${format}.png`;
}
