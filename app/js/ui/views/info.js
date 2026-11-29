// About, Credits and the "This page isn't here" view (DESIGN §2.3).

import { h } from "../dom.js";
import { ctx, href, pageTitle } from "../blocks.js";

// site_text.about may be a string, a list of paragraphs, or a list of
// {title, paragraphs} sections (written by the commentary stream).
function siteSections(value) {
  if (!value) return [];
  if (typeof value === "string") return [{ title: null, paragraphs: value.split(/\n\s*\n/) }];
  if (Array.isArray(value)) {
    if (value.every((x) => typeof x === "string")) return [{ title: null, paragraphs: value }];
    return value.map((s) => ({ title: s.title || s.heading || null, paragraphs: [].concat(s.paragraphs || s.text || []), links: [].concat(s.links || []), wide: !!s.wide }));
  }
  if (typeof value === "object") return siteSections(value.sections || value.paragraphs || Object.values(value).filter((x) => typeof x === "string"));
  return [];
}

// Each section is a card with a blue heading (as in LexiMaster's About page).
function sectionsInto(el, sections) {
  for (const s of sections) {
    // A long section spans the page, its paragraphs side by side on a wide screen.
    const wide = s.wide && s.paragraphs.length > 1;
    const card = h("section", { class: wide ? "about-card about-wide" : "about-card" });
    if (s.title) card.append(h("h2", null, s.title));
    const body = wide ? h("div", { class: "about-cols" }) : card;
    for (const p of s.paragraphs) body.append(h("p", null, p));
    if (wide) card.append(body);
    // Optional buttons (e.g. the install guide, the code on GitHub). External links open in a new tab.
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
      { title: "The neptic Fathers", paragraphs: ["The monks and teachers whose writings on watchfulness, prayer and purity of heart were gathered above all in the Philokalia. Each day this app sets three of their sayings side by side on one theme."] },
      { title: "Our words and theirs", paragraphs: ["The ‘For Meditation’ notes are written for this app as aids to reflection; only the quoted sayings are the words of the Fathers."] },
      { title: "Privacy", paragraphs: ["There is no account and no tracking. Your journal, favorites and history stay on this device and are never uploaded."] },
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
  el.append(h("h2", null, "Translations quoted"));
  const works = store ? [...store.works.values()] : [];
  const rows = h("ul", { class: "rows" });
  let pageNote = false;
  for (const w of works.sort((a, b) => a.title.localeCompare(b.title))) {
    const t = store.translations.get(w.translation);
    if (!t) continue;
    if (t.page_note) pageNote = true;
    const parts = [t.translator && `Translated by ${t.translator}`, t.publisher, t.year && String(t.year)].filter(Boolean).join(", ");
    // One bad record degrades its own row (plain text), never the whole page.
    let link;
    try { link = h("a", { class: "row-title", href: href("work", { id: w.id }) }, w.title); }
    catch { link = h("span", { class: "row-title" }, w.title); }
    rows.append(h("li", null, h("div", { class: "row" },
      link,
      h("span", { class: "row-meta" }, parts),
      h("span", { class: "row-meta" }, t.status === "public-domain" ? "Public domain" : "In copyright; quoted in short excerpts with thanks"),
      t.note ? h("span", { class: "row-meta" }, t.note) : null)));
  }
  el.append(works.length ? rows : h("p", { class: "note" }, "The list of translations appears once the readings are downloaded."));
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
