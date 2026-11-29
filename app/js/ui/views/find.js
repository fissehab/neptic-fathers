// Search (offline, grouped "In the Fathers' words" then "In the notes") and
// Ask the Fathers (days first, at most 3; then at most 6 sayings, at most 2
// per Father; the spiritual-father note always visible). DESIGN §2.3, §3.7.

import { h, icon, append } from "../dom.js";
import { ctx, href, listSaying, dayRow, pageTitle } from "../blocks.js";
import { ask, createSearcher } from "../../core/search.js";
import { searchForm } from "./browse.js";
import { markMatches, queryStems } from "../highlight.js";

let searcher = null;
let searcherFor = null;
function getSearcher(store) {
  if (searcherFor !== store) {
    searcher = createSearcher(store.raw, { withdrawn: store.withdrawn });
    searcherFor = store;
  }
  return searcher;
}

export function renderSearch(query) {
  const store = ctx.store;
  const q = (query.q || "").trim();
  const el = h("div");
  el.append(pageTitle("Search"), searchForm(q));
  if (!q) {
    el.append(h("p", { class: "note" }, "Search works offline, across the Fathers' words and our notes."));
    return { el, title: "Search" };
  }
  const r = getSearcher(store).search(q);
  const status = h("p", { class: "meta", role: "status", tabindex: "-1" });
  el.append(status);
  const fathers = r.fathers.map((x) => store.saying(x.id)).filter(Boolean);
  if (fathers.length) {
    el.append(h("h2", { class: "section-title" }, "In the Fathers' words"));
    const stack = h("div", { class: "stack" });
    const stems = queryStems(q);
    for (const s of fathers.slice(0, 20)) {
      const item = listSaying(s);
      markMatches(item.querySelector("blockquote"), stems);
      stack.append(item);
    }
    el.append(stack);
  }
  const notes = r.notes.map((n) => noteRow(store, n)).filter(Boolean);
  if (notes.length) {
    el.append(h("h2", { class: "section-title" }, "In the notes"), h("ul", { class: "rows" }, notes.slice(0, 30).map((n) => h("li", null, n))));
  }
  status.textContent = fathers.length || notes.length
    ? `${fathers.length ? `${Math.min(fathers.length, 20)} in the Fathers' words` : ""}${fathers.length && notes.length ? ", " : ""}${notes.length ? `${Math.min(notes.length, 30)} in the notes` : ""}`
    : "Nothing matched. Try another word, or browse the themes.";
  if (!fathers.length && !notes.length) {
    el.append(h("p", null, h("a", { href: href("ask", {}, { q }) }, `Ask the Fathers about “${q}” ›`), " · ", h("a", { href: href("explore") }, "Browse themes ›")));
  }
  return { el, title: `Search: ${q}`, focus: status };
}

function noteRow(store, n) {
  if (n.kind === "day") {
    const d = store.day(n.id);
    return d ? dayRow(d) : null;
  }
  if (n.kind === "theme") {
    const t = store.theme(n.id);
    return t ? h("a", { class: "row", href: href("theme", { id: t.id }) }, h("span", { class: "row-title" }, t.label), h("span", { class: "row-meta" }, "Theme")) : null;
  }
  if (n.kind === "saint") {
    const p = store.saint(n.id);
    return p ? h("a", { class: "row", href: href("saint", { id: p.id }) }, h("span", { class: "row-title" }, p.name_line), h("span", { class: "row-meta" }, "Life")) : null;
  }
  if (n.kind === "glossary") {
    const g = store.glossary.find((x) => (x.id || "") === n.id) || store.glossary.find((x) => x.term && x.term.toLowerCase().replace(/[^a-z0-9]+/g, "-") === n.id);
    return g ? h("a", { class: "row", href: `${href("glossary")}#g-${g.id || g.term}` }, h("span", { class: "row-title" }, g.term), h("span", { class: "row-meta" }, "Glossary")) : null;
  }
  return null;
}

export const ASK_CHIPS = ["anger", "despair", "can't pray", "pride", "judging others", "distracted thoughts", "sadness", "fear"];
export const DISCLAIMER = "These are passages from the Fathers, not advice. This app does not replace a spiritual father or confession.";

