// Today and /d/<id>/ (DESIGN §2.2, 02_ui_ux §2–3), top to bottom: date or
// "A day on <theme>", the theme label and title, "Three voices" (or "Five
// voices"), the day actions, the sayings (I-III or I-V), then context, For Meditation (our
// words, clearly separated), For Today, the journal and the links.

import { h, icon, ornament } from "../dom.js";
import { ctx, href, dayThemeWords, sayingHeading, sayingFigure, sayingActions, favButton, openShare, prepareShare, themeCardAvailable, dayRow } from "../blocks.js";
import { longDate, SEASON_LABELS, roleOrder, displayRef, TR_LABEL, credit } from "../format.js";
import { NUMERALS, countWordCap, sayingBlocks } from "../../core/roles.js";
import { credit as citeCredit } from "../../core/citation.js";
import { journalSection } from "../journal.js";
import { services, audio, unitsFor, seasonsOn } from "../services.js";
import * as history from "../../store/history.js";
import * as pathsStore from "../../store/paths.js";
import { localDate, shiftDate } from "../../store/db.js";
import * as settings from "../../store/settings.js";
import * as guide from "../guide.js";
import { installHint, canPrompt, promptInstall, onInstallChange, isInAppBrowser, isStandalone, IN_APP_TEXT } from "../install.js";

