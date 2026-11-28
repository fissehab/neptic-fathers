// share.js: share payloads, display citations and the tap-safe share sheet
// (DESIGN §5.13, §5.14; 02_ui_ux §6).
//
// Public interface (DESIGN §11.9):
//   share.configure(registries)   once at boot, with the compiled content
//   share.prepare(item)           build (and cache) the payload at render time
//   share.open(item)              open the share sheet for a day or a saying
// item: { kind: "day" | "saying", id } or { kind, record } (a day or saying record).
//
// The pure functions below (citation, payloads, card inputs) have no DOM use
// at module load, so they run in node tests and in the build's Chromium
// precheck. tools/og_images.py has a Python twin of the citation rules; a
// parity test keeps the two in step.

import * as card from "./card.js";
import { personWithPrefix } from "../core/cardlayout.js";

export const APP_NAME = "The Neptic Fathers";
export const DEFAULT_BASE_URL = "https://fissehab.github.io/neptic-fathers/";
// Short-excerpt rule (DESIGN §3.2): no saying over 120 words is ever shared,
// a day shares its three sayings only, never the meditation or context.
export const MAX_SHARED_SAYING_WORDS = 120;
export const MAX_DAY_SAYINGS = 3;
export const THEME_CARD_DISABLED_TEXT =
  "These sayings are too long for one card. Share each saying’s card instead.";

const ROMAN = ["I", "II", "III"];

// ---------------------------------------------------------------------------
// Registries
// ---------------------------------------------------------------------------

const reg = {
  saints: new Map(), works: new Map(), translations: new Map(), themes: new Map(),
  sayings: new Map(), days: new Map(), baseUrl: DEFAULT_BASE_URL,
};

function toMap(v) {
  if (!v) return new Map();
  if (v instanceof Map) return v;
  if (Array.isArray(v)) return new Map(v.filter((r) => r && r.id).map((r) => [r.id, r]));
  return new Map(Object.entries(v));
}

/**
 * Register the content the share and card code resolves against. Each value
 * may be an array of records with `id`, an object keyed by id, or a Map.
 * { saints, works, translations, themes, sayings, days, baseUrl }
 */
export function configure(r = {}) {
  for (const k of ["saints", "works", "translations", "themes", "sayings", "days"]) {
    if (r[k] !== undefined) reg[k] = toMap(r[k]);
  }
  if (r.baseUrl) reg.baseUrl = r.baseUrl.endsWith("/") ? r.baseUrl : r.baseUrl + "/";
  payloadCache.clear();
}

export function baseUrl() {
  return reg.baseUrl;
}

function get(map, id) {
  if (!id) return null;
  if (typeof id === "object") return id;
  return reg[map].get(id) || null;
}

// ---------------------------------------------------------------------------
// Pure text helpers
// ---------------------------------------------------------------------------

export function wordCount(text) {
  const t = String(text || "").trim();
  return t ? t.split(/\s+/).length : 0;
}

export function sayingText(s) {
  return String((s && s.excerpt && s.excerpt.text) || (s && s.text) || "").trim();
}

/** The person whose name is shown: the speaker when a host recounts, else the saint. */
export function displayPerson(s) {
  return get("saints", s.speaker) || get("saints", s.saint) || null;
}

export function displayName(s) {
  const p = displayPerson(s);
  if (p && p.name_line) return p.name_line;
  return s.saint_name || String(s.speaker || s.saint || "");
}

export function attributionPrefix(s) {
  const p = displayPerson(s);
  return (p && p.attribution_prefix) || null;
}

export function shortDescriptor(s) {
  const p = displayPerson(s);
  return (p && (p.descriptor_short || p.era)) || null;
}

export function workTitle(s) {
  const w = get("works", s.work);
  return (w && (w.short_title || w.title || w.name)) || s.work_title || String(s.work || "");
}

/** Page text for a citation, following DESIGN §2.2 and §3.1. */
export function pageText(s) {
  const page = (s.excerpt && s.excerpt.page) || {};
  const ref = s.ref || {};
  const scheme = page.scheme || "printed";
  const num = page.printed != null ? page.printed : page.pdf;
  if (num == null) return "";
  const end = page.printed_end != null && page.printed_end !== page.printed ? page.printed_end : null;
  const range = end != null && scheme !== "pdf-edition" ? `pp. ${num}–${end}` : `p. ${num}`;
  switch (scheme) {
    case "pdf-edition": return `p. ${page.pdf != null ? page.pdf : num} of this edition`;
    case "ccel": return `${range} (CCEL edition)`;
    case "mason": return `${range} (Mason)`;
    default: return ref.volume ? `vol. ${ref.volume}, ${range}` : range;
  }
}

