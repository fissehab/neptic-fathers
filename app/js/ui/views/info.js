// About, Credits and the "This page isn't here" view (DESIGN §2.3).

import { h } from "../dom.js";
import { ctx, href, pageTitle } from "../blocks.js";
import { installControl, isStandalone } from "../install.js";

// site_text.about may be a string, a list of paragraphs, or a list of
// {title, paragraphs} sections (written by the commentary stream).
function siteSections(value) {
  if (!value) return [];
  if (typeof value === "string") return [{ title: null, paragraphs: value.split(/\n\s*\n/) }];
  if (Array.isArray(value)) {
    if (value.every((x) => typeof x === "string")) return [{ title: null, paragraphs: value }];
    return value.map((s) => ({ title: s.title || s.heading || null, paragraphs: [].concat(s.paragraphs || s.text || []), links: [].concat(s.links || []), wide: !!s.wide, install: !!s.install }));
  }
  if (typeof value === "object") return siteSections(value.sections || value.paragraphs || Object.values(value).filter((x) => typeof x === "string"));
  return [];
}

// Each section is a card with a blue heading (as in LexiMaster's About page).
function sectionsInto(el, sections) {
  for (const s of sections) {
    if (s.install && isStandalone()) continue;   // already installed: no install card
    // A long section spans the page, its paragraphs side by side on a wide screen.
    const wide = s.wide && s.paragraphs.length > 1;
    const card = h("section", { class: wide ? "about-card about-wide" : "about-card" });
    if (s.title) card.append(h("h2", null, s.title));
    const body = wide ? h("div", { class: "about-cols" }) : card;
    for (const p of s.paragraphs) body.append(h("p", null, p));
    if (wide) card.append(body);
    // The install section: one-tap Install where the browser offers it, else the steps; always the guide.
    if (s.install) { card.append(installControl()); el.append(card); continue; }
    // Optional buttons (e.g. the code on GitHub). External links open in a new tab.
    const links = (s.links || []).filter((l) => l && l.label && l.href);
    if (links.length) {
      card.append(h("p", { class: "about-links" }, ...links.map((l) => {
        let external = false;
        try { external = new URL(l.href, location.href).origin !== location.origin; } catch { external = false; }
        return h("a", Object.assign({ class: "btn", href: l.href }, external ? { target: "_blank", rel: "noopener noreferrer" } : {}),
          l.label, external ? h("span", { class: "nf-sr" }, " (opens in a new tab)") : null);
      })));
    }
    el.append(card);
  }
}

export function renderAbout() {
  const store = ctx.store;
  const el = h("div", { class: "about-page" });
  el.append(pageTitle("About"));
  el.append(h("p", { class: "lede" }, "The Neptic Fathers: Daily Wisdom on Watchfulness and Purity of Heart."));
  const grid = h("div", { class: "about-grid" });
  const fromContent = siteSections(store && store.siteText && store.siteText.about);
  if (fromContent.length) {
    sectionsInto(grid, fromContent);
  } else {
    // Fallback when the content (site_text.about) is absent.
    sectionsInto(grid, [
      { title: "Nepsis", paragraphs: ["“Neptic” comes from the Greek nepsis: watchfulness, the sober attention of the heart that keeps guard over the thoughts and turns them to God in prayer."] },
      { title: "The neptic Fathers", paragraphs: ["The monks and teachers whose writings on watchfulness, prayer and purity of heart were gathered above all in the Philokalia. Each day this app sets several of their sayings side by side on one theme."] },
      { title: "Our words and theirs", paragraphs: ["The ‘For Meditation’ notes are written for this app as aids to reflection; only the quoted sayings are the words of the Fathers."] },
      { title: "Privacy", paragraphs: ["There is no account and no tracking. Your journal, favorites and history stay on this device and are never uploaded."] },
      { title: "Install it", paragraphs: ["The app installs from the browser, with no app store and no sign-up, and then works offline."], install: true },
    ]);
  }
  el.append(grid);
  el.append(h("p", { class: "about-foot" }, h("a", { href: href("credits") }, "Credits and translations ›")));
  return { el, title: "About", wide: true };
}

