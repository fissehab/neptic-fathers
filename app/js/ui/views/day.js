// Today and /d/<id>/ (DESIGN §2.2, 02_ui_ux §2–3), top to bottom: date or
// "A day on <theme>", the theme label and title, "Three voices", the day
// actions, the three sayings (I/II/III), then context, For Meditation (our
// words, clearly separated), For Today, the journal and the links.

import { h, icon, ornament } from "../dom.js";
import { ctx, href, sayingHeading, sayingFigure, sayingActions, favButton, openShare, prepareShare, themeCardAvailable, dayRow } from "../blocks.js";
import { longDate, SEASON_LABELS, ROLE_ORDER, displayRef, TR_LABEL, citation } from "../format.js";
import { journalSection } from "../journal.js";
import { services, audio, unitsFor, seasonsOn } from "../services.js";
import { openCalm } from "../calm.js";
import * as history from "../../store/history.js";
import * as pathsStore from "../../store/paths.js";
import { localDate, shiftDate } from "../../store/db.js";

const BLOCKS = ["s1", "s2", "s3"];

export function renderDay(day, { today = false, now = new Date(), pathId = null, preparing = false } = {}) {
  const store = ctx.store;
  const date = localDate(now);
  const target = { kind: "day", id: day.id, today };
  const units = unitsFor(target, "full") || {};
  const art = h("article", { class: "day", "data-day": day.id });

  // 1. Date line, or "A day on <theme>".
  const themeLabel = store.themeLabel(day.theme);
  let dateline;
  if (today) {
    const parts = [longDate(now)];
    if (day.kind === "feast" && day.feast_for && store.saint(day.feast_for)) parts.push(`Feast of ${store.saint(day.feast_for).name_line}`);
    else {
      const s = seasonsOn(now).map((x) => SEASON_LABELS[x]).filter(Boolean);
      if (s.length) parts.push(s[s.length - 1]);
    }
    dateline = parts.join(" · ");
  } else {
    dateline = `A day on ${themeLabel.toLowerCase()}`;
  }
  art.append(h("p", { class: "dateline" }, dateline));

  // 2. Theme label, then the title (h1).
  const themeHead = h("div", { "data-block": "theme" });
  const themeLink = h("a", { href: href("theme", { id: day.theme }) }, themeLabel);
  markLead(themeLink, "theme", units);
  themeHead.append(h("p", { class: "theme-label" }, themeLink));
  const title = h("h1", { class: "day-title", id: "day-title", tabindex: "-1" });
  const titleUnit = (units.theme || []).find((u) => u.role === "text");
  if (titleUnit && audio.listen) title.append(h("span", { "data-block": "theme", "data-seg": String(titleUnit.seg) }, day.title));
  else title.append(day.title);
  themeHead.append(title);
  art.append(themeHead);

  // 3. Three voices.
  const sayings = orderSayings(store.sayingsOfDay(day));
  const voices = h("p", { class: "voices" }, "Three voices: ");
  sayings.forEach(({ saying }, i) => {
    const p = store.person(saying);
    if (i) voices.append(" · ");
    voices.append(h("a", { href: `#s${i + 1}` }, p ? p.name_line : saying.saint));
  });
  art.append(voices);

  // 4. Day actions.
  const actions = h("div", { class: "day-actions", role: "group", "aria-label": "Day actions" });
  if (audio.listen) actions.append(audio.listen.buildListenControl(target));
  actions.append(favButton({ kind: "day", id: day.id, snapshot: store.daySnapshot(day), label: "Save day", className: "btn", text: "Save day" }));
  actions.append(h("button", { type: "button", class: "btn", "aria-label": "Share day", on: { click: () => openShare({ kind: "day", id: day.id }) } },
    icon("share"), h("span", { class: "btn-label" }, "Share day")));
  actions.append(h("button", { type: "button", class: "btn", "aria-label": "Calm reading", on: { click: () => openCalm(art, day) } },
    icon("calm"), h("span", { class: "btn-label" }, "Calm")));
  art.append(actions);
  prepareShare({ kind: "day", id: day.id });
  if (preparing) art.append(h("p", { class: "note preparing" }, "Preparing for offline reading…"));

  // 5–6. The three sayings, separated by space and the gilt ornament.
  const section = h("div", { class: "sayings" });
  const feast = day.kind === "feast" && Boolean(day.feast_for);
  sayings.forEach(({ saying, role }, i) => {
    if (i) section.append(ornament());
    const block = BLOCKS[i];
    const isFeastCore = feast && i === 0 && (saying.speaker || saying.saint) === day.feast_for;
    const headId = `s${i + 1}-h`;
    const a = h("article", { class: "saying-block", id: `s${i + 1}`, "aria-labelledby": headId, "data-block": block });
    a.append(sayingHeading(saying, { position: i + 1, role: role || ROLE_ORDER[i], feast: isFeastCore, id: headId }));
    a.append(sayingFigure(saying, { block, units: units[block] }));
    a.append(sayingActions(saying));
    section.append(a);
  });
  art.append(section);

  // 7. Below the sayings.
  art.append(h("p", { class: "fleuron", "aria-hidden": "true" }, "❧"));
  if (day.context_note) {
    const sec = h("section", { class: "context", id: "context", "aria-labelledby": "context-h", "data-block": "context" },
      markLead(h("h2", { id: "context-h" }, "Context"), "context", units));
    sec.append(blockText("context", day.context_note, units.context));
    art.append(sec);
  }
  const paras = (day.meditation && day.meditation.paragraphs) || [];
  if (paras.length) {
    const aside = h("aside", { class: "meditation", id: "meditation", "aria-labelledby": "meditation-h", "data-block": "meditation" },
      markLead(h("h2", { id: "meditation-h" }, "For Meditation", h("span", { class: "sr-only" }, " (written for this app)")), "meditation", units),
      h("p", { class: "our-words" }, "Written for this app as an aid to reflection"));
    aside.append(...meditationParagraphs(day, units.meditation));
    art.append(aside);
  }
  if (day.question) {
    const q = h("section", { class: "question", id: "question", "aria-labelledby": "question-h", "data-block": "question" },
      markLead(h("h2", { id: "question-h" }, "For Today"), "question", units));
    const qUnit = (units.question || []).find((u) => u.role === "text");
    q.append(h("p", null, qUnit && audio.listen ? h("span", { "data-block": "question", "data-seg": String(qUnit.seg) }, day.question) : day.question));
    art.append(q);
  }
  art.append(journalSection(store, day, { date }));

  if (themeCardAvailable(day)) {
    art.append(h("p", { class: "theme-card-link" }, h("button", { type: "button", class: "linkish", on: { click: () => openShare({ kind: "day", id: day.id }) } }, "Make a theme card")));
  }

  const links = h("div", { class: "day-links" });
  const moreTheme = day.day_theme && store.theme(day.day_theme) ? day.day_theme : day.theme;
  links.append(h("a", { href: href("theme", { id: moreTheme }) }, `More on ${store.themeLabel(moreTheme).toLowerCase()} ›`));
  const about = h("details", null, h("summary", null, "About these Fathers ›"));
  const ul = h("ul");
  for (const { saying } of sayings) {
    const p = store.person(saying);
    if (p) ul.append(h("li", null, h("a", { href: href("saint", { id: p.id }) }, p.name_line), p.descriptor ? ` · ${p.descriptor}` : ""));
  }
  about.append(ul);
  links.append(about);
  if (today) {
    const ySlot = h("span");
    links.append(ySlot);
    history.get(shiftDate(date, -1)).then((row) => {
      const yd = row && store.day(row.day_id);
      if (yd && store.isLive(yd) && yd.id !== day.id) ySlot.append(h("a", { href: href("day", { id: yd.id }) }, "Yesterday's day ›"));
    }).catch(() => {});
  }
  art.append(links);

  const footer = pathId && store.paths.get(pathId) ? pathFooter(store.paths.get(pathId), day) : null;
  if (footer) art.append(footer);

  const side = marginIndex(day, sayings);
  let cleanup = null;
  if (typeof IntersectionObserver === "function") {
    // The current section is shown by weight in the margin index.
    const links = new Map([...side.querySelectorAll("a")].map((a) => [a.getAttribute("href").slice(1), a]));
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        for (const a of links.values()) a.removeAttribute("aria-current");
        const a = links.get(e.target.id);
        if (a) a.setAttribute("aria-current", "true");
      }
    }, { rootMargin: "0px 0px -65% 0px" });
    for (const id of links.keys()) { const t = art.querySelector(`#${id}`); if (t) io.observe(t); }
    cleanup = () => io.disconnect();
  }
  return { el: art, side, target, title: day.title, cleanup };
}