/** "Work, Reference, page" — the display citation (no saint name). */
export function citation(s) {
  if (s.citation) return s.citation;
  const ref = s.ref || {};
  const scheme = ((s.excerpt && s.excerpt.page) || {}).scheme;
  const page = pageText(s);
  const head = [workTitle(s), ref.label].filter(Boolean).join(", ");
  if (!page) return head;
  return scheme === "pdf-edition" && ref.label ? `${head} · ${page}` : `${head}, ${page}`;
}

function translationRecord(s) {
  return get("translations", s.translation);
}

/** Full credit line: "Translation: …". */
export function translationCredit(s) {
  const t = translationRecord(s);
  if (!t) return s.translation_credit ? `Translation: ${s.translation_credit}` : "";
  if (t.credit) return t.credit.startsWith("Translation") ? t.credit : `Translation: ${t.credit}`;
  const who = t.translator || t.publisher || "";
  const pub = [t.publisher && t.translator ? t.publisher : null, t.year].filter(Boolean).join(", ");
  return `Translation: ${who}${pub ? ` (${pub})` : ""}`;
}

/** Short credit for one-line use: "B. Ward (1975)". */
export function shortCredit(s) {
  const t = translationRecord(s);
  if (!t) return s.translation_credit || "";
  if (t.short_credit) return t.short_credit;
  const who = t.translator || t.publisher || "";
  return t.year ? `${who} (${t.year})` : who;
}

export function sayingUrl(id) {
  return `${reg.baseUrl}s/${id}/`;
}

export function dayUrl(id) {
  return `${reg.baseUrl}d/${id}/`;
}

