// Shared building blocks: a saying (figure + blockquote + figcaption, DESIGN
// §2.4 signal 5), its per-saying controls, the day-level save and share
// buttons, and the one-line day row used in lists.

import { h, icon, sheet, toast } from "./dom.js";
import { credit, translationCredit, possessive, sayingSnapshot, dashRanges } from "./format.js";
import { services, audio } from "./services.js";
import * as favorites from "../store/favorites.js";
import * as settings from "../store/settings.js";
import { markThemeWords, themeWordsFor } from "./themewords.js";

// The app context, set once by app.js: {store, router, href(name, params, query)}.
export const ctx = { store: null, router: null };
export function href(name, params, query) { return ctx.router.href(name, params, query); }

// ------------------------------------------------------------ sharing

export function prepareShare(item) {
  if (services.share && typeof services.share.prepare === "function") {
    try { services.share.prepare(item); } catch { /* payload is rebuilt on open */ }
  }
}

// Called synchronously in the tap handler (share.js keeps navigator.share() tap-safe).
export function openShare(item) {
  if (services.share) {
    services.share.open(item);
    return;
  }
  // Minimal fallback while the sharing module is unavailable: copy the link.
  const url = new URL(item.kind === "day" ? href("day", { id: item.id }) : href("saying", { id: item.id }), document.baseURI).href;
  if (navigator.share) navigator.share({ url }).catch(() => {});
  else if (navigator.clipboard) navigator.clipboard.writeText(url).then(() => toast("Link copied"), () => toast(url));
}

export async function saveImage(saying) {
  if (!services.card) return;
  const avail = typeof services.card.availability === "function" ? services.card.availability(saying) : (saying.card || {});
  const format = avail.square ? "square" : avail.portrait ? "portrait" : null;
  if (!format) return;
  // The share sheet renders the card blobs while it is open, then shares or downloads them.
  openShare({ kind: "saying", id: saying.id });
}

export function cardAvailable(saying) {
  if (!services.card) return false;
  try {
    const a = typeof services.card.availability === "function" ? services.card.availability(saying) : (saying.card || {});
    return Boolean(a && (a.square || a.portrait));
  } catch { return false; }
}

export function themeCardAvailable(day) {
  if (!services.card) return false;
  try {
    const a = typeof services.card.themeAvailability === "function" ? services.card.themeAvailability(day) : (day.theme_card || {});
    return Boolean(a && a.portrait);
  } catch { return false; }
}

// ------------------------------------------------------------ favorites

export function favButton({ kind, id, snapshot, label, className = "icon-btn", text = null }) {
  const b = h("button", { type: "button", class: className, "aria-pressed": "false", "aria-label": label, title: label },
    icon("heart"), text ? h("span", { class: "btn-label" }, text) : null);
  favorites.has(kind, id).then((on) => b.setAttribute("aria-pressed", String(on))).catch(() => {});
  b.addEventListener("click", async () => {
    try {
      const on = await favorites.toggle(kind, id, snapshot);
      b.setAttribute("aria-pressed", String(on));
      toast(on ? (kind === "day" ? "Day saved" : "Saying saved") : "Removed from favorites");
    } catch {
      toast("This device could not save it. Storage may be blocked in this browser.");
    }
  });
  return b;
}

// ------------------------------------------------------------ a saying

// The heading: role label (muted), attribution prefix, saint name, descriptor.
export function sayingHeading(saying, { level = "h2", position = null, role = null, feast = false, link = true, id = null } = {}) {
  const store = ctx.store;
  const p = store.person(saying);
  const c = credit(store, saying);
  const name = c.name;
  const prefix = c.prefix;
  const r = role && ROLE_TEXT[role];
  const spoken = [];
  if (position) spoken.push(`Saying ${position} of 3${r ? `, ${r.spoken}` : ""}${feast ? ", on his feast" : ""}: `);
  const head = h(level, { class: "saying-head", id });
  if (spoken.length) head.append(h("span", { class: "sr-only" }, spoken.join("")));
  if (position && r) {
    head.append(h("span", { class: "role", "aria-hidden": "true" }, `${r.numeral} · ${r.label}${feast ? " · on his feast" : ""}`));
  }
  if (prefix) head.append(h("span", { class: "prefix" }, prefix));
  const nameEl = h("span", { class: "saint-name" });
  if (link && p) nameEl.append(h("a", { href: href("saint", { id: p.id }) }, name));
  else nameEl.append(name);
  head.append(nameEl);
  const longDesc = c.descriptor;
  const shortDesc = c.descriptorShort || c.descriptor;
  if (longDesc || shortDesc) {
    if (longDesc) head.append(h("span", { class: "desc desc-long" }, h("span", { class: "sr-only" }, ", "), dashRanges(longDesc)));
    if (shortDesc) head.append(h("span", { class: `desc desc-short${longDesc ? "" : " desc-only"}` }, h("span", { class: "sr-only" }, ", "), dashRanges(shortDesc)));
  }
  return head;
}

const ROLE_TEXT = {
  core: { numeral: "I", label: "The teaching", spoken: "the teaching" },
  deepening: { numeral: "II", label: "Going deeper", spoken: "going deeper" },
  application: { numeral: "III", label: "In practice", spoken: "in practice" },
};

