"use strict";
const VERSION = "343b5a2a-648ce022";
const DATA_HASH = "343b5a2a";
const SHELL = "neptic-fathers-shell-" + VERSION;
const DATA = "neptic-fathers-data-" + DATA_HASH;
const AUDIO = "neptic-fathers-audio-v1";
const PRECACHE = ["./", "manifest.webmanifest", "routes.json", "sw-core.js", "css/app.css", "css/fonts.css", "css/logic.css", "css/tokens.css", "js/audio/AudioPlayer.js", "js/audio/RecordedProvider.js", "js/audio/SpeechProvider.js", "js/audio/cache.js", "js/audio/env.js", "js/audio/voices.js", "js/core/cardlayout.js", "js/core/citation.js", "js/core/coptic.js", "js/core/normalize.js", "js/core/roles.js", "js/core/schedule.js", "js/core/search.js", "js/core/speechtext.js", "js/core/sun.js", "js/store/backup.js", "js/store/db.js", "js/store/favorites.js", "js/store/history.js", "js/store/journal.js", "js/store/paths.js", "js/store/settings.js", "js/ui/app.js", "js/ui/blocks.js", "js/ui/card.js", "js/ui/data.js", "js/ui/dom.js", "js/ui/format.js", "js/ui/guide.js", "js/ui/highlight.js", "js/ui/install.js", "js/ui/journal.js", "js/ui/player.js", "js/ui/readpos.js", "js/ui/reminder.js", "js/ui/router.js", "js/ui/services.js", "js/ui/share.js", "js/ui/theme.js", "js/ui/themewords.js", "js/ui/time.js", "js/ui/views/browse.js", "js/ui/views/day.js", "js/ui/views/find.js", "js/ui/views/info.js", "js/ui/views/notebook.js", "js/ui/views/saying.js", "js/ui/views/settings.js", "js/ui/views/today.js", "fonts/eb-garamond-400-latin.woff2", "fonts/eb-garamond-italic-400-latin.woff2", "fonts/eb-garamond-semibold-italic-latin.woff2", "fonts/literata-italic-400-latin.woff2", "fonts/literata-roman-latin.woff2", "icons/icon-192.png", "icons/apple-touch-icon.png", "icons/badge-96.png", "guide/", "guide/guide.css"];
const DATA_FILES = ["data/manifest.json", "data/content.5a7d8290.json", "data/search.2c3bffef.json"];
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
return rel.startsWith("og/") || rel.startsWith("audio/");
}
let lastUpdateCheck = 0;
function revalidate() {
const now = Date.now();
if (now - lastUpdateCheck < 10 * 60 * 1000) return Promise.resolve();
lastUpdateCheck = now;
return self.registration.update().catch(() => {});
}
function offlineGuide() {
const page = "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\">" +
"<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>Install guide (offline)</title></head>" +
"<body><h1>You are offline</h1><p>The install guide needs a connection.</p>" +
"<p><a href=\"../\">Open The Neptic Fathers</a></p></body></html>";
return new Response(page, { status: 503, headers: { "content-type": "text/html; charset=utf-8" } });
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
if (networkOnly(url)) return;
const rel = url.pathname.slice(scopePath().length);
if (rel.startsWith("guide/")) {
event.respondWith(fetch(req).then((res) => {
if (res.ok) caches.open(SHELL).then((c) => c.put(req, res.clone())).catch(() => {});
return res;
}).catch(async () => (await caches.match(req, { ignoreSearch: true })) ||
(req.mode === "navigate" ? offlineGuide() : new Response("", { status: 503 }))));
return;
}
if (req.mode === "navigate") {
event.respondWith((async () => {
const shell = await caches.match(SHELL_PAGE, { cacheName: SHELL });
if (shell) {
event.waitUntil(revalidate());
return shell;
}
try {
return await fetch(req);
} catch {
return new Response("Offline", { status: 503, headers: { "content-type": "text/plain" } });
}
})());
return;
}
if (rel === "data/manifest.json") {
event.respondWith((async () => {
const hit = await caches.match(req, { cacheName: DATA, ignoreSearch: true });
if (hit) {
event.waitUntil(revalidate());
return hit;
}
try {
return await fetch(req, { cache: "no-store" });
} catch {
return (await caches.match(req, { ignoreSearch: true })) || new Response("{}", { status: 503 });
}
})());
return;
}
if (rel.startsWith("data/")) {
event.respondWith(caches.match(req).then((hit) => hit || fromNetworkThenCache(req, DATA)));
return;
}
event.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fromNetworkThenCache(req, null)));
});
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
if (await idbGet(db, "history", today)) return;
const sent = await idbGet(db, "kv", "reminder-sent");
if (sent && sent.value === today) return;
const content = await cachedContent();
if (!content || !self.NFCore) return;
const res = self.NFCore.dayFor(today, content, content.schedule_state || { snapshots: [] });
const text = res && res.dayId && reminderText(content, res.dayId);
if (!text) return;
const url = "./today/?day=" + encodeURIComponent(res.dayId) + "&date=" + today;
await self.registration.showNotification(text.title, {
body: text.body, tag: "daily-lesson", icon: "icons/icon-192.png", badge: "icons/badge-96.png", lang: "en",
data: { url, day: res.dayId, date: today },
});
await idbPut(db, "kv", { key: "reminder-sent", value: today });
})());
});
self.addEventListener("notificationclick", (event) => {
event.notification.close();
const scope = self.registration.scope;
let target = new URL((event.notification.data && event.notification.data.url) || "./today/", scope);
if (!target.href.startsWith(scope)) target = new URL("./today/", scope);
event.waitUntil((async () => {
const all = await self.clients.matchAll({ type: "window" });
const ours = all.filter((c) => c.url.startsWith(scope));
ours.sort((a, b) => Number(b.focused) - Number(a.focused));
for (const c of ours) {
try {
const nav = await c.navigate(target.href);
if (nav) return nav.focus();
} catch {   }
}
return self.clients.openWindow(target.href);
})());
});