/** The link as printed on cards: no scheme. */
export function printedLink(url) {
  return String(url).replace(/^https?:\/\//, "");
}

export function themeLabel(themeId) {
  const t = get("themes", themeId);
  return (t && t.label) || String(themeId || "");
}

/** The day a saying belongs to: the build's `day` back-link, else the first published day listing it. */
export function dayOf(s) {
  if (s.day) {
    return get("days", typeof s.day === "object" ? s.day.id : s.day) || (typeof s.day === "object" ? s.day : null);
  }
  for (const d of reg.days.values()) {
    if ((d.status || "published") !== "published") continue;
    if ((d.sayings || []).some((x) => (typeof x === "string" ? x : x.id) === s.id)) return d;
  }
  return null;
}

/** The theme a saying is shared under: its day's primary theme, else its first theme. */
export function sayingThemeLabel(s) {
  const d = dayOf(s);
  if (d && d.theme) return themeLabel(d.theme);
  return themeLabel((s.themes && s.themes[0]) || null);
}

/** Resolve a day's three saying records, in order. */
export function daySayings(day) {
  if (Array.isArray(day.sayingRecords)) return day.sayingRecords;
  return (day.sayings || []).map((ref) => {
    const id = typeof ref === "string" ? ref : ref.id;
    const rec = (typeof ref === "object" && ref.excerpt) ? ref : get("sayings", id);
    if (!rec) throw new Error(`share: saying ${id} of day ${day.id} is not registered`);
    return rec;
  });
}

function attributionLine(s, withPage) {
  const who = personWithPrefix(attributionPrefix(s), displayName(s));
  return `— ${who}, ${withPage ? citation(s) : citationNoPage(s)}`;
}

function citationNoPage(s) {
  const ref = s.ref || {};
  return [workTitle(s), ref.label].filter(Boolean).join(", ");
}

// ---------------------------------------------------------------------------
// Payloads (text share, copy)
// ---------------------------------------------------------------------------

function isShareable(s) {
  return s && s.status !== "withdrawn" && wordCount(sayingText(s)) > 0 &&
    wordCount(sayingText(s)) <= MAX_SHARED_SAYING_WORDS;
}

/** { kind, id, title, text, url } for one saying. */
export function sayingPayload(s) {
  const url = sayingUrl(s.id);
  const lines = [];
  if (isShareable(s)) lines.push(`“${sayingText(s)}”`);
  lines.push(attributionLine(s, true));
  const credit = translationCredit(s);
  if (credit) lines.push(credit);
  lines.push(`${APP_NAME} · ${url}`);
  return {
    kind: "saying", id: s.id, url,
    title: `${displayName(s)} on ${sayingThemeLabel(s).toLocaleLowerCase("en")}`,
    text: lines.join("\n"),
  };
}

/** { kind, id, title, text, url } for a day: theme, title, the three sayings, the link. Never the meditation. */
export function dayPayload(day) {
  const url = dayUrl(day.id);
  const recs = daySayings(day).slice(0, MAX_DAY_SAYINGS);
  const head = `${themeLabel(day.theme)}: ${day.title}`;
  const lines = [head];
  for (const s of recs) {
    const credit = shortCredit(s);
    const attr = `${attributionLine(s, true)}${credit ? ` (tr. ${credit})` : ""}`;
    lines.push(isShareable(s) ? `“${sayingText(s)}” ${attr}` : attr.replace(/^— /, ""));
  }
  lines.push(`${APP_NAME} · ${url}`);
  return { kind: "day", id: day.id, url, title: head, text: lines.join("\n") };
}

function resolveItem(item) {
  if (!item || (item.kind !== "day" && item.kind !== "saying")) {
    throw new Error("share: item must be { kind: 'day' | 'saying', id | record }");
  }
  const record = item.record || get(item.kind === "day" ? "days" : "sayings", item.id);
  if (!record) throw new Error(`share: unknown ${item.kind} ${item.id}`);
  return record;
}

const payloadCache = new Map();

/** Build and cache the payload for an item. Call at render time so the tap needs no work. */
export function prepare(item) {
  const record = resolveItem(item);
  const key = `${item.kind}:${record.id}`;
  let p = payloadCache.get(key);
  if (!p) {
    p = item.kind === "day" ? dayPayload(record) : sayingPayload(record);
    p.record = record;
    payloadCache.set(key, p);
  }
  return p;
}

export function facebookUrl(url) {
  return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
}

// ---------------------------------------------------------------------------
// Card inputs (consumed by cardlayout via card.js, and by the OG renderer)
// ---------------------------------------------------------------------------

export function cardInput(s) {
  return {
    text: sayingText(s),
    name: displayName(s),
    descriptor: shortDescriptor(s),
    prefix: attributionPrefix(s),
    citation: citation(s),
    credit: translationCredit(s),
    appName: APP_NAME,
    link: printedLink(sayingUrl(s.id)),
  };
}

export function themeCardInput(day) {
  const recs = daySayings(day);
  const pages = recs.map((s, i) => `${ROMAN[i]} ${pageText(s)}`).filter((p) => p.trim().length > 4);
  const credits = [];
  for (const s of recs) {
    const c = shortCredit(s);
    if (c && !credits.includes(c)) credits.push(c);
  }
  return {
    themeLabel: themeLabel(day.theme),
    title: day.title,
    sayings: recs.map((s) => ({ text: sayingText(s), attribution: attributionLine(s, false) })),
    pages: pages.length ? `Pages: ${pages.join(" · ")}` : "",
    credits: credits.length ? `Translations: ${credits.join("; ")}` : "",
    appName: APP_NAME,
    link: printedLink(dayUrl(day.id)),
  };
}

export function ogSayingInput(s) {
  return { ...cardInput(s), themeLabel: sayingThemeLabel(s) };
}

export function ogDayInput(day) {
  return {
    themeLabel: themeLabel(day.theme),
    title: day.title,
    names: daySayings(day).map(displayName),
    appName: APP_NAME,
    link: printedLink(dayUrl(day.id)),
  };
}

// ---------------------------------------------------------------------------
// The share sheet (DOM). Nothing below runs at module load.
// ---------------------------------------------------------------------------

function isAbort(err) {
  return err && (err.name === "AbortError" || err.name === "NotAllowedError" && /cancel/i.test(err.message || ""));
}

function ignoreAbort(err) {
  if (!isAbort(err)) announce("Sharing did not complete.");
}

function announce(message) {
  if (typeof document === "undefined") return;
  const live = document.querySelector("[data-live]") || document.querySelector("[aria-live]");
  if (live) {
    live.textContent = "";
    // A fresh text node makes screen readers repeat identical messages.
    setTimeout(() => { live.textContent = message; }, 30);
  }
  document.dispatchEvent(new CustomEvent("nf:announce", { detail: { message } }));
}

export async function copyText(text) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* fall through to the legacy path */ }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.className = "nf-offscreen";
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { ok = false; }
  ta.remove();
  return ok;
}

function download(file) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function idle(fn) {
  if (typeof requestIdleCallback === "function") requestIdleCallback(fn, { timeout: 600 });
  else setTimeout(fn, 1);
}

function el(tag, attrs = {}, text) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === "className") n.className = v;
    else n.setAttribute(k, v === true ? "" : v);
  }
  if (text != null) n.textContent = text;
  return n;
}

let openSheet = null;

/**
 * Open the share sheet for a day or a saying.
 * Every button handler is synchronous up to navigator.share(): the payload is
 * prepared now, and card blobs are rendered in an idle callback while the
 * sheet is open; image buttons stay disabled until their blob is ready.
 * Returns { payload, close, ready } where `ready` resolves once all cards are rendered.
 */