export function renderDay(day, { today = false, now = new Date(), pathId = null } = {}) {
  const store = ctx.store;
  const date = localDate(now);
  const target = { kind: "day", id: day.id, today };
  const units = unitsFor(target, "full") || {};
  const art = h("article", { class: "day", "data-day": day.id });
  if (today) { const intro = inAppNotice() || firstRunIntro((day.sayings || []).length); if (intro) art.append(intro); }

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

  // 3. Three (or five) voices.
  const sayings = orderSayings(store.sayingsOfDay(day));
  const count = sayings.length;
  const BLOCKS = sayingBlocks(count);
  const voices = h("p", { class: "voices" }, `${countWordCap(count)} voices: `);
  sayings.forEach(({ saying }, i) => {
    if (i) voices.append(" · ");
    voices.append(h("a", { href: `#s${i + 1}` }, store.displayName(saying)));
  });
  art.append(voices);

  // 4. Day actions: one quiet row (Listen, Save, Share),
  // so the first saying starts high on a phone (visual H6). The offline
  // status is a toast now, never a line on the page.
  const actions = h("div", { class: "day-actions quiet-actions", role: "group", "aria-label": "Day actions" });
  if (audio.listen) actions.append(audio.listen.buildListenControl(target));
  actions.append(favButton({ kind: "day", id: day.id, snapshot: store.daySnapshot(day), label: "Save day", className: "btn quiet-btn", text: "Save" }));
  actions.append(h("button", { type: "button", class: "btn quiet-btn", "aria-label": "Share day", on: { click: () => openShare({ kind: "day", id: day.id }) } },
    icon("share"), h("span", { class: "btn-label" }, "Share")));
  art.append(actions);
  prepareShare({ kind: "day", id: day.id });

  // 5–6. The sayings, separated by space and the gilt ornament.
  const section = h("div", { class: "sayings" });
  const themeWords = dayThemeWords(day);
  const feast = day.kind === "feast" && Boolean(day.feast_for);
  sayings.forEach(({ saying, role }, i) => {
    if (i) section.append(ornament());
    const block = BLOCKS[i];
    const isFeastCore = feast && i === 0 && (saying.speaker || saying.saint) === day.feast_for;
    const headId = `s${i + 1}-h`;
    const a = h("article", { class: "saying-block", id: `s${i + 1}`, "aria-labelledby": headId, "data-block": block });
    a.append(sayingHeading(saying, { position: i + 1, count, role: role || roleOrder(count)[i], feast: isFeastCore, id: headId }));
    a.append(sayingFigure(saying, { block, units: units[block], themeWords }));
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
    const c = credit(store, saying);
    if (p) ul.append(h("li", null, h("a", { href: href("saint", { id: p.id }) }, c.name), c.descriptor ? ` · ${c.descriptor}` : ""));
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

// Inside Facebook, Instagram, WhatsApp and the like the app cannot be installed (nor kept): say how to
// open it in the real browser, with a Copy link button. Closed for the rest of the visit.
function inAppNotice() {
  if (!isInAppBrowser() || isStandalone()) return null;
  try { if (sessionStorage.getItem("neptic-fathers:inAppClosed")) return null; } catch { /* storage blocked */ }
  const copy = h("button", { type: "button", class: "linkish" }, "Copy link");
  copy.addEventListener("click", async () => {
    const url = new URL(document.baseURI).href;
    try { await navigator.clipboard.writeText(url); copy.textContent = "Link copied"; }
    catch { copy.textContent = url.replace(/^https?:\/\//, ""); }
  });
  return guidanceCard("first-run in-app-note", "Open in your browser", [h("p", null, IN_APP_TEXT, " ", copy)],
    () => { try { sessionStorage.setItem("neptic-fathers:inAppClosed", "1"); } catch { /* storage blocked */ } }, "Close this note");
}

// The first-run note (ux M1): what the app is, once. Guidance is rationed to
// one piece a day (Addendum F); the install tip comes on a later day.
function firstRunIntro(count = 3) {
  if (!settings.get("introDismissed") && guide.claim("intro")) {
    return guidanceCard("first-run", "About this app",
      [h("p", null, `Each morning: one theme and ${countWordCap(count).toLowerCase()} sayings of the Fathers, with a short meditation. It works offline, and what you save stays on this device.`)],
      () => settings.set("introDismissed", true), "Close the introduction");
  }
  if (settings.get("introDismissed") || guide.wasShown("intro")) {
    const hint = installHint();
    if ((hint || canPrompt()) && !settings.readRaw("installTipDismissed") && guide.claim("install")) {
      const row = h("p", { class: "first-run-install" });
      const renderInstall = () => {
        row.replaceChildren(canPrompt()
          ? h("button", { type: "button", class: "linkish", on: { click: () => promptInstall() } }, "Install the app")
          : (installHint() || ""));
      };
      renderInstall();
      onInstallChange(renderInstall);
      return guidanceCard("first-run install-tip", "Install tip", [row], () => settings.writeRaw("installTipDismissed", true), "Close the install tip");
    }
  }
  return null;
}

function guidanceCard(cls, label, children, onClose, closeLabel) {
  const box = h("aside", { class: cls, "aria-label": label }, ...children);
  box.append(h("button", { type: "button", class: "first-run-close", "aria-label": closeLabel, on: { click: () => {
    onClose();
    const title = document.getElementById("day-title");
    box.remove();
    if (title) title.focus();
  } } }, "×"));
  return box;
}

// A heading the player highlights while it reads that block's lead
// (speechtext segment 0 with a display): data-block="X" data-seg="0".
function markLead(el, block, units) {
  const lead = audio.listen && (units[block] || []).find((u) => u.role === "lead" && u.seg === 0);
  if (lead) { el.dataset.block = block; el.dataset.seg = "0"; }
  return el;
}

// I, II, III (or I-V) in role order: core, deepening, application, or
// core, deepening, illumination, application, encouragement.
function orderSayings(list) {
  if (!list.every((x) => x.role)) return list;
  const order = roleOrder(list.length);
  return [...list].sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role));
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
// Scripture shows the quotation in italics with "(Ps 50:17 (51:17 Hebrew), Brenton LXX)" or "(Matthew 5:8, RSV)".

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
      const cite = `(${credit(store, rec).line})`;
      return { needle: null, nodes: () => [h("q", { class: "fathers-quote" }, rec.excerpt.text), " ", h("cite", null, cite)] };
    }
    const p = store.saint(f.saint);
    const w = store.work(f.work);
    // The same line 1 as a saying's citation, without a page.
    const ref = w ? citeCredit({ id: f.id, work: f.work, ref: f.ref || {}, excerpt: { page: {} } }, { person: p, work: w }).citation : (f.ref && f.ref.label);
    const parts = [p ? p.name_line : f.saint, ref].filter(Boolean).join(", ");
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
  sayings.forEach((s, i) => {
    const n = NUMERALS[i];
    const c = credit(store, s.saying);
    const label = `${c.name}${c.descriptorShort ? ` · ${c.descriptorShort}` : ""}`;
    ol.append(h("li", null, h("a", { href: `#s${i + 1}` }, h("span", { class: "n" }, n), label)));
  });
  if (day.meditation) ol.append(h("li", null, h("a", { href: "#meditation" }, h("span", { class: "n", "aria-hidden": "true" }, "❧"), "For Meditation")));
  if (day.question) ol.append(h("li", null, h("a", { href: "#question" }, h("span", { class: "n", "aria-hidden": "true" }, ""), "For Today")));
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
