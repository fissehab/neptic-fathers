// Explore and the browse pages (DESIGN §2.3, 02_ui_ux §8): Themes first,
// then Saints, Works and Scripture; search; reading paths; lives; glossary.
// Counts are content counts, never "read" counts; a path shows only where the
// reader is in it ("At day 3 of 7"), which is what "Continue" needs.

import { h, icon } from "../dom.js";
import { ctx, href, listSaying, dayRow, pageTitle, backLink } from "../blocks.js";
import { BOOKS, parseRef, displayRef, TR_LABEL } from "../format.js";
import * as pathsStore from "../../store/paths.js";
import { attribution, personWithPrefix } from "../../core/citation.js";

const byName = (a, b) => a.localeCompare(b, "en", { sensitivity: "base" });

function searchForm(value = "") {
  const input = h("input", { type: "search", name: "q", value, "aria-label": "Search the Fathers and the notes", placeholder: "Search", enterkeyhint: "search" });
  const form = h("form", { class: "searchbar", role: "search", action: "search/" }, input,
    h("button", { type: "submit", class: "btn", "aria-label": "Search" }, icon("search")));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    ctx.history.go(href("search", {}, { q: input.value.trim() }));
  });
  return form;
}

// List-and-detail from 1100 px: the sibling list beside the page.
function split(listItems, currentHref, detail, label) {
  const nav = h("nav", { class: "split-list", "aria-label": label });
  for (const [text, url] of listItems) nav.append(h("a", { href: url, "aria-current": url === currentHref ? "page" : null }, text));
  return h("div", { class: "split" }, nav, h("div", { class: "split-detail" }, detail));
}

const EXPLORE_TABS = [["themes", "Themes"], ["saints", "Saints"], ["works", "Works"], ["scripture", "Scripture"]];

export function renderExplore(query) {
  const by = EXPLORE_TABS.some(([k]) => k === query.by) ? query.by : "themes";
  const el = h("div");
  el.append(pageTitle("Explore"), searchForm());
  // Reading paths, Lives and the Glossary first (ux M2): a daily reader's way
  // back into a path is the top row, not 5,000 px down.
  el.append(exploreStart());
  el.append(h("h2", { class: "section-title" }, "Browse"));
  const nav = h("ul", { class: "subnav", "aria-label": "Browse by" });
  for (const [k, label] of EXPLORE_TABS) {
    nav.append(h("li", null, h("a", { class: "chip", href: href("explore", {}, k === "themes" ? null : { by: k }), "aria-current": k === by ? "page" : null }, label)));
  }
  el.append(nav);
  el.append({ themes: themesList, saints: saintsList, works: worksList, scripture: scriptureList }[by]());
  return { el, title: "Explore" };
}

// Where a reader is in each path: {pathId: {pos, updated}} from the store.
async function pathProgress() {
  try {
    const rows = await pathsStore.list();
    return new Map(rows.map((r) => [r.path_id, r]));
  } catch { return new Map(); }
}

function liveDaysOf(store, p) {
  return (p.days || []).map((d) => store.day(d)).filter((d) => d && store.isLive(d));
}

// "At day 3 of 7" for a path begun (its place, not a score), "Finished" at the end, else "7 days".
export function progressText(pos, total) {
  if (pos == null) return `${total} ${total === 1 ? "day" : "days"}`;
  if (pos + 1 >= total) return `Finished · ${total} days`;
  return `At day ${pos + 1} of ${total}`;
}

function exploreStart() {
  const store = ctx.store;
  const wrap = h("section", { class: "explore-start", "aria-labelledby": "explore-paths-h" });
  wrap.append(h("h2", { id: "explore-paths-h", class: "section-title" }, "Reading paths"));
  const cont = h("div", { class: "path-continue" });
  wrap.append(cont);
  const ul = h("ul", { class: "rows" });
  ul.append(h("li", null, h("a", { class: "row", href: href("paths") }, h("span", { class: "row-title" }, "All reading paths ›"), h("span", { class: "row-meta" }, "Short guided series of days"))));
  ul.append(h("li", null, h("a", { class: "row", href: href("lives") }, h("span", { class: "row-title" }, "Lives of the Fathers ›"), h("span", { class: "row-meta" }, "Brief lives, in our words"))));
  ul.append(h("li", null, h("a", { class: "row", href: href("glossary") }, h("span", { class: "row-title" }, "Glossary ›"), h("span", { class: "row-meta" }, "Ascetic terms explained"))));
  wrap.append(ul);
  pathProgress().then((prog) => {
    // The path read most recently and not yet finished.
    const current = [...prog.values()].sort((a, b) => (a.updated < b.updated ? 1 : -1)).map((r) => {
      const p = store.paths.get(r.path_id);
      const days = p ? liveDaysOf(store, p) : [];
      return p && r.position + 1 < days.length ? { p, days, pos: r.position } : null;
    }).find(Boolean);
    if (!current) return;
    const { p, days, pos } = current;
    const next = days[pos + 1];
    cont.append(h("a", { class: "row path-continue-row", href: href("day", { id: next.id }, { path: p.id }) },
      h("span", { class: "row-title" }, `Continue: day ${pos + 2} of ${days.length} ›`),
      h("span", { class: "row-meta" }, `${p.title} · ${next.title}`)));
  });
  return wrap;
}

