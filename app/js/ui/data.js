// Loads the readings (DESIGN §5.3, §5.15):
//   data/manifest.json        fetched no-store: {version, content_hash, withdrawn[],
//                             files: {content: "content.<h8>.json", search: "search.<h8>.json"}}
//                             ("content"/"search" at the top level are accepted too)
//   data/content.<h8>.json    days, sayings and registries, display fields only
//   data/search.<h8>.json     the Ask index (core/search.js), fetched on first use (Store.loadSearch)
// and wraps them in lookup helpers for the views.

import { asList } from "../core/search.js";
import { attribution } from "../core/citation.js";

export class DataMissingError extends Error {
  constructor(message) { super(message); this.name = "DataMissingError"; }
}

async function getJSON(url, init) {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`${res.status} for ${url}`);
  return res.json();
}

// Offline and the manifest cannot be fetched: use the newest data the
// service worker cached (cache names "neptic-fathers-data-<h8>").
async function fromCaches() {
  if (!("caches" in globalThis)) return null;
  const names = (await caches.keys()).filter((n) => n.startsWith("neptic-fathers-data-"));
  for (const name of names.reverse()) {
    const cache = await caches.open(name);
    const reqs = await cache.keys();
    const man = reqs.find((r) => /\/data\/manifest\.json$/.test(new URL(r.url).pathname));
    if (man) {
      const res = await cache.match(man);
      if (res) return res.json();
    }
    const content = reqs.find((r) => /\/data\/content\.[0-9a-f]{8}\.json$/.test(new URL(r.url).pathname));
    if (content) {
      const search = reqs.find((r) => /\/data\/search\.[0-9a-f]{8}\.json$/.test(new URL(r.url).pathname));
      const file = (r) => r && new URL(r.url).pathname.split("/").pop();
      return { version: null, withdrawn: [], files: { content: file(content), search: file(search) } };
    }
  }
  return null;
}

export async function loadData(base = document.baseURI) {
  const dataUrl = new URL("data/", base);
  let manifest = null;
  try {
    manifest = await getJSON(new URL("manifest.json", dataUrl), { cache: "no-store" });
  } catch {
    manifest = await fromCaches().catch(() => null);
  }
  if (!manifest) throw new DataMissingError("The readings have not been downloaded yet.");
  const files = manifest.files || manifest;
  const contentFile = files.content;
  const searchFile = files.search;
  if (!contentFile) throw new DataMissingError("The manifest names no content file.");
  const content = await getJSON(new URL(contentFile, dataUrl)).catch(() => { throw new DataMissingError("The readings could not be loaded."); });
  // The Ask index (search.<h8>.json) is only fetched when Ask or Search opens.
  const store = new Store(content, null, manifest);
  store.searchUrl = searchFile ? new URL(searchFile, dataUrl).href : null;
  return store;
}

const byId = (list) => new Map(asList(list).filter((r) => r && r.id).map((r) => [r.id, r]));

function withdrawnSet(manifest, content) {
  const raw = [...asList(manifest && manifest.withdrawn), ...asList(content && content.withdrawn)];
  return new Set(raw.map((w) => (typeof w === "string" ? w : w && w.id)).filter(Boolean));
}

export class Store {
  constructor(content, search, manifest = {}) {
    this.raw = content;
    this.search = search;
    this.manifest = manifest;
    this.version = manifest.version || content.version || null;
    this.withdrawn = withdrawnSet(manifest, content);
    this.days = byId(content.days);
    this.sayings = byId(content.sayings);
    this.saints = byId(content.saints);
    this.works = byId(content.works);
    this.translations = byId(content.translations);
    this.themes = byId(content.themes);
    this.paths = byId(content.paths);
    this.glossary = asList(content.glossary);
    this.siteText = content.site_text || {};
    this.scheduleState = content.schedule_state || { snapshots: [] };
    this.dayOfSaying = new Map();
    for (const d of this.days.values()) {
      for (const ref of d.sayings || []) this.dayOfSaying.set(typeof ref === "string" ? ref : ref.id, d.id);
    }
  }

  // Fetch the Ask index once (Ask and Search); null when it cannot be had,
  // in which case core/search.js builds the index from the content.
  loadSearch() {
    if (this.search) return Promise.resolve(this.search);
    if (!this._searchPromise) {
      this._searchPromise = (this.searchUrl ? getJSON(this.searchUrl) : Promise.resolve(null))
        .then((x) => { this.search = x; return x; })
        .catch(() => { this._searchPromise = null; return null; });
    }
    return this._searchPromise;
  }

  isLive(rec) {
    return Boolean(rec) && (rec.status == null || rec.status === "published") && !this.withdrawn.has(rec.id);
  }
  day(id) { return this.days.get(id) || null; }
  saying(id) { return this.sayings.get(id) || null; }
  saint(id) { return this.saints.get(id) || null; }
  theme(id) { return this.themes.get(id) || null; }
  work(id) { return this.works.get(id) || null; }

  liveDays() { return [...this.days.values()].filter((d) => this.isLive(d)); }
  mainSayings() { return [...this.sayings.values()].filter((s) => this.isLive(s) && (s.use == null || s.use === "main")); }

  sayingsOfDay(day) {
    return (day.sayings || []).map((ref) => {
      const id = typeof ref === "string" ? ref : ref.id;
      return { saying: this.saying(id), role: typeof ref === "string" ? null : ref.role, id };
    }).filter((x) => x.saying);
  }

  dayOf(saying) {
    const id = (saying.day && (typeof saying.day === "string" ? saying.day : saying.day.id)) || this.dayOfSaying.get(saying.id);
    return id ? this.day(id) : null;
  }

  // The person shown: the speaker when a host recounts, else the credited saint.
  person(saying) {
    return this.saint(saying.speaker) || this.saint(saying.saint) || null;
  }

  themeLabel(id) {
    const t = this.theme(id);
    return (t && t.label) || (id ? String(id).replace(/-/g, " ") : "");
  }

  // The primary theme a theme belongs to (itself for a primary theme).
  primaryOf(id) {
    let t = this.theme(id);
    const seen = new Set();
    while (t && t.parent && !seen.has(t.id)) { seen.add(t.id); t = this.theme(t.parent) || t; if (!t.parent) break; }
    return t ? t.id : id;
  }

  // The name shown for a saying: the person's name line, or the editors of an
  // editor-type work ("St Nicodemus and St Theophan", never the book's title).
  displayName(saying) {
    const p = this.person(saying);
    if (!p) return saying.saint;
    return attribution(p, { work: this.work(saying.work), fallbackName: saying.saint }).name;
  }

  daySaintNames(day) {
    return this.sayingsOfDay(day).map(({ saying }) => this.displayName(saying));
  }

  daySnapshot(day) {
    return { title: day.title, theme: this.themeLabel(day.theme), saints: this.daySaintNames(day) };
  }
}
