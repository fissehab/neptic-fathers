/* The Neptic Fathers service worker (DESIGN 5.15). A classic script; the build fills the
 * placeholders below and writes site/sw.js. Scope "./" (/neptic-fathers/).
 *
 * Caches (the origin fissehab.github.io is shared, so every name starts "neptic-fathers-"):
 *   neptic-fathers-shell-<version>  the app shell: HTML shell, CSS, JS, fonts, icons, web manifest
 *   neptic-fathers-data-<h8>        data/content.<h8>.json, data/search.<h8>.json, data/manifest.json
 *   neptic-fathers-audio-v1         recorded audio, filled on demand by the app (never precached here,
 *                                   never deleted here)
 * Install adds everything with cache: "no-cache". A new worker waits; the page sends
 * "SKIP_WAITING" only at a cold start or on a calm screen. Activate deletes only stale
 * neptic-fathers-shell-* and neptic-fathers-data-* caches.
 * Navigations are answered from the cached shell, so every /d/ and /s/ URL works offline
 * (pre-rendered pages are used when the network answers). OG images and /guide/ are network-only.
 */
"use strict";

const VERSION = "__VERSION__";
const DATA_HASH = "__DATA_HASH__";
const SHELL = "neptic-fathers-shell-" + VERSION;
const DATA = "neptic-fathers-data-" + DATA_HASH;
const AUDIO = "neptic-fathers-audio-v1";
const PRECACHE = __PRECACHE__;
const DATA_FILES = __DATA_FILES__;
const SHELL_PAGE = "./";
const OWNED = /^neptic-fathers-(shell|data)-/;

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const shell = await caches.open(SHELL);
    await shell.addAll(PRECACHE.map((u) => new Request(u, { cache: "no-cache" })));
    const data = await caches.open(DATA);
    await data.addAll(DATA_FILES.map((u) => new Request(u, { cache: "no-cache" })));
  })());
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING" || (event.data && event.data.type === "SKIP_WAITING")) self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => OWNED.test(n) && n !== SHELL && n !== DATA).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

function scopePath() {
  return new URL(self.registration.scope).pathname;
}

function networkOnly(url) {
  const rel = url.pathname.slice(scopePath().length);
  return rel.startsWith("og/") || rel.startsWith("guide/") || rel.startsWith("audio/");
}

async function fromNetworkThenCache(request, cacheName) {
  try {
    const res = await fetch(request);
    if (res.ok && cacheName) {
      const cache = await caches.open(cacheName);
      cache.put(request, res.clone());
    }
    return res;
  } catch (err) {
    const hit = await caches.match(request);
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(scopePath())) return;
  if (networkOnly(url)) return;          // the browser handles it (audio has its own cache)

  if (req.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res.ok) return res;
        const shell = await caches.match(SHELL_PAGE, { cacheName: SHELL });
        return shell || res;
      } catch {
        const shell = await caches.match(SHELL_PAGE, { cacheName: SHELL });
        if (shell) return shell;
        return new Response("Offline", { status: 503, headers: { "content-type": "text/plain" } });
      }
    })());
    return;
  }

  const rel = url.pathname.slice(scopePath().length);
  if (rel === "data/manifest.json") {
    // no-store from the network; the cached copy only when offline
    event.respondWith(fetch(req, { cache: "no-store" }).then((res) => {
      if (res.ok) caches.open(DATA).then((c) => c.put(req, res.clone()));
      return res.clone();
    }).catch(async () => (await caches.match(req)) || new Response("{}", { status: 503 })));
    return;
  }
  if (rel.startsWith("data/")) {
    event.respondWith(caches.match(req).then((hit) => hit || fromNetworkThenCache(req, DATA)));
    return;
  }
  event.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fromNetworkThenCache(req, null)));
});

/* Morning reminder (DESIGN 5.12), free option only. Where Periodic Background Sync exists the app
 * registers "daily-lesson". The worker reads {enabled, time} from IndexedDB "neptic-fathers", store
 * "kv", key "reminder" ({key, value: {enabled, time}}). After that time, if nothing was shown today
 * (no row for today in the "history" store), it shows today's theme plus the shortest of the three
 * sayings in full when it is 250 characters or less, otherwise the theme and the three names. The day
 * comes from the same schedule module, content_hash and snapshot as the page (sw-core.js, built from
 * app/js/core/schedule.js and coptic.js). A saying is never cut. Tapping opens ./today/. */
importScripts("sw-core.js");

function idbOpen() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open("neptic-fathers");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.onupgradeneeded = () => { r.transaction.abort(); reject(new Error("no database yet")); };
  });
}

function idbGet(db, store, key) {
  return new Promise((resolve) => {
    try {
      const req = db.transaction(store, "readonly").objectStore(store).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}

function idbPut(db, store, value) {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(store, "readwrite");
      tx.objectStore(store).put(value);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch { resolve(false); }
  });
}

function localISO(d) {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

async function cachedContent() {
  const cache = await caches.open(DATA);
  const file = DATA_FILES.find((u) => /content\.[0-9a-f]{8}\.json$/.test(u));
  const res = file && (await cache.match(file));
  return res ? res.json() : null;
}

function reminderText(content, dayId) {
  const byId = (list) => new Map((list || []).map((r) => [r.id, r]));
  const days = byId(content.days), sayings = byId(content.sayings), saints = byId(content.saints), themes = byId(content.themes);
  const day = days.get(dayId);
  if (!day) return null;
  const theme = (themes.get(day.theme) || {}).label || day.theme;
  const items = (day.sayings || []).map((r) => sayings.get(r.id)).filter(Boolean);
  const name = (s) => ((saints.get(s.speaker) || saints.get(s.saint) || {}).name_line) || s.saint;
  const shortest = items.slice().sort((a, b) => a.excerpt.text.length - b.excerpt.text.length)[0];
  if (shortest && shortest.excerpt.text.length <= 250) {
    return { title: theme + ": " + day.title, body: shortest.excerpt.text + " \u2014 " + name(shortest) };
  }
  return { title: theme + ": " + day.title, body: items.map(name).join(", ") };
}

self.addEventListener("periodicsync", (event) => {
  if (event.tag !== "daily-lesson") return;
  event.waitUntil((async () => {
    let db;
    try { db = await idbOpen(); } catch { return; }
    const kv = await idbGet(db, "kv", "reminder");
    const cfg = kv && kv.value;
    if (!cfg || !cfg.enabled) return;
    const now = new Date();
    const today = localISO(now);
    const [h, m] = String(cfg.time || "07:00").split(":").map(Number);
    if (now.getHours() * 60 + now.getMinutes() < h * 60 + (m || 0)) return;
    if (await idbGet(db, "history", today)) return;          // today's day was already shown
    const sent = await idbGet(db, "kv", "reminder-sent");
    if (sent && sent.value === today) return;
    const content = await cachedContent();
    if (!content || !self.NFCore) return;
    const res = self.NFCore.dayFor(today, content, content.schedule_state || { snapshots: [] });
    const text = res && res.dayId && reminderText(content, res.dayId);
    if (!text) return;
    await self.registration.showNotification(text.title, { body: text.body, tag: "daily-lesson", data: { url: "./today/", day: res.dayId, date: today } });
    await idbPut(db, "kv", { key: "reminder-sent", value: today });
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || "./today/", self.registration.scope).href;
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) {
      if ("focus" in c) { await c.navigate(target).catch(() => {}); return c.focus(); }
    }
    return self.clients.openWindow(target);
  })());
});
