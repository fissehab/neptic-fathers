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
    return value.map((s) => ({ title: s.title || s.heading || null, paragraphs: [].concat(s.paragraphs || s.text || []), links: [].concat(s.links || []) }));
  }
  if (typeof value === "object") return siteSections(value.sections || value.paragraphs || Object.values(value).filter((x) => typeof x === "string"));
  return [];
}

function sectionsInto(el, sections) {
  for (const s of sections) {
    if (s.title) el.append(h("h2", null, s.title));
    for (const p of s.paragraphs) el.append(h("p", null, p));
    // Optional buttons (e.g. the install guide, the code on GitHub). External links open in a new tab.
    const links = (s.links || []).filter((l) => l && l.label && l.href);
    if (links.length) {
      el.append(h("p", { class: "about-links" }, ...links.map((l) => {
        let external = false;
        try { external = new URL(l.href, location.href).origin !== location.origin; } catch { external = false; }
        return h("a", Object.assign({ class: "btn", href: l.href }, external ? { target: "_blank", rel: "noopener noreferrer" } : {}),
          l.label, external ? h("span", { class: "nf-sr" }, " (opens in a new tab)") : null);
      })));
    }
  }
}

export function renderAbout() {
  const store = ctx.store;
  const el = h("div", { class: "prose" });
  el.append(pageTitle("About"));
  el.append(h("p", { class: "lede" }, "The Neptic Fathers: Daily Wisdom on Watchfulness and Purity of Heart."));
  const fromContent = siteSections(store && store.siteText && store.siteText.about);
  if (fromContent.length) {
    sectionsInto(el, fromContent);
  } else {
    el.append(h("h2", null, "Nepsis"),
      h("p", null, "“Neptic” comes from the Greek ", h("i", { lang: "el-Latn" }, "nepsis"), ": watchfulness, the sober attention of the heart that keeps guard over the thoughts and turns them to God in prayer."),
      h("p", null, "The neptic Fathers are the monks and teachers, from the deserts of Egypt to Sinai, Syria, Mount Athos and Russia, whose writings on watchfulness, prayer and purity of heart were gathered above all in the Philokalia. Each day this app sets three of their sayings side by side on one theme."));
  }
  el.append(h("p", null, "The Fathers span the Eastern Orthodox and Coptic traditions."));
  // site_text.about (content) already carries the meditation note and the privacy
  // note; the built-in versions are only a fallback when that content is absent.
  if (!fromContent.length) {
    el.append(h("h2", null, "Our words and theirs"),
      h("p", null, "The ‘For Meditation’ notes are written for this app as aids to reflection; only the quoted sayings are the words of the Fathers."));
    el.append(h("h2", null, "Privacy"),
      h("p", null, "There is no account and no tracking, and the app makes no requests to anyone else. Your journal, favorites and history stay on this device and are never uploaded."));
  }
  el.append(h("h2", null, "How the text is checked"),
    h("p", null, "Every saying is checked word for word against the printed translation it comes from, and every Scripture quotation against Brenton’s Septuagint or the Revised Standard Version. The meditations await a priest’s review."));
  el.append(h("h2", null, "No streaks"),
    h("p", null, "There are no streaks, points or badges, and the app never tells you that you missed a day. The only record is a quiet private history."));
  el.append(h("p", null, h("a", { href: href("credits") }, "Credits and translations ›")));
  return { el, title: "About" };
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