// A heading the player highlights while it reads that block's lead
// (speechtext segment 0 with a display): data-block="X" data-seg="0".
function markLead(el, block, units) {
  const lead = audio.listen && (units[block] || []).find((u) => u.role === "lead" && u.seg === 0);
  if (lead) { el.dataset.block = block; el.dataset.seg = "0"; }
  return el;
}

// I, II, III in role order (core, deepening, application).
function orderSayings(list) {
  if (!list.every((x) => x.role)) return list;
  return [...list].sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));
}

function blockText(block, text, units) {
  if (units && units.length && audio.listen) {
    const wrap = h("div");
    audio.listen.renderBlock(wrap, block, units);
    if (!wrap.querySelector("p")) return h("p", null, ...wrap.childNodes);
    return wrap;
  }
  const frag = document.createDocumentFragment();
  for (const p of String(text).split(/\n\s*\n/)) frag.append(h("p", null, p.trim()));
  return frag;
}

// ------------------------------------------------------------ meditation
// Paragraphs carry [[s1]] (Scripture) and [[f1]] (another Father) markers.
// Scripture shows the quotation in italics with "(Ps 50:17 (51:17 KJV), Brenton)".

function markerParts(day, key) {
  const store = ctx.store;
  const med = day.meditation || {};
  const s = (med.scripture || []).find((x) => x.id === key);
  if (s) {
    const tr = TR_LABEL[String(s.tr || "").toLowerCase()] || s.tr || "";
    const shownRef = displayRef(s);
    const speechRef = s.display_ref || s.ref;
    if (s.quote) {
      return {
        needle: `“${s.quote}” (${speechRef}${tr ? `, ${tr}` : ""})`,
        nodes: () => [h("q", { class: "scripture-quote" }, s.quote), " ", h("cite", null, `(${shownRef}${tr ? `, ${tr}` : ""})`)],
      };
    }
    return { needle: `(cf. ${speechRef})`, nodes: () => [h("cite", null, `(cf. ${shownRef})`)] };
  }
  const f = (med.fathers || []).find((x) => x.id === key);
  if (f) {
    if (f.mode === "quote" && f.saying && store.saying(f.saying)) {
      const rec = store.saying(f.saying);
      const p = store.person(rec);
      const cite = `(${p ? p.name_line : rec.saint}, ${citation(store, rec)})`;
      return { needle: null, nodes: () => [h("q", { class: "fathers-quote" }, rec.excerpt.text), " ", h("cite", null, cite)] };
    }
    const p = store.saint(f.saint);
    const w = store.work(f.work);
    const parts = [p ? p.name_line : f.saint, w ? (w.short_title || w.title) : null, f.ref && f.ref.label].filter(Boolean).join(", ");
    return { needle: null, nodes: () => [h("cite", null, `(see ${parts})`)] };
  }
  return null;
}