function daysOfTheme(store, id) {
  return store.liveDays().filter((d) => d.theme === id || d.day_theme === id).sort((a, b) => (a.id < b.id ? -1 : 1));
}

function themesList() {
  const store = ctx.store;
  const all = [...store.themes.values()];
  const primaries = all.filter((t) => !t.parent || t.level === "primary").sort((a, b) => byName(a.label, b.label));
  const wrap = h("div");
  for (const t of primaries) {
    const n = daysOfTheme(store, t.id).length;
    const g = h("div", { class: "theme-group" }, h("a", { href: href("theme", { id: t.id }) }, t.label), n ? h("span", { class: "count" }, ` · ${n} ${n === 1 ? "day" : "days"}`) : null);
    const kids = all.filter((c) => c.parent === t.id && daysOfTheme(store, c.id).length).sort((a, b) => byName(a.label, b.label));
    if (kids.length) g.append(h("ul", null, kids.map((c) => h("li", null, h("a", { href: href("theme", { id: c.id }) }, c.label)))));
    wrap.append(g);
  }
  const pairs = all.filter((t) => t.opposite && store.theme(t.opposite) && t.id < t.opposite);
  if (pairs.length) {
    wrap.append(h("h2", { class: "section-title" }, "Passions and remedies"),
      h("ul", { class: "rows pairs" }, pairs.map((t) => h("li", null,
        h("a", { href: href("theme", { id: t.id }) }, t.label), " ↔ ", h("a", { href: href("theme", { id: t.opposite }) }, store.theme(t.opposite).label)))));
  }
  return wrap;
}

// A record that is only a doubtful attribution to a saint already listed under the same name
// (antony-attributed -> antony-great) folds into that saint: one row in the list, one page.
export function foldedInto(store, p) {
  const t = p && p.attribution_prefix === "Attributed to" && p.possibly_same && store.saint(p.possibly_same);
  return t && t.name_line === p.name_line ? t.id : null;
}

