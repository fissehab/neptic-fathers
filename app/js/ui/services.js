// The other streams' modules, imported by their DESIGN paths and guarded with
// feature checks, so a missing or failing module degrades one feature instead
// of the whole app:
//   core/schedule.js   dayFor, todayDay (calendar)
//   core/coptic.js     seasonsOn (calendar)
//   core/speechtext.js configure, displayUnits (audio)
//   audio/AudioPlayer.js getPlayer (audio); ui/player.js createListenUI (audio)
//   ui/share.js        configure, prepare, open, citation… (sharing)
//   ui/card.js         render, renderTheme, availability (sharing)

const loaded = {};

async function tryImport(name, path, check) {
  try {
    const m = await import(path);
    loaded[name] = check(m) ? m : null;
  } catch (err) {
    loaded[name] = null;
    console.warn(`[neptic-fathers] ${path} unavailable: ${err && err.message}`);
  }
  return loaded[name];
}

export async function loadServices() {
  await Promise.all([
    tryImport("schedule", "../core/schedule.js", (m) => typeof m.dayFor === "function"),
    tryImport("coptic", "../core/coptic.js", (m) => typeof m.seasonsOn === "function"),
    tryImport("speechtext", "../core/speechtext.js", (m) => typeof m.displayUnits === "function"),
    tryImport("audio", "../audio/AudioPlayer.js", (m) => typeof m.getPlayer === "function"),
    tryImport("playerUI", "./player.js", (m) => typeof m.createListenUI === "function"),
    tryImport("share", "./share.js", (m) => typeof m.open === "function" && typeof m.configure === "function"),
    tryImport("card", "./card.js", (m) => typeof m.render === "function"),
  ]);
  return loaded;
}

export const services = loaded;

// The app-wide Listen UI (player.js over AudioPlayer), created once content is in.
let listen = null;
let player = null;
export function setupAudio(content, dockEl) {
  if (!loaded.audio || !loaded.playerUI) return null;
  try {
    player = loaded.audio.getPlayer({ content });
    listen = loaded.playerUI.createListenUI({ player });
    listen.mountDock(dockEl);
    player.on("state", (e) => document.body.classList.toggle("has-dock", e.state !== "idle"));
  } catch (err) {
    console.warn("[neptic-fathers] Listen unavailable:", err);
    listen = null;
    player = null;
  }
  return listen;
}
export const audio = {
  get listen() { return listen; },
  get player() { return player; },
};

// Display units for <span data-block data-seg>, or null when speechtext is absent.
export function unitsFor(target, mode = "full") {
  if (!loaded.speechtext) return null;
  try { return loaded.speechtext.displayUnits(target, mode); } catch { return null; }
}

export function seasonsOn(date) {
  if (!loaded.coptic) return [];
  try {
    const r = loaded.coptic.seasonsOn(date);
    const list = Array.isArray(r) ? r : r && Array.isArray(r.seasons) ? r.seasons : [];
    return list.map((s) => (typeof s === "string" ? s : s && s.id)).filter(Boolean);
  } catch { return []; }
}