// Replace marker renderings inside a text node with formatted nodes.
function formatInto(host, text, day) {
  const med = day.meditation || {};
  const keys = [...(med.scripture || []), ...(med.fathers || [])].map((x) => x.id);
  const items = keys.map((k) => markerParts(day, k)).filter(Boolean);
  let rest = text;
  // Raw markers (no speechtext) or their speechtext renderings.
  const re = /\[\[([a-z]\d+)\]\]/;
  while (rest) {
    const m = re.exec(rest);
    let hit = null;
    for (const it of items) {
      if (!it.needle) continue;
      const i = rest.indexOf(it.needle);
      if (i >= 0 && (!hit || i < hit.i)) hit = { i, len: it.needle.length, it };
    }
    if (m && (!hit || m.index < hit.i)) {
      const parts = markerParts(day, m[1]);
      host.append(rest.slice(0, m.index));
      if (parts) host.append(...parts.nodes());
      rest = rest.slice(m.index + m[0].length);
    } else if (hit) {
      host.append(rest.slice(0, hit.i), ...hit.it.nodes());
      rest = rest.slice(hit.i + hit.len);
    } else {
      host.append(rest);
      rest = "";
    }
  }
}

function meditationParagraphs(day, units) {
  const paras = day.meditation.paragraphs;
  if (units && units.length && audio.listen) {
    const text = units.filter((u) => u.role === "text");
    const byPara = new Map();
    for (const u of text) { if (!byPara.has(u.para)) byPara.set(u.para, []); byPara.get(u.para).push(u); }
    return [...byPara.values()].map((list) => {
      const p = h("p");
      list.forEach((u, i) => {
        if (i) p.append(" ");
        const span = h("span", { "data-block": "meditation", "data-seg": String(u.seg) });
        formatInto(span, u.text, day);
        p.append(span);
      });
      return p;
    });
  }
  return paras.map((t) => {
    const p = h("p");
    formatInto(p, String(t).replace(/\s+([,.;:!?])/g, "$1"), day);
    return p;
  });
}