export function renderCredits() {
  const store = ctx.store;
  const el = h("div", { class: "prose" });
  el.append(pageTitle("Credits"));
  el.append(h("p", { class: "warning" }, "Please buy the full books. The excerpts here are short by design: they are an invitation to read the Fathers whole, in the translations named below."));
  el.append(h("h2", null, "The books quoted"));
  // One row per printed book (translation), named once with its translator and publisher; the texts quoted
  // from it are listed underneath (the Philokalia has many, most books one).
  const works = store ? [...store.works.values()] : [];
  const used = new Set(store ? [...store.sayings.values()].map((x) => x.work) : []);
  const books = new Map();
  for (const w of works) {
    const t = store.translations.get(w.translation);
    if (!t) continue;
    if (!books.has(t.id)) books.set(t.id, { t, works: [] });
    books.get(t.id).works.push(w);
  }
  const workLink = (w, cls) => {
    // One bad record degrades its own link (plain text), never the whole page.
    try { return h("a", { class: cls, href: href("work", { id: w.id }) }, w.title); }
    catch { return h("span", { class: cls }, w.title); }
  };
  const rows = h("ul", { class: "rows book-rows" });
  let pageNote = false;
  for (const { t, works: ws } of [...books.values()].sort((a, b) => (a.t.title || "").replace(/^The /, "").localeCompare((b.t.title || "").replace(/^The /, "")))) {
    if (t.page_note) pageNote = true;
    const shown = ws.filter((w) => used.has(w.id)).length ? ws.filter((w) => used.has(w.id)) : ws;
    shown.sort((a, b) => a.title.localeCompare(b.title));
    const parts = [t.translator && `Translated by ${t.translator}`, t.publisher, t.year && String(t.year)].filter(Boolean).join(", ");
    const single = shown.length === 1;
    const row = h("div", { class: "row" },
      // The book's own title; a book quoted in one text links straight to that text's page.
      single ? workLink({ ...shown[0], title: t.title || shown[0].title }, "row-title") : h("span", { class: "row-title" }, t.title || shown[0].title),
      h("span", { class: "row-meta" }, parts),
      h("span", { class: "row-meta" }, t.status === "public-domain" ? "Public domain" : "In copyright; quoted in short excerpts with thanks"),
      t.note ? h("span", { class: "row-meta" }, t.note) : null);
    if (!single) {
      row.append(h("details", { class: "book-texts" },
        h("summary", null, `${shown.length} texts quoted`),
        h("ul", null, ...shown.map((w) => h("li", null, workLink(w, "book-text"))))));
    }
    rows.append(h("li", null, row));
  }
  el.append(books.size ? rows : h("p", { class: "note" }, "The list of books appears once the readings are downloaded."));
  if (pageNote || works.some((w) => /arena|unseen|ladder/i.test(w.id))) {
    el.append(h("p", { class: "note" }, "For The Arena and Unseen Warfare, page numbers count pages in the digital edition used for this app; printed editions differ, so use the chapter. The Ladder of Divine Ascent is cited by step and paragraph; its “PDF p.” counts pages of the digital copy used here, not the 1959 printed edition."));
  }
  el.append(h("p", null, h("i", null, "Unseen Warfare"), " is St Nicodemus the Hagiorite’s reworking (1796) of Lorenzo Scupoli’s ", h("i", null, "Spiritual Combat"), ", later revised by St Theophan the Recluse (1886)."));
  el.append(h("h2", null, "Scripture"),
    h("p", null, "The Old Testament is quoted from Sir Lancelot Brenton’s translation of the Septuagint (1851), which is in the public domain, and the New Testament from the Revised Standard Version (RSV)."),
    h("p", null, "Scripture quotations from the New Testament are from the Revised Standard Version of the Bible, copyright © 1946, 1952, and 1971 the Division of Christian Education of the National Council of the Churches of Christ in the United States of America. Used by permission. All rights reserved."),
    h("p", null, "Psalms are numbered as in the Septuagint, with the Hebrew numbering (as in the RSV) in brackets."));
  el.append(h("h2", null, "Fonts"),
    h("p", null, "EB Garamond (The EB Garamond Project Authors) and Literata (The Literata Project Authors), both under the SIL Open Font License 1.1; ", h("a", { href: "fonts/LICENSES.md", "data-external": "" }, "licence details"), "."));
  return { el, title: "Credits" };
}

export function renderNotFound() {
  const el = h("div", { class: "offline-screen" });
  el.append(pageTitle("This page isn't here"), h("p", null, "The link may be old, or the page may have moved."), h("p", null, h("a", { class: "btn btn-primary", href: "./" }, "Go to Today")));
  return { el, title: "This page isn't here" };
}

export function renderWithdrawn(kind) {
  const el = h("div", { class: "offline-screen" });
  el.append(pageTitle(kind === "day" ? "This day is no longer available" : "This saying is no longer available"),
    h("p", null, "It has been withdrawn from the app."), h("p", null, h("a", { class: "btn btn-primary", href: "./" }, "Go to Today")));
  return { el, title: "No longer available" };
}