export function open(item) {
  const payload = prepare(item);
  if (openSheet) openSheet.close();

  const dialog = el("dialog", { className: "nf-share-sheet", "aria-labelledby": "nf-share-title" });
  const title = el("h2", { id: "nf-share-title", className: "nf-share-title" },
    item.kind === "day" ? "Share this day" : `Share ${displayName(payload.record)}’s saying`);
  const list = el("div", { className: "nf-share-actions", role: "group" });
  const status = el("p", { className: "nf-share-note", "aria-live": "polite" });
  const closeBtn = el("button", { type: "button", className: "nf-share-close", "data-action": "close" }, "Close");
  dialog.append(title, list, status, closeBtn);

  const files = new Map(); // format -> File
  const button = (action, label, extra = {}) => {
    const b = el("button", { type: "button", className: "nf-share-action", "data-action": action, ...extra }, label);
    list.appendChild(b);
    return b;
  };

  const canNativeShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  if (canNativeShare) button("share", "Share…");
  button("copy-link", "Copy link");
  button("copy-text", item.kind === "day" ? "Copy day" : "Copy saying");

  const formats = [];
  if (item.kind === "saying") {
    const avail = card.availability(payload.record);
    for (const f of ["square", "portrait"]) {
      if (!avail[f]) continue;
      formats.push(f);
      button(`image-${f}`, `Save as image (${f})`, { disabled: true, "aria-describedby": "nf-share-prep" });
    }
    if (!formats.length) list.appendChild(el("p", { className: "nf-share-note" },
      "This saying is too long for an image card. Share the link or the text instead."));
  } else {
    const avail = card.themeAvailability(payload.record);
    if (avail.portrait) {
      formats.push("theme");
      button("image-theme", "Save theme card", { disabled: true, "aria-describedby": "nf-share-prep" });
    } else {
      button("image-theme", "Save theme card", { disabled: true, "aria-describedby": "nf-share-theme-off" });
      list.appendChild(el("p", { id: "nf-share-theme-off", className: "nf-share-note" }, THEME_CARD_DISABLED_TEXT));
    }
  }
  if (formats.length) list.appendChild(el("p", { id: "nf-share-prep", className: "nf-share-note" }, "Preparing image…"));

  const fb = el("a", {
    className: "nf-share-action", href: facebookUrl(payload.url), target: "_blank", rel: "noopener noreferrer",
  }, "Facebook");
  list.appendChild(fb);

  function onClick(ev) {
    const b = ev.target.closest("[data-action]");
    if (!b || b.disabled) return;
    const action = b.getAttribute("data-action");
    if (action === "close") return close();
    if (action === "share") {
      // Synchronous: no await between the tap and navigator.share().
      navigator.share({ title: payload.title, text: payload.text, url: payload.url }).catch(ignoreAbort);
      return;
    }
    if (action === "copy-link") {
      copyText(payload.url).then((ok) => announce(ok ? "Link copied" : "Could not copy the link"));
      return;
    }
    if (action === "copy-text") {
      copyText(payload.text).then((ok) => announce(ok
        ? (item.kind === "day" ? "Day copied with attribution" : "Saying copied with attribution")
        : "Could not copy the text"));
      return;
    }
    if (action.startsWith("image-")) {
      const file = files.get(action.slice(6));
      if (!file) return;
      if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: payload.title, text: payload.text }).catch(ignoreAbort);
      } else {
        download(file);
        announce("Image saved");
      }
    }
  }

  dialog.addEventListener("click", onClick);
  dialog.addEventListener("close", () => cleanup());
  document.body.appendChild(dialog);
  if (typeof dialog.showModal === "function") dialog.showModal();
  else dialog.setAttribute("open", "");

  let closed = false;
  function cleanup() {
    if (closed) return;
    closed = true;
    dialog.removeEventListener("click", onClick);
    dialog.remove();
    if (openSheet && openSheet.dialog === dialog) openSheet = null;
  }
  function close() {
    if (dialog.open && typeof dialog.close === "function") dialog.close();
    cleanup();
  }

  const ready = new Promise((resolve) => {
    if (!formats.length) return resolve();
    idle(async () => {
      for (const f of formats) {
        if (closed) break;
        try {
          const blob = f === "theme" ? await card.renderTheme(payload.record) : await card.render(payload.record, f);
          const file = new File([blob], card.fileName(payload.record.id, f), { type: "image/png" });
          files.set(f, file);
          const b = list.querySelector(`[data-action="image-${f}"]`);
          if (b) b.disabled = false;
        } catch (err) {
          const b = list.querySelector(`[data-action="image-${f}"]`);
          if (b) b.remove();
          status.textContent = "An image could not be prepared on this device.";
        }
      }
      const prep = list.querySelector("#nf-share-prep");
      if (prep) prep.remove();
      resolve();
    });
  });

  openSheet = { dialog, close };
  return { payload, close, ready };
}