// ------------------------------------------------------------ margin index (≥1100 px) and path footer

function marginIndex(day, sayings) {
  const store = ctx.store;
  const nav = h("nav", { class: "margin-index", "aria-label": "On this page" });
  const ol = h("ol");
  ol.append(h("li", null, h("a", { href: "#day-title" }, h("span", { class: "n" }, ""), store.themeLabel(day.theme))));
  ["I", "II", "III"].forEach((n, i) => {
    const s = sayings[i];
    if (!s) return;
    const p = store.person(s.saying);
    const label = p ? `${p.name_line}${p.descriptor_short ? ` · ${p.descriptor_short}` : ""}` : s.saying.saint;
    ol.append(h("li", null, h("a", { href: `#s${i + 1}` }, h("span", { class: "n" }, n), label)));
  });
  if (day.meditation) ol.append(h("li", null, h("a", { href: "#meditation" }, h("span", { class: "n", "aria-hidden": "true" }, "❧"), "For Meditation")));
  if (day.question) ol.append(h("li", null, h("a", { href: "#question" }, h("span", { class: "n", "aria-hidden": "true" }, "?"), "For Today")));
  nav.append(ol);
  return nav;
}

function pathFooter(path, day) {
  const i = (path.days || []).indexOf(day.id);
  if (i < 0) return null;
  pathsStore.setPosition(path.id, i).catch(() => {});
  const next = path.days[i + 1];
  const store = ctx.store;
  const nextDay = next && store.day(next);
  return h("nav", { class: "path-footer", "aria-label": "Reading path" },
    h("span", null, "Part of: ", h("a", { href: href("path", { id: path.id }) }, path.title), ` (${i + 1} of ${path.days.length})`),
    nextDay && store.isLive(nextDay)
      ? h("a", { class: "btn", href: href("day", { id: next }, { path: path.id }) }, "Continue ›")
      : h("span", { class: "note" }, "The end of this path"));
}

export { dayRow };
