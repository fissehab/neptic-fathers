// Settings (DESIGN §2.3): theme, evening theme, text size; voice, speed and
// default Listen mode through the audio module; the morning reminder
// (DESIGN §5.12); export, import, Erase all; version.

import { h, toast, confirmSheet, downloadBlob } from "../dom.js";
import { ctx, href, pageTitle } from "../blocks.js";
import { audio } from "../services.js";
import { reminderSupport, setReminder } from "../reminder.js";
import * as settings from "../../store/settings.js";
import * as backup from "../../store/backup.js";

function radios(name, legend, options, current, onChange) {
  const fs = h("fieldset", null, h("legend", null, legend));
  const wrap = h("div", { class: "choices" });
  for (const [value, label] of options) {
    const id = `${name}-${String(value).replace(/\W/g, "_")}`;
    const input = h("input", { type: "radio", name, id, value: String(value), checked: value === current });
    input.addEventListener("change", () => { if (input.checked) onChange(value); });
    wrap.append(h("label", { class: "choice", for: id }, input, h("span", null, label)));
  }
  fs.append(wrap);
  return fs;
}

export function renderSettings() {
  const el = h("div");
  el.append(pageTitle("Settings"));

  // ---- appearance
  el.append(radios("theme", "Theme", [["auto", "Auto"], ["light", "Light"], ["sepia", "Sepia"], ["dark", "Dark"]], settings.get("theme"), (v) => {
    settings.set("theme", v);
    evening.hidden = v !== "auto";
  }));
  const evening = radios("evening", "In the evening (about sunset to sunrise)", [["sepia", "Sepia"], ["dark", "Dark"], ["off", "No change"]], settings.get("eveningTheme"), (v) => settings.set("eveningTheme", v));
  evening.hidden = settings.get("theme") !== "auto";
  el.append(evening);
  // The day's theme words in the sayings (on by default).
  const hl = h("input", { type: "checkbox", id: "highlight-theme", checked: settings.get("highlightTheme") });
  hl.addEventListener("change", () => settings.set("highlightTheme", hl.checked));
  el.append(h("label", { class: "switch", for: "highlight-theme" }, hl, "Highlight the day's theme"));
  el.append(radios("textsize", "Text size", settings.TEXT_SIZES.map((s) => [s, `${s}%`]), settings.get("textSize"), (v) => settings.set("textSize", v)));

  // ---- listening (the audio module owns voice, speed and mode)
  const listen = h("fieldset", null, h("legend", null, "Listening"));
  const player = audio.player;
  if (player) {
    const voices = player.getVoices();
    if (voices.length) {
      const sel = h("select", { id: "voice" }, h("option", { value: "" }, "Best available voice"));
      const cur = player.getVoice();
      for (const v of voices) sel.append(h("option", { value: v.voiceURI, selected: v.voiceURI === cur }, `${v.name} (${v.lang})${v.local ? "" : " · needs internet"}`));
      sel.addEventListener("change", () => player.setVoice(sel.value || null));
      listen.append(h("div", { class: "field" }, h("label", { for: "voice" }, "Voice"), sel));
    } else {
      const note = player.availability().note;
      listen.append(h("p", { class: "note" }, note || "Voices are still loading. Open Settings again in a moment."));
    }
    const rates = [0.7, 0.8, 0.9, 1, 1.1, 1.25];
    const cur = player.getRate();
    listen.append(radios("rate", "Speed", rates.map((r) => [r, `${r}×`]), rates.reduce((a, b) => (Math.abs(b - cur) < Math.abs(a - cur) ? b : a)), (v) => player.setRate(v)));
    listen.append(radios("listenmode", "Listen plays", [["sayings", "Sayings only"], ["full", "Full lesson"]], player.getMode("day"), (v) => player.setMode(v, "day")));
  } else {
    listen.append(h("p", { class: "note" }, "Listening isn't available in this browser."));
  }
  el.append(listen);

  // ---- reminder
  el.append(reminderControls());

  // ---- install (only while the app is not installed)
  if (!isInstalled()) {
    el.append(h("section", { class: "settings-install", "aria-labelledby": "install-title" },
      h("h2", { class: "section-title", id: "install-title" }, "Install the app"),
      h("p", { class: "note" }, "Install The Neptic Fathers on this device to open it with one tap, read offline and keep your journal safe. The guide shows each step for iPhone, iPad, Android, Mac and Windows."),
      h("p", null, h("a", { class: "btn", href: "guide/" }, "Install guide"))));
  }

  // ---- data
  el.append(h("h2", { class: "section-title" }, "Your data"), dataControls());

  el.append(h("p", { class: "meta" }, `Version ${ctx.store && ctx.store.version ? ctx.store.version : "—"}`));
  el.append(h("p", { class: "day-links settings-links" }, h("a", { href: href("about") }, "About ›"), h("a", { href: href("credits") }, "Credits ›")));
  return { el, title: "Settings" };
}