function saintsWithSayings() {
  const store = ctx.store;
  const counts = new Map();
  for (const s of store.mainSayings()) {
    const who = s.speaker || s.saint;
    const id = foldedInto(store, store.saint(who)) || who;
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  return [...store.saints.values()].filter((p) => counts.has(p.id)).sort((a, b) => byName(a.name_line, b.name_line)).map((p) => [p, counts.get(p.id)]);
}

function saintsList() {
  return h("ul", { class: "rows" }, saintsWithSayings().map(([p, n]) => h("li", null,
    h("a", { class: "row", href: href("saint", { id: p.id }) }, h("span", { class: "row-title" }, p.name_line),
      h("span", { class: "row-meta" }, [p.descriptor, `${n} ${n === 1 ? "saying" : "sayings"}`].filter(Boolean).join(" · "))))));
}

function worksList() {
  const store = ctx.store;
  const used = new Set(store.mainSayings().map((s) => s.work));
  const works = [...store.works.values()].filter((w) => used.has(w.id)).sort((a, b) => byName(a.title, b.title));
  return h("ul", { class: "rows" }, works.map((w) => {
    const t = store.translations.get(w.translation);
    return h("li", null, h("a", { class: "row", href: href("work", { id: w.id }) }, h("span", { class: "row-title" }, w.title),
      h("span", { class: "row-meta" }, t ? [t.translator && `tr. ${t.translator}`, t.year].filter(Boolean).join(", ") : "")));
  }));
}

// Scripture lives in the meditations: verse -> days citing it.
export function scriptureIndex(store) {
  const books = new Map();
  for (const d of store.liveDays()) {
    for (const s of (d.meditation && d.meditation.scripture) || []) {
      const p = parseRef(s.ref);
      if (!p) continue;
      if (!books.has(p.book.slug)) books.set(p.book.slug, { book: p.book, refs: new Map() });
      const key = s.ref;
      const entry = books.get(p.book.slug).refs.get(key) || { item: s, chapter: p.chapter, verse: p.verse, days: [] };
      if (!entry.days.includes(d)) entry.days.push(d);
      books.get(p.book.slug).refs.set(key, entry);
    }
  }
  return [...books.values()].sort((a, b) => a.book.order - b.book.order);
}

function scriptureList() {
  const store = ctx.store;
  const idx = scriptureIndex(store);
  if (!idx.length) return h("p", { class: "empty" }, "No Scripture is cited yet.");
  return h("ul", { class: "rows" }, idx.map(({ book, refs }) => h("li", null,
    h("a", { class: "row", href: href("scripture", { book: book.slug }) }, h("span", { class: "row-title" }, book.name),
      h("span", { class: "row-meta" }, `${refs.size} ${refs.size === 1 ? "passage" : "passages"}`)))));
}

// ------------------------------------------------------------ detail pages

export function renderTheme(id) {
  const store = ctx.store;
  const t = store.theme(id);
  if (!t) return null;
  const el = h("div");
  el.append(backLink(), pageTitle(t.label));
  if (t.definition) el.append(h("p", { class: "lede" }, t.definition));
  if (t.parent && store.theme(t.parent)) el.append(h("p", { class: "meta" }, "Part of ", h("a", { href: href("theme", { id: t.parent }) }, store.theme(t.parent).label)));
  const days = daysOfTheme(store, id);
  if (days.length) {
    el.append(h("h2", { class: "section-title" }, "Days on this theme"), h("ul", { class: "rows" }, days.map((d) => h("li", null, dayRow(d)))));
  }
  const dayIds = new Set(days.map((d) => d.id));
  const sayings = store.mainSayings().filter((s) => [...(s.themes || []), ...(s.subthemes || []), ...(s.day_themes || [])].includes(id) || dayIds.has(store.dayOfSaying.get(s.id)));
  if (sayings.length) {
    el.append(h("h2", { class: "section-title" }, `All sayings on ${t.label.toLowerCase()} `, h("span", { class: "count" }, `(${sayings.length})`)));
    const stack = h("div", { class: "stack" });
    for (const s of sayings) stack.append(listSaying(s));
    el.append(stack);
  }
  const related = [];
  for (const c of store.themes.values()) if (c.parent === id && daysOfTheme(store, c.id).length) related.push([c.label, c.id, ""]);
  if (t.opposite && store.theme(t.opposite)) related.push([store.theme(t.opposite).label, t.opposite, " (the opposing passion or virtue)"]);
  if (related.length) {
    el.append(h("p", { class: "meta" }, "Related: ", related.map(([label, rid, note], i) => [i ? " · " : "", h("a", { href: href("theme", { id: rid }) }, label), note])));
  }
  const siblings = [...store.themes.values()].filter((x) => daysOfTheme(store, x.id).length).sort((a, b) => byName(a.label, b.label)).map((x) => [x.label, href("theme", { id: x.id })]);
  return { el: split(siblings, href("theme", { id }), el, "Themes"), title: t.label };
}

export function renderSaint(id) {
  const store = ctx.store;
  if (store.saint(id) && foldedInto(store, store.saint(id))) id = foldedInto(store, store.saint(id));
  const p = store.saint(id);
  if (!p) return null;
  const folded = [...store.saints.values()].filter((x) => foldedInto(store, x) === id);
  const el = h("div");
  el.append(backLink(), pageTitle(p.name_line));
  if (p.descriptor) el.append(h("p", { class: "meta" }, p.descriptor));
  if (p.attribution_prefix || p.kind === "editors") {
    const a = attribution(p, { work: store.work((p.works || [])[0]) });
    el.append(h("p", { class: "note" }, `Sayings appear as: ${personWithPrefix(a.prefix, a.name)}`));
  }
  if (p.life) el.append(h("section", { class: "prose", "aria-labelledby": "life-h" }, h("h2", { id: "life-h", class: "section-title" }, "Life"),
    ...String(p.life).split(/\n\s*\n/).map((x) => h("p", null, x)), h("p", { class: "note" }, "Written for this app.")));
  const ids = new Set([id, ...folded.map((x) => x.id)]);
  const sayings = store.mainSayings().filter((s) => ids.has(s.speaker || s.saint) || ids.has(s.saint));
  for (const x of folded) {
    const n = sayings.filter((s) => (s.speaker || s.saint) === x.id || s.saint === x.id).length;
    const w = store.work((x.works || [])[0]);
    const text = String(x.descriptor || "").replace(/\s*\(attributed\)\s*$/i, "");
    if (n) el.append(h("p", { class: "note" }, `${n === 1 ? "One saying" : `${n} sayings`} below ${n === 1 ? "comes" : "come"} from ${text ? `\u201c${text}\u201d` : "a text"}${w ? ` in ${w.title}` : ""}, printed under his name though its authorship is doubted; ${n === 1 ? "it is" : "they are"} marked \u201cAttributed to\u201d.`));
  }
  const works = [...new Set([...(p.works || []), ...sayings.map((s) => s.work)])].map((w) => store.work(w)).filter(Boolean);
  if (works.length) el.append(h("h2", { class: "section-title" }, "Works"), h("ul", null, works.map((w) => h("li", null, h("a", { href: href("work", { id: w.id }) }, w.title)))));
  if (sayings.length) {
    el.append(h("h2", { class: "section-title" }, "Sayings ", h("span", { class: "count" }, `(${sayings.length})`)));
    const stack = h("div", { class: "stack" });
    for (const s of sayings) stack.append(listSaying(s));
    el.append(stack);
  }
  const list = saintsWithSayings().map(([x]) => [x.name_line, href("saint", { id: x.id })]);
  return { el: split(list, href("saint", { id }), el, "Saints"), title: p.name_line };
}

const refKey = (s) => {
  const r = s.ref || {};
  const pg = (s.excerpt && s.excerpt.page) || {};
  return [r.volume || 0, r.part || 0, r.number || 0, r.paragraph || 0, pg.printed || pg.pdf || 0];
};

export function renderWork(id) {
  const store = ctx.store;
  const w = store.work(id);
  if (!w) return null;
  const t = store.translations.get(w.translation);
  const el = h("div");
  el.append(backLink(), pageTitle(w.title));
  if (t) {
    const dl = h("dl", { class: "meta" });
    const row = (k, v) => v ? [h("dt", null, k), h("dd", null, v)] : null;
    dl.append(...[row("Translation", t.translator), row("Publisher", t.publisher), row("Year", t.year ? String(t.year) : null),
      row("Status", t.status === "public-domain" ? "Public domain" : "In copyright; quoted in short excerpts")].filter(Boolean).flat());
    el.append(dl);
    if (t.page_note || t.pages_note) el.append(h("p", { class: "note" }, t.page_note || t.pages_note));
    if (t.note) el.append(h("p", { class: "note" }, t.note));
  }
  if (w.note) el.append(h("p", { class: "note" }, w.note));
  el.append(h("p", { class: "warning" }, "Please buy the book. These short excerpts are a door into it, not a substitute."));
  const sayings = store.mainSayings().filter((s) => s.work === id).sort((a, b) => {
    const x = refKey(a), y = refKey(b);
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i];
    return a.id < b.id ? -1 : 1;
  });
  if (sayings.length) {
    el.append(h("h2", { class: "section-title" }, "Sayings in reference order ", h("span", { class: "count" }, `(${sayings.length})`)));
    const stack = h("div", { class: "stack" });
    for (const s of sayings) stack.append(listSaying(s));
    el.append(stack);
  }
  return { el, title: w.title };
}

