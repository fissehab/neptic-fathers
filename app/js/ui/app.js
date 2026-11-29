// The Neptic Fathers: application entry (DESIGN §2, §5.15).
// Loads the readings and the other streams' modules, starts the router over
// app/routes.json, renders each view into <main>, keeps Today in step with
// the local date, and registers the service worker.

import { h, clear, toast, listenForAnnouncements } from "./dom.js";
import { createRouter, History } from "./router.js";
import { loadData, DataMissingError } from "./data.js";
import { loadServices, services, setupAudio, audio } from "./services.js";
import { ctx } from "./blocks.js";
import { initTheme } from "./theme.js";
import { renderDay } from "./views/day.js";
import { resolveToday } from "./views/today.js";
import { renderSaying } from "./views/saying.js";
import { renderExplore, renderTheme, renderSaint, renderWork, renderScripture, renderPaths, renderPath, renderLives, renderGlossary } from "./views/browse.js";
import { renderSearch, renderAsk } from "./views/find.js";
import { renderNotebook, renderFavorites, renderJournal, renderHistory } from "./views/notebook.js";
import { renderSettings } from "./views/settings.js";
import { renderAbout, renderCredits, renderNotFound, renderWithdrawn } from "./views/info.js";
import { localDate } from "../store/db.js";
import { nextMidnightLocal } from "./time.js";
import { initInstall } from "./install.js";
import * as settings from "../store/settings.js";
import * as guide from "./guide.js";
import { savePosition, positionOf } from "./readpos.js";

const main = document.getElementById("main");
const side = document.getElementById("side");
const shell = document.getElementById("app");
const APP_NAME = "The Neptic Fathers";

let current = { cleanup: null, detachAudio: null, view: null, date: null, match: null };
let firstLaunch = false;
let midnightTimer = null;

// ------------------------------------------------------------ views

const VIEWS = {
  async today(m) {
    const now = new Date();
    const notified = m.query.day ? { day: m.query.day, date: m.query.date || null } : null;
    const { day } = await resolveToday(now, { notified });
    if (notified) {
      // Drop ?day=&date= once used, so a reload or a share never repeats it.
      const u = new URL(location.href);
      u.searchParams.delete("day");
      u.searchParams.delete("date");
      history.replaceState(history.state, "", u.pathname + u.search + u.hash);
    }
    if (!day) return { el: h("div", { class: "offline-screen" }, h("h1", { tabindex: "-1" }, "No readings yet"), h("p", null, "The readings have not been published yet.")), title: "Today" };
    current.date = localDate(now);
    return renderDay(day, { today: true, now, pathId: m.query.path || null });
  },
  day(m) {
    const store = ctx.store;
    if (store.withdrawn.has(m.params.id)) return renderWithdrawn("day");
    const day = store.day(m.params.id);
    if (!day || !store.isLive(day)) return null;
    return renderDay(day, { today: false, pathId: m.query.path || null });
  },
  saying(m) {
    const store = ctx.store;
    if (store.withdrawn.has(m.params.id)) return renderWithdrawn("saying");
    const s = store.saying(m.params.id);
    if (!s || !store.isLive(s) || (s.use && s.use !== "main")) return null;
    return renderSaying(s);
  },
  explore: (m) => renderExplore(m.query),
  theme: (m) => renderTheme(m.params.id),
  saint: (m) => renderSaint(m.params.id),
  work: (m) => renderWork(m.params.id),
  scripture: (m) => renderScripture(m.params.book),
  path: (m) => renderPath(m.params.id),
  paths: () => renderPaths(),
  lives: () => renderLives(),
  glossary: () => renderGlossary(),
  search: (m) => renderSearch(m.query),
  ask: (m) => renderAsk(m.query),
  notebook: () => renderNotebook(),
  favorites: (m) => renderFavorites(m.query),
  journal: (m) => renderJournal(m.query),
  history: () => renderHistory(),
  settings: () => renderSettings(),
  about: () => renderAbout(),
  credits: () => renderCredits(),
  notfound: () => renderNotFound(),
};

