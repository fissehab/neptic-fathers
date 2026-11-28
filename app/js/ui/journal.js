// The journal box under a day (DESIGN §2.3, 02_ui_ux §11): one entry per
// {day, local date}, autosaved after 800 ms, earlier reflections on the same
// day collapsed below. It never counts entries and never says "you missed".

import { h } from "./dom.js";
import { shortDate } from "./format.js";
import { href } from "./blocks.js";
import * as journal from "../store/journal.js";
import { localDate } from "../store/db.js";

export const WARNING =
  "Your journal stays only on this device and is never uploaded. It is lost if you clear this website's data in your browser, uninstall the app, or change devices. Use Export to keep a copy.";

export function isIosSafariTab() {
  const ua = navigator.userAgent || "";
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia && window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  return ios && !standalone && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua);
}

export function safariHint() {
  return isIosSafariTab()
    ? h("p", { class: "note" }, "Tip: add the app to your Home Screen first (Share › Add to Home Screen). Safari may clear data kept by websites that are not installed.")
    : document.createComment("install hint not needed");
}

export function warningBox() {
  return h("p", { class: "warning", role: "note" }, WARNING);
}

async function requestPersistence() {
  try {
    if (navigator.storage && navigator.storage.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch { /* not supported */ }
}

// Renders the collapsed "Reflect in your journal" section for a day.
export function journalSection(store, day, { open = false, date = localDate() } = {}) {
  const details = h("details", { class: "journal", id: "journal" });
  if (open) details.open = true;
  const summary = h("summary", null, h("span", { class: "journal-title", role: "heading", "aria-level": "2" }, "Reflect in your journal"));
  const body = h("div", { class: "journal-body" });
  details.append(summary, body);

  const warnSlot = h("div");
  const label = h("label", { for: "journal-text", class: "sr-only" }, `Your reflection on ${day.title}`);
  const area = h("textarea", { id: "journal-text", rows: "6", placeholder: day.question || "Write a reflection", spellcheck: "true" });
  const status = h("span", { class: "note", "aria-hidden": "true" }, "");
  const row = h("div", { class: "journal-status" }, status, h("a", { href: href("journal"), class: "note" }, "Your journal ›"));
  const earlierSlot = h("div");
  body.append(warnSlot, label, area, row, safariHint(), earlierSlot);

  let timer = null;
  let firstEntry = false;
  journal.hasAny().then((any) => {
    firstEntry = !any;
    if (!any) warnSlot.append(warningBox());
  }).catch(() => warnSlot.append(warningBox()));
  journal.entryFor(day.id, date).then((e) => {
    if (e && !area.value) {
      area.value = e.text;
      status.textContent = "Saved on this device";
    }
  }).catch(() => { status.textContent = "This browser is blocking storage, so reflections cannot be saved here."; });

  const save = async () => {
    try {
      const rec = await journal.save({ dayId: day.id, localDate: date, text: area.value, snapshot: { title: day.title, theme: store.themeLabel(day.theme) } });
      status.textContent = rec ? "Saved on this device" : "";
      if (rec && firstEntry) { firstEntry = false; requestPersistence(); }
    } catch {
      status.textContent = "Could not save on this device.";
    }
  };
  area.addEventListener("input", () => {
    status.textContent = "Saving…";
    clearTimeout(timer);
    timer = setTimeout(save, 800);
  });
  area.addEventListener("blur", () => { if (timer) { clearTimeout(timer); timer = null; save(); } });

  journal.earlier(day.id, date).then((list) => {
    if (!list.length) return;
    const ul = h("ul", { class: "rows" });
    for (const e of list) ul.append(entryItem(e));
    earlierSlot.append(h("details", { class: "earlier" }, h("summary", null, "Earlier reflections on this day"), ul));
  }).catch(() => {});

  return details;
}

export function firstLines(text, n = 2) {
  const lines = String(text).split(/\n/).filter((l) => l.trim());
  const head = lines.slice(0, n).join(" ");
  return head.length > 160 ? `${head.slice(0, 160).replace(/\s+\S*$/, "")}…` : head;
}

// A read-only entry with [Open] to show it in full.
export function entryItem(e, { showTitle = false } = {}) {
  const full = h("p", { class: "entry-text", hidden: true }, e.text);
  const short = h("span", { class: "row-meta" }, firstLines(e.text));
  const open = h("button", { type: "button", class: "linkish", "aria-expanded": "false", on: { click: () => {
    const show = full.hidden;
    full.hidden = !show;
    short.hidden = show;
    open.textContent = show ? "Close" : "Open";
    open.setAttribute("aria-expanded", String(show));
  } } }, "Open");
  const title = e.snapshot && e.snapshot.title;
  return h("li", null,
    h("div", { class: "row" },
      h("span", { class: "row-meta" }, shortDate(e.local_date),
        showTitle && title ? [" · ", h("a", { href: href("day", { id: e.day_id }) }, title)] : null,
        e.from_backup ? " (from backup)" : null),
      short, full),
    open);
}