export function renderScripture(slug) {
  const store = ctx.store;
  const book = BOOKS.find((b) => b.slug === slug);
  if (!book) return null;
  const idx = scriptureIndex(store).find((x) => x.book.slug === slug);
  const el = h("div");
  el.append(backLink(), pageTitle(book.name));
  if (!idx) {
    el.append(h("p", { class: "empty" }, "No meditation cites this book yet."));
    return { el, title: book.name };
  }
  const refs = [...idx.refs.values()].sort((a, b) => a.chapter - b.chapter || parseInt(a.verse || 0, 10) - parseInt(b.verse || 0, 10));
  const ul = h("ul", { class: "rows" });
  for (const r of refs) {
    const tr = TR_LABEL[String(r.item.tr || "").toLowerCase()] || "";
    const li = h("li", null, h("div", { class: "row" },
      h("span", { class: "row-title" }, displayRef(r.item), tr ? h("span", { class: "count" }, ` · ${tr}`) : null),
      r.item.quote ? h("span", { class: "row-meta" }, h("q", null, r.item.quote)) : null));
    li.append(h("ul", { class: "rows" }, r.days.map((d) => h("li", null, dayRow(d)))));
    ul.append(li);
  }
  el.append(h("p", { class: "note" }, "Each passage lists the days whose meditation cites it. Psalms are numbered as in the Septuagint, with the Hebrew numbering (as in the RSV) in brackets."), ul);
  const list = scriptureIndex(store).map(({ book: b }) => [b.name, href("scripture", { book: b.slug })]);
  return { el: split(list, href("scripture", { book: slug }), el, "Books of Scripture"), title: book.name };
}