function setHead(m, result) {
  document.title = result.title && m.view !== "today" ? `${result.title} · ${APP_NAME}` : APP_NAME;
  const robots = document.querySelector('meta[name="robots"]');
  const canonical = document.querySelector('link[rel="canonical"]');
  if (robots) {
    if (!robots.dataset.initial) robots.dataset.initial = (m.route && m.route.noindex) ? "index" : (robots.getAttribute("content") || "index");
    robots.setAttribute("content", m.route && m.route.noindex ? "noindex" : robots.dataset.initial);
  }
  // /today/ is never shared: its canonical becomes the day it resolved to.
  if (canonical && m.view === "today" && result.target) {
    canonical.setAttribute("href", new URL(ctx.router.href("day", { id: result.target.id }), document.baseURI).href);
  }
}

function setTabs(tab) {
  for (const a of document.querySelectorAll(".tab")) {
    if (a.dataset.tab === tab) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
}

async function onRoute(m, opts = {}) {
  window.dispatchEvent(new CustomEvent("neptic:navigate", { detail: { view: m.view } }));
  if (current.detachAudio) { current.detachAudio(); current.detachAudio = null; }
  if (current.cleanup) { try { current.cleanup(); } catch { /* ignore */ } current.cleanup = null; }
  rememberPosition();
  const render = VIEWS[m.view] || VIEWS.notfound;
  let result;
  try {
    result = (await render(m)) || VIEWS.notfound(m);
  } catch (err) {
    console.error(err);
    result = VIEWS.notfound(m);
  }
  if (!result.el) result = VIEWS.notfound(m);
  clear(main);
  main.append(result.el);
  main.removeAttribute("data-prerendered");
  clear(side);
  if (result.side) { side.append(result.side); shell.classList.add("with-side"); }
  else shell.classList.remove("with-side");
  shell.classList.toggle("wide-page", !!result.wide);
  setTabs(m.tab);
  setHead(m, result);
  const dayId = result.target && result.target.kind === "day" ? result.target.id : null;
  current = { ...current, cleanup: result.cleanup || null, view: m.view, match: m, dayId };
  if (m.view !== "today") current.date = null;
  if (result.target && audio.listen) current.detachAudio = audio.listen.attach(main, result.target);

  if (opts.scrollTo) {
    const target = document.getElementById(opts.scrollTo.slice(1));
    if (target) target.scrollIntoView();
  } else {
    // Back on a day read before: where the reader left it (Addendum F), never
    // on a day's first open; instant, so reduced motion is respected.
    const y = dayId ? positionOf(dayId) : null;
    if (y) window.scrollTo({ top: y, left: 0, behavior: "instant" });
    else if (!opts.pop) window.scrollTo(0, 0);
  }
  if (!opts.initial && result.focus && result.focus.isConnected) {
    // Ask and Search: after a submit, land on the results (ux M6), not the form.
    result.focus.focus({ preventScroll: false });
  } else if (!opts.initial) {
    const h1 = main.querySelector("h1");
    if (h1) { if (!h1.hasAttribute("tabindex")) h1.setAttribute("tabindex", "-1"); h1.focus({ preventScroll: true }); }
  }
  maybeActivateUpdate();
}

// The scroll offset of the day being left (and on hiding the page).
function rememberPosition() {
  if (current.dayId) savePosition(current.dayId, window.scrollY);
}

// ------------------------------------------------------------ the local date

function scheduleMidnight() {
  clearTimeout(midnightTimer);
  const ms = nextMidnightLocal(new Date()).getTime() - Date.now() + 1000;
  midnightTimer = setTimeout(() => { recheckDate(); scheduleMidnight(); }, Math.min(ms, 2 ** 31 - 1));
}

function recheckDate() {
  if (current.view === "today" && current.date && current.date !== localDate(new Date())) {
    const typing = document.activeElement && document.activeElement.tagName === "TEXTAREA";
    if (!typing && !(audio.player && audio.player.state === "playing")) onRoute(current.match, { initial: true });
  }
}

// ------------------------------------------------------------ service worker

let registration = null;
let coldStart = true;

function calmMoment() {
  const busy = (audio.player && audio.player.state !== "idle") ||
    (document.activeElement && ["TEXTAREA", "INPUT"].includes(document.activeElement.tagName)) || document.querySelector("dialog[open]");
  return !busy && ["today", "explore", "notebook", "settings", "about", "credits"].includes(current.view);
}

// A new worker waits; SKIP_WAITING is sent only at a cold start or on a calm screen.
function maybeActivateUpdate() {
  if (!registration || !registration.waiting) { coldStart = false; return; }
  if (coldStart || calmMoment()) registration.waiting.postMessage("SKIP_WAITING");
  coldStart = false;
}

// "Ready to read offline": once per install, at the top, never over the words.
function offlineReady() {
  firstLaunch = false;
  if (settings.get("offlineReadyShown")) return;
  // One piece of guidance a day: if another was shown today, this waits.
  if (!guide.claim("offline")) return;
  settings.set("offlineReadyShown", true);
  toast("Ready to read offline", { place: "top" });
}

async function registerWorker() {
  if (!("serviceWorker" in navigator)) return;
  firstLaunch = !navigator.serviceWorker.controller;
  try {
    registration = await navigator.serviceWorker.register("sw.js", { scope: "./" });
    if (!registration) throw new Error("service worker unavailable");
  } catch {
    registration = null;
    firstLaunch = false;
    return;
  }
  registration.addEventListener("updatefound", () => {
    const w = registration.installing;
    if (w) w.addEventListener("statechange", () => { if (w.state === "installed") maybeActivateUpdate(); });
  });
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (firstLaunch) offlineReady(); });
  navigator.serviceWorker.ready.then(() => { if (navigator.serviceWorker.controller && !settings.get("offlineReadyShown")) offlineReady(); });
}