// <figure><blockquote cite><p>…</p></blockquote><figcaption>…</figcaption></figure>
// With `units` (speechtext display units for this block) the words are
// rendered as <span data-block data-seg> for Listen highlighting.
// themeWords: the day's theme word forms, highlighted in the saying's words only
// (themewords.js) when the "Highlight the day's theme" setting is on.
export function sayingFigure(saying, { block = null, units = null, themeWords = null } = {}) {
  const store = ctx.store;
  const quote = h("blockquote", { class: "saying-text", cite: href("saying", { id: saying.id }) });
  if (block) quote.dataset.block = block;
  const text = (saying.excerpt && saying.excerpt.text) || "";
  if (units && units.length && audio.listen) {
    audio.listen.renderBlock(quote, block, units);
    if (!quote.querySelector("p")) {
      const p = h("p");
      while (quote.firstChild) p.append(quote.firstChild);
      quote.append(p);
    }
  } else {
    for (const para of text.split(/\n\s*\n/)) quote.append(h("p", null, para.trim()));
  }
  if (themeWords && themeWords.length && settings.get("highlightTheme")) markThemeWords(quote, themeWords);
  const cap = h("figcaption", null, citeElement(store, saying));
  const credit = translationCredit(store, saying);
  if (credit) cap.append(h("span", { class: "translator" }, credit));
  return h("figure", { class: "saying" }, quote, cap);
}

// <cite><i class="work-title">Sayings of the Desert Fathers</i>, Poemen 21, p. 170</cite>:
// line 1 of the citation, with the titles the format sets in italics.
export function citeElement(store, saying) {
  const parts = credit(store, saying).parts;
  return h("cite", null, parts.map((p) => (p.i ? h("i", { class: "work-title" }, dashRanges(p.text)) : dashRanges(p.text))));
}

// ▷ ♡ ↗ under the citation, or one "⋯ Saying options" button when compact.
export function sayingActions(saying) {
  const store = ctx.store;
  const who = possessive(store.displayName(saying) || "this Father");
  const snap = sayingSnapshot(store, saying);
  const row = h("div", { class: "saying-actions", role: "group", "aria-label": `Actions for ${who} saying` });
  if (audio.listen) {
    const b = audio.listen.buildSayingButton(saying.id);
    b.title = `Listen to ${who} saying`;
    row.append(b);
  }
  row.append(favButton({ kind: "saying", id: saying.id, snapshot: snap, label: `Save ${who} saying` }));
  row.append(h("button", { type: "button", class: "icon-btn", "aria-label": `Share ${who} saying`, title: `Share ${who} saying`,
    on: { click: () => openShare({ kind: "saying", id: saying.id }) } }, icon("share")));
  row.append(h("button", { type: "button", class: "icon-btn saying-more", "aria-haspopup": "dialog",
    on: { click: () => optionsSheet(saying, who, snap) } }, icon("more"), h("span", null, "Saying options")));
  prepareShare({ kind: "saying", id: saying.id });
  return row;
}

function optionsSheet(saying, who, snap) {
  sheet(`${who.charAt(0).toUpperCase()}${who.slice(1)} saying`, (body, close) => {
    if (audio.player) {
      body.append(h("button", { type: "button", class: "btn", on: { click: () => { audio.player.play({ kind: "saying", id: saying.id }); close(); } } }, "Listen to this saying"));
    }
    const fav = favButton({ kind: "saying", id: saying.id, snapshot: snap, label: `Save ${who} saying`, className: "btn", text: "Save" });
    body.append(fav);
    body.append(h("button", { type: "button", class: "btn", on: { click: () => { close(); openShare({ kind: "saying", id: saying.id }); } } }, "Share"));
    if (cardAvailable(saying)) {
      body.append(h("button", { type: "button", class: "btn", on: { click: () => { close(); saveImage(saying); } } }, "Save as image"));
    }
  });
}

// A saying in a list (theme, saint, work, Ask, favorites): heading, words, citation, controls.
export function listSaying(saying, { showDay = true } = {}) {
  const store = ctx.store;
  const art = h("article", { class: "list-saying" });
  art.append(sayingHeading(saying, { level: "h3" }), sayingFigure(saying));
  const day = showDay ? store.dayOf(saying) : null;
  if (day && store.isLive(day)) {
    art.append(h("p", { class: "saying-in" }, "in: ", h("a", { href: href("day", { id: day.id }) }, day.title), " ›"));
  }
  art.append(sayingActions(saying));
  return art;
}

// One line for a day: title, then its three Fathers.
export function dayRow(day, { meta = null, query = null } = {}) {
  const store = ctx.store;
  return h("a", { class: "row", href: href("day", { id: day.id }, query) },
    h("span", { class: "row-title" }, day.title),
    h("span", { class: "row-meta" }, [store.themeLabel(day.theme), ...store.daySaintNames(day)].join(" · ")),
    meta ? h("span", { class: "row-meta" }, meta) : null);
}

export function backLink() {
  return h("p", { class: "back" }, h("a", { class: "icon-btn", href: "./", "data-back": "", on: { click: (e) => {
    e.preventDefault();
    ctx.history.back();
  } } }, icon("back"), "Back"));
}

// The theme words of a day: its day theme's forms and its primary theme's.
export function dayThemeWords(day) {
  const store = ctx.store;
  if (!day) return [];
  const ids = [...new Set([day.day_theme, day.theme, store.primaryOf(day.theme)].filter(Boolean))];
  return themeWordsFor(ids.map((id) => store.theme(id)));
}

export function pageTitle(text) {
  return h("h1", { class: "page-title", tabindex: "-1" }, text);
}
