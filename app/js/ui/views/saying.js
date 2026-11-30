// /s/<id>/ (DESIGN §2.2, 02_ui_ux §3): the saying in full, its citation,
// [Listen] [Save] [Share] [Image], "One of three voices on <theme>" (or "One of
// five voices") with the others linked, and a link to the whole day. Never the meditation.

import { h, icon, ornament } from "../dom.js";
import { ctx, href, dayThemeWords, sayingHeading, sayingFigure, favButton, openShare, prepareShare, cardAvailable, saveImage, backLink } from "../blocks.js";
import { sayingSnapshot, possessive } from "../format.js";
import { audio, unitsFor } from "../services.js";
import { NUMERALS, countWord } from "../../core/roles.js";

export function renderSaying(saying) {
  const store = ctx.store;
  const art = h("article", { class: "saying-view" });
  art.append(backLink());
  art.append(ornament());
  const p = store.person(saying);
  const name0 = store.displayName(saying);
  const who = possessive(name0 || "this Father");
  const head = sayingHeading(saying, { level: "h1", id: "saying-title" });
  head.setAttribute("tabindex", "-1");
  art.append(head);
  const day = store.dayOf(saying);
  const block = day ? `s${store.sayingsOfDay(day).findIndex((x) => x.id === saying.id) + 1}` : "s1";
  const units = unitsFor({ kind: "saying", id: saying.id }, "sayings");
  art.append(sayingFigure(saying, { block, units: units && units[block], themeWords: dayThemeWords(day) }));

  const actions = h("div", { class: "day-actions", role: "group", "aria-label": "Saying actions" });
  if (audio.listen) {
    const b = audio.listen.buildSayingButton(saying.id, { label: true });
    b.classList.add("btn");
    actions.append(b);
  }
  actions.append(favButton({ kind: "saying", id: saying.id, snapshot: sayingSnapshot(store, saying), label: `Save ${who} saying`, className: "btn", text: "Save" }));
  actions.append(h("button", { type: "button", class: "btn", "aria-label": `Share ${who} saying`, on: { click: () => openShare({ kind: "saying", id: saying.id }) } },
    icon("share"), h("span", { class: "btn-label" }, "Share")));
  if (cardAvailable(saying)) {
    actions.append(h("button", { type: "button", class: "btn", "aria-label": `Save ${who} saying as an image`, on: { click: () => saveImage(saying) } },
      icon("image"), h("span", { class: "btn-label" }, "Image")));
  }
  prepareShare({ kind: "saying", id: saying.id });
  art.append(actions);

  if (day && store.isLive(day)) {
    const all = store.sayingsOfDay(day);
    const voices = h("section", { class: "voices-block", "aria-labelledby": "voices-h" },
      h("h2", { id: "voices-h", class: "label" }, `One of ${countWord(all.length)} voices on ${store.themeLabel(day.theme).toLowerCase()}`));
    const ol = h("ol", { class: "rows" });
    all.forEach(({ saying: s }, i) => {
      const n = NUMERALS[i];
      const name = store.displayName(s);
      ol.append(h("li", null, s.id === saying.id
        ? h("span", { class: "row" }, h("span", { class: "row-title" }, `${n} · ${name}`), h("span", { class: "row-meta" }, "This saying"))
        : h("a", { class: "row", href: href("saying", { id: s.id }) }, h("span", { class: "row-title" }, `${n} · ${name} ›`))));
    });
    voices.append(ol);
    art.append(voices);
    art.append(h("p", null, h("a", { class: "btn", href: href("day", { id: day.id }) }, "Read the whole day and its meditation ›")));
  }
  if (p) art.append(h("p", null, h("a", { href: href("saint", { id: p.id }) }, `About ${name0} ›`)));
  return { el: art, title: `${name0 || "A saying"} on ${day ? store.themeLabel(day.theme).toLowerCase() : "the spiritual life"}`, target: { kind: "saying", id: saying.id } };
}
