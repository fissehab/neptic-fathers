// Notebook (DESIGN §2.3, 02_ui_ux §10): Favorites [All] [Days] [Sayings],
// Journal (device-only warning, search, linked to days, export/import), and
// History (one plain row per date, no totals).

import { h, icon, toast } from "../dom.js";
import { ctx, href, listSaying, pageTitle } from "../blocks.js";
import { shortDate } from "../format.js";
import { warningBox, safariHint, entryItem } from "../journal.js";
import * as favorites from "../../store/favorites.js";
import * as journal from "../../store/journal.js";
import * as history from "../../store/history.js";
import { dataControls } from "./settings.js";

function subnav(current) {
  const ul = h("ul", { class: "subnav", "aria-label": "Notebook" });
  for (const [name, label] of [["favorites", "Favorites"], ["journal", "Journal"], ["history", "History"]]) {
    ul.append(h("li", null, h("a", { class: "chip", href: href(name), "aria-current": name === current ? "page" : null }, label)));
  }
  return ul;
}

const storageError = () => h("p", { class: "warning" }, "This browser is blocking storage for this site, so nothing can be kept on this device.");

export function renderNotebook() {
  const r = renderFavorites({}, "Notebook");
  return r;
}

export function renderFavorites(query, heading = "Favorites") {
  const store = ctx.store;
  const kind = query.kind === "day" || query.kind === "saying" ? query.kind : null;
  const el = h("div");
  el.append(pageTitle(heading), subnav("favorites"));
  if (heading !== "Favorites") el.append(h("h2", { class: "section-title" }, "Favorites"));
  const chips = h("div", { class: "chips", role: "group", "aria-label": "Show" });
  const list = h("div");
  const show = (k) => {
    for (const c of chips.children) c.setAttribute("aria-pressed", String(c.dataset.kind === (k || "all")));
    fill(k);
  };
  for (const [k, label] of [["all", "All"], ["day", "Days"], ["saying", "Sayings"]]) {
    chips.append(h("button", { type: "button", class: "chip", "data-kind": k, "aria-pressed": "false", on: { click: () => show(k === "all" ? null : k) } }, label));
  }
  el.append(chips, list);

  async function fill(k) {
    let rows;
    try { rows = await favorites.list(k || undefined); } catch { list.replaceChildren(storageError()); return; }
    list.replaceChildren();
    if (!rows.length) {
      list.append(h("p", { class: "empty" }, k === "day" ? "No saved days yet. Use ♡ Save day under a day's title." : k === "saying" ? "No saved sayings yet. Use ♡ under a saying." : "Nothing saved yet. Use ♡ to keep a day or a saying here."));
      return;
    }
    const ul = h("ul", { class: "rows" });
    for (const r of rows) ul.append(favRow(store, r, () => fill(k)));
    list.append(ul);
  }
  show(kind);
  return { el, title: heading };
}

function favRow(store, r, refresh) {
  const rec = r.kind === "day" ? store.day(r.id) : store.saying(r.id);
  const live = rec && store.isLive(rec);
  const snap = r.snapshot || {};
  const remove = h("button", { type: "button", class: "icon-btn", "aria-pressed": "true",
    "aria-label": `Remove ${r.kind === "day" ? (snap.title || "this day") : "this saying"} from favorites`,
    on: { click: async () => {
      const prev = await favorites.remove(r.kind, r.id);
      refresh();
      toast("Removed from favorites", { action: "Undo", onAction: async () => { await favorites.restore(prev); refresh(); } });
    } } }, icon("heart"));
  let body;
  if (!live) {
    body = h("div", { class: "row" }, h("span", { class: "row-title" }, snap.title || snap.saint || r.id),
      h("span", { class: "row-meta" }, [snap.saint, snap.reference].filter(Boolean).join(" · ")),
      h("span", { class: "row-meta" }, "This has been withdrawn"));
  } else if (r.kind === "day") {
    body = h("a", { class: "row", href: href("day", { id: rec.id }) }, h("span", { class: "row-title" }, rec.title),
      h("span", { class: "row-meta" }, [store.themeLabel(rec.theme), ...store.daySaintNames(rec)].join(" · ")),
      h("span", { class: "row-meta" }, `Day · saved ${shortDate(r.saved_at.slice(0, 10))}`));
  } else {
    body = listSaying(rec);
  }
  return h("li", null, h("div", { class: "row-line" }, body, r.kind === "day" || !live ? remove : null));
}

export function renderJournal(query) {
  const el = h("div");
  el.append(pageTitle("Journal"), subnav("journal"), warningBox(), safariHint());
  const input = h("input", { type: "search", value: query.q || "", "aria-label": "Search your journal", placeholder: "Search your journal" });
  const list = h("div");
  el.append(h("div", { class: "searchbar" }, input), list);
  const fill = async () => {
    let rows;
    try { rows = await journal.search(input.value); } catch { list.replaceChildren(storageError()); return; }
    list.replaceChildren();
    if (!rows.length) {
      list.append(h("p", { class: "empty" }, input.value ? "No entry matches." : "No reflections yet. Under each day, open “Reflect in your journal”."));
      return;
    }
    const ul = h("ul", { class: "rows" });
    for (const e of rows) ul.append(entryItem(e, { showTitle: true }));
    list.append(ul);
  };
  let t = null;
  input.addEventListener("input", () => { clearTimeout(t); t = setTimeout(fill, 150); });
  fill();
  el.append(h("h2", { class: "section-title" }, "Keep a copy"), dataControls({ compact: true }));
  return { el, title: "Journal" };
}

export function renderHistory() {
  const store = ctx.store;
  const el = h("div");
  el.append(pageTitle("History"), subnav("history"), h("p", { class: "note" }, "The days you opened, kept only on this device."));
  const list = h("div");
  el.append(list);
  history.list().then((rows) => {
    if (!rows.length) { list.append(h("p", { class: "empty" }, "Nothing here yet.")); return; }
    const ul = h("ul", { class: "rows" });
    for (const r of rows) {
      const d = store.day(r.day_id);
      const live = d && store.isLive(d);
      const title = live ? d.title : (r.snapshot && r.snapshot.title) || r.day_id;
      const names = live ? store.daySaintNames(d) : (r.snapshot && r.snapshot.saints) || [];
      const content = [h("span", { class: "row-title" }, `${shortDate(r.date)} · ${title}`), names.length ? h("span", { class: "row-meta" }, names.join(", ")) : null];
      ul.append(h("li", null, live ? h("a", { class: "row", href: href("day", { id: d.id }) }, content) : h("div", { class: "row" }, content)));
    }
    list.append(ul);
  }).catch(() => list.append(storageError()));
  return { el, title: "History" };
}