// ------------------------------------------------------------ boot

function offlineScreen(retry) {
  clear(main);
  const btn = h("button", { type: "button", class: "btn btn-primary", on: { click: retry } }, "Try again");
  main.append(h("div", { class: "offline-screen" },
    h("h1", { tabindex: "-1" }, "Connect once to download the readings"),
    h("p", null, "The app needs an internet connection the first time, to keep the readings for offline use. After that it works without one."),
    btn));
  const onOnline = () => { removeEventListener("online", onOnline); retry(); };
  addEventListener("online", onOnline);
}

async function boot() {
  initTheme();
  initInstall();
  listenForAnnouncements();
  // After "load", so the worker's precache does not compete with the content file.
  if (document.readyState === "complete") registerWorker();
  else addEventListener("load", registerWorker, { once: true });
  let routesDoc;
  try {
    const [r] = await Promise.all([fetch(new URL("routes.json", document.baseURI)).then((x) => x.json()), loadServices()]);
    routesDoc = r;
  } catch {
    return offlineScreen(boot);
  }
  let store;
  try {
    store = await loadData();
  } catch (err) {
    if (err instanceof DataMissingError || !navigator.onLine) return offlineScreen(boot);
    throw err;
  }
  const router = createRouter(routesDoc);
  ctx.store = store;
  ctx.router = router;
  const content = store.raw;
  if (services.share) {
    try {
      services.share.configure({ saints: content.saints, works: content.works, translations: content.translations, themes: content.themes, sayings: content.sayings, days: content.days });
    } catch (err) { console.warn("[neptic-fathers] share.configure failed:", err); }
  }
  setupAudio(content, document.getElementById("dock"));
  const hist = History(router, onRoute);
  ctx.history = hist;
  hist.start();

  scheduleMidnight();
  let lastUpdateCheck = Date.now();
  const onReturn = () => {
    recheckDate();
    // At most once an hour, so flipping between apps does not refetch sw.js.
    if (registration && Date.now() - lastUpdateCheck > 3600_000) {
      lastUpdateCheck = Date.now();
      registration.update().catch(() => {});
    }
  };
  document.addEventListener("visibilitychange", () => { if (!document.hidden) onReturn(); else rememberPosition(); });
  addEventListener("pagehide", rememberPosition);
  addEventListener("focus", recheckDate);
  addEventListener("pageshow", (e) => { if (e.persisted) onReturn(); });
  document.addEventListener("nf:data-changed", () => { if (["favorites", "journal", "history", "notebook"].includes(current.view)) onRoute(current.match, { initial: true }); });
}

boot().catch((err) => {
  console.error(err);
  clear(main);
  main.append(h("div", { class: "offline-screen" }, h("h1", null, "Something went wrong"), h("p", null, "Please reload the page."),
    h("button", { type: "button", class: "btn", on: { click: () => location.reload() } }, "Reload")));
});