export const HELPLINE_URL = "https://findahelpline.com";

// Shown first when an Ask query names a crisis (ux C1). Calm, short, never
// preachy; the passages of hope follow below it.
export function crisisCard() {
  return h("section", { class: "crisis-card", role: "region", "aria-labelledby": "crisis-h" },
    h("h2", { id: "crisis-h", tabindex: "-1" }, "You are not alone"),
    h("p", null, "If you are in danger or thinking of harming yourself, please contact local emergency services or a crisis line now, and speak with your priest or someone you trust."),
    h("p", null, h("a", { class: "btn crisis-link", href: HELPLINE_URL, target: "_blank", rel: "noopener noreferrer", "data-external": "" },
      "Find a helpline near you", h("span", { class: "sr-only" }, " (opens a new tab)"))),
    h("p", { class: "note" }, "Below are words of hope from the Fathers."));
}

export async function renderAsk(query) {
  const store = ctx.store;
  const q = (query.q || "").trim();
  const el = h("div", { class: "ask" });
  el.append(pageTitle("Ask the Fathers"));
  const crisisSlot = h("div");
  el.append(crisisSlot);
  el.append(h("p", { class: "lede" }, "Name a struggle or a topic, and read what the Fathers say."));
  const input = h("input", { type: "search", name: "q", value: q, "aria-label": "A struggle or topic", placeholder: "e.g. anger, can't pray", enterkeyhint: "search" });
  const form = h("form", { class: "searchbar", role: "search", action: "ask/" }, input, h("button", { type: "submit", class: "btn btn-primary" }, icon("search"), "Ask"));
  form.addEventListener("submit", (e) => { e.preventDefault(); ctx.history.go(href("ask", {}, { q: input.value.trim() })); });
  el.append(form);
  const chips = h("ul", { class: "chips", "aria-label": "Common topics" });
  for (const c of ASK_CHIPS) chips.append(h("li", null, h("a", { class: "chip", href: href("ask", {}, { q: c }), "aria-current": c === q ? "page" : null }, c)));
  el.append(chips);

  let focus = null;
  if (q) {
    const askIndex = await store.loadSearch();
    const r = ask(q, { askIndex, content: store.raw, withdrawn: store.withdrawn });
    if (r.crisis) {
      crisisSlot.append(crisisCard());
      focus = crisisSlot.querySelector("h2");
    }
    const status = h("p", { class: "matched meta", role: "status", tabindex: "-1" });
    el.append(status);
    if (r.matched.length) append(status, ["Matched: ", r.matched.slice(0, 4).map((m, i) => [i ? " · " : "", h("a", { href: href("theme", { id: m.id }) }, m.label)])]);
    const days = r.days.map((d) => store.day(d.id)).filter(Boolean);
    const sayings = r.sayings.map((s) => store.saying(s.id)).filter(Boolean);
    if (days.length) el.append(h("h2", { class: "section-title" }, "Days"), h("ul", { class: "rows" }, days.map((d) => h("li", null, dayRow(d)))));
    if (sayings.length) {
      el.append(h("h2", { class: "section-title" }, "Sayings"));
      const stack = h("div", { class: "stack" });
      const stems = queryStems(q);
      for (const s of sayings) {
        const item = listSaying(s);
        markMatches(item.querySelector("blockquote"), stems);
        stack.append(item);
      }
      el.append(stack);
    }
    if (!days.length && !sayings.length) {
      status.append("No passage matched. Try one of the topics above, ",
        h("a", { href: href("search", {}, { q }) }, "search the texts"), ", or ", h("a", { href: href("explore") }, "browse themes ›"));
    } else if (!r.matched.length) {
      status.append(`${sayings.length} ${sayings.length === 1 ? "passage" : "passages"} found`);
    }
    focus = focus || status;
  }
  el.append(h("p", { class: "disclaimer", role: "note" }, DISCLAIMER));
  return { el, title: q ? `Ask: ${q}` : "Ask the Fathers", focus };
}