export function renderPaths() {
  const store = ctx.store;
  const el = h("div");
  el.append(pageTitle("Reading paths"), h("p", { class: "lede" }, "Short guided series of days. Opening a path never changes the day shown on Today."));
  const ul = h("ul", { class: "rows" });
  const metas = new Map();
  for (const p of store.paths.values()) {
    const total = liveDaysOf(store, p).length;
    const meta = h("span", { class: "row-meta" }, progressText(null, total));
    metas.set(p.id, [meta, total]);
    ul.append(h("li", null, h("a", { class: "row", href: href("path", { id: p.id }) }, h("span", { class: "row-title" }, p.title), meta)));
  }
  // Progress for paths already begun (ux M2).
  pathProgress().then((prog) => {
    for (const [id, [meta, total]] of metas) {
      const r = prog.get(id);
      if (r) meta.textContent = progressText(r.position, total);
    }
  });
  el.append(store.paths.size ? ul : h("p", { class: "empty" }, "No reading paths yet."));
  return { el, title: "Reading paths" };
}

export function renderPath(id) {
  const store = ctx.store;
  const p = store.paths.get(id);
  if (!p) return null;
  const el = h("div");
  el.append(backLink(), pageTitle(p.title));
  if (p.intro) el.append(...String(p.intro).split(/\n\s*\n/).map((x) => h("p", { class: "lede" }, x)));
  const days = (p.days || []).map((d) => store.day(d)).filter((d) => d && store.isLive(d));
  const cont = h("p");
  el.append(cont);
  pathsStore.getPosition(id).then((pos) => {
    const i = pos == null ? 0 : Math.min(pos + 1, days.length - 1);
    if (!days[i]) return;
    cont.append(h("a", { class: "btn btn-primary", href: href("day", { id: days[i].id }, { path: id }) }, pos == null ? "Begin ›" : "Continue ›"));
  }).catch(() => {});
  const ol = h("ol", { class: "rows" });
  days.forEach((d, i) => ol.append(h("li", null, dayRow(d, { meta: `${i + 1} of ${days.length}`, query: { path: id } }))));
  el.append(ol);
  return { el, title: p.title };
}

export function renderLives() {
  const store = ctx.store;
  const el = h("div");
  el.append(pageTitle("Lives of the Fathers"), h("p", { class: "note" }, "Brief lives written for this app from general knowledge; uncertain dates are marked as uncertain."));
  const list = [...store.saints.values()].filter((p) => p.life).sort((a, b) => byName(a.name_line, b.name_line));
  const ul = h("ul", { class: "rows" });
  for (const p of list) {
    ul.append(h("li", null, h("a", { class: "row", href: href("saint", { id: p.id }) }, h("span", { class: "row-title" }, p.name_line),
      h("span", { class: "row-meta" }, p.descriptor || ""))));
  }
  el.append(list.length ? ul : h("p", { class: "empty" }, "No lives yet."));
  return { el, title: "Lives of the Fathers" };
}

export function renderGlossary() {
  const store = ctx.store;
  const el = h("div");
  el.append(pageTitle("Glossary"), h("p", { class: "note" }, "Ascetic terms, explained in our own words."));
  const dl = h("dl", { class: "glossary" });
  for (const g of [...store.glossary].sort((a, b) => byName(a.term, b.term))) {
    const term = g.lang ? h("i", { lang: g.lang }, g.term) : g.term;
    dl.append(h("dt", { id: `g-${g.id || g.term}` }, term, g.pronunciation ? [" ", h("span", { class: "pron" }, g.pronunciation)] : null),
      h("dd", null, g.definition));
  }
  el.append(store.glossary.length ? dl : h("p", { class: "empty" }, "No glossary terms yet."));
  return { el, title: "Glossary" };
}

export { searchForm };