// True when running as an installed app (home screen, dock or app window).
function isInstalled() {
  try {
    return (window.matchMedia && (matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: window-controls-overlay)").matches))
      || window.navigator.standalone === true;
  } catch { return false; }
}

function reminderControls() {
  const fs = h("fieldset", null, h("legend", null, "Morning reminder"));
  const sup = reminderSupport();
  if (!sup.supported) {
    fs.append(h("p", { class: "note" }, sup.note || "Free scheduled reminders are not available in this browser."));
    return fs;
  }
  const cur = settings.get("reminder");
  const input = h("input", { type: "checkbox", checked: cur.enabled });
  const time = h("input", { type: "time", id: "reminder-time", value: cur.time, step: "300" });
  const status = h("p", { class: "note" });
  fs.append(h("label", { class: "switch" }, input, "Remind me each morning"),
    h("div", { class: "field" }, h("label", { for: "reminder-time" }, "After"), time), status,
    h("p", { class: "note" }, sup.note || "Browsers decide the exact moment of a reminder."));
  const apply = async (enabled) => {
    const r = await setReminder({ enabled, time: time.value || "07:00" });
    input.checked = r.enabled;
    status.textContent = r.message || "";
  };
  input.addEventListener("change", () => apply(input.checked));
  time.addEventListener("change", () => { if (input.checked) apply(true); else settings.set("reminder", { enabled: false, time: time.value || "07:00" }); });
  return fs;
}

// Export, Import and Erase all; also used in the Journal pane.
export function dataControls({ compact = false } = {}) {
  const wrap = h("div");
  const withHistory = h("input", { type: "checkbox" });
  const exportBtn = h("button", { type: "button", class: "btn" }, "Export");
  const file = h("input", { type: "file", accept: "application/json,.json", class: "sr-only", id: compact ? "import-file-j" : "import-file", "aria-hidden": "true", tabindex: "-1" });
  const importBtn = h("button", { type: "button", class: "btn" }, "Import");
  exportBtn.addEventListener("click", async () => {
    try {
      const data = await backup.exportBackup({ includeHistory: withHistory.checked, appVersion: ctx.store && ctx.store.version });
      const name = backup.backupFileName();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const f = typeof File === "function" ? new File([blob], name, { type: "application/json" }) : null;
      if (f && navigator.canShare && navigator.canShare({ files: [f] })) {
        navigator.share({ files: [f], title: "The Neptic Fathers backup" }).catch((e) => { if (e && e.name !== "AbortError") downloadBlob(blob, name); });
      } else {
        downloadBlob(blob, name);
        toast("Backup saved");
      }
    } catch {
      toast("The backup could not be made on this device.");
    }
  });
  importBtn.addEventListener("click", () => file.click());
  file.addEventListener("change", async () => {
    const f = file.files && file.files[0];
    file.value = "";
    if (!f) return;
    try {
      const s = await backup.importBackup(await f.text());
      const added = s.journalAdded + s.journalConflicts;
      if (!added && !s.favoritesAdded && !s.historyAdded && !s.pathsUpdated) toast("Everything in this file is already here.");
      else toast(`Backup merged: ${added} journal ${added === 1 ? "entry" : "entries"}, ${s.favoritesAdded} ${s.favoritesAdded === 1 ? "favorite" : "favorites"} added.`);
      document.dispatchEvent(new CustomEvent("nf:data-changed"));
    } catch (e) {
      toast(e && e.name === "BackupError" ? e.message : "The backup could not be read.");
    }
  });
  wrap.append(h("label", { class: "switch" }, withHistory, "Include reading history in the export"),
    h("div", { class: "choices" }, exportBtn, importBtn, file),
    h("p", { class: "note" }, "Export saves your journal, favorites and reading-path positions to a file. Import merges a file into what is already here; nothing is overwritten."));
  if (!compact) {
    const erase = h("button", { type: "button", class: "btn btn-danger" }, "Erase all");
    erase.addEventListener("click", async () => {
      const ok = await confirmSheet("Erase all your data?", "This deletes your journal, favorites, history, path positions and settings from this device. It cannot be undone. Export first if you want a copy.", "Erase all");
      if (!ok) return;
      try {
        await backup.eraseAll();
        toast("Your data was erased from this device.");
        setTimeout(() => location.reload(), 900);
      } catch {
        toast("Could not erase. Close other tabs of this app and try again.");
      }
    });
    wrap.append(erase);
  }
  return wrap;
}
