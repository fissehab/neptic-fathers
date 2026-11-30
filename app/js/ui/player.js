// player.js — Listen controls, the docked player and sentence highlighting.
//
// Used by the views (front end) through createListenUI():
//
//   const listen = createListenUI({ player });
//   listen.mountDock(document.querySelector("#player-dock-slot"));
//   const control = listen.buildListenControl({kind: "day", id, today: true});
//   dayActions.prepend(control);
//   sayingFigure.append(listen.buildSayingButton(sayingId));
//   listen.renderBlock(blockquoteEl, "s1", units.s1);      // spans from speechtext
//   const detach = listen.attach(viewEl, target);          // on view render
//   detach();                                              // on leaving the view
//
// Spans carry data-block and data-seg; the sentence being read gets the
// class "is-speaking" and its block container (an element with data-block
// and no data-seg) gets "is-listening". The view scrolls only if that
// sentence leaves the screen, and never while the reader is scrolling.
//
// Playback stops on navigation: attach()'s detach function, "popstate", and
// the "neptic:navigate" window event (dispatched by the router) all call
// stop(); the AudioPlayer itself stops on "pagehide" and pauses speech when
// the page is hidden.

import { displayUnits } from "../core/speechtext.js";
import { SAYING_BLOCKS, NUMERALS } from "../core/roles.js";

export const RATES = [0.7, 0.8, 0.9, 1.0, 1.1, 1.25];
const NUMERAL = Object.fromEntries(SAYING_BLOCKS.map((b, i) => [b, NUMERALS[i]]));

function fmtRate(r) {
  return `${Number(r).toFixed(2).replace(/0$/, "").replace(/\.0$/, ".0")}×`;
}

export function createListenUI({ player, doc = globalThis.document, win = globalThis.window } = {}) {
  if (!player) throw new Error("createListenUI needs a player");
  let dock = null;
  let view = null;
  let viewTarget = null;
  let lastSpoken = null;
  let lastBlockEl = null;
  let lastUserScroll = 0;
  const controls = new Set();
  let attachGen = 0;
  const unsubs = [];

  const el = (tag, attrs = {}, text = null) => {
    const e = doc.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === true) e.setAttribute(k, "");
      else if (v != null && v !== false) e.setAttribute(k, String(v));
    }
    if (text != null) e.textContent = text;
    return e;
  };

  // ---- highlighting -------------------------------------------------------

  function clearHighlight() {
    if (lastSpoken) lastSpoken.classList.remove("is-speaking");
    if (lastBlockEl) lastBlockEl.classList.remove("is-listening");
    lastSpoken = null;
    lastBlockEl = null;
  }

  function blockContainer(root, block) {
    const all = root.querySelectorAll(`[data-block="${block}"]`);
    for (const e of all) if (!e.hasAttribute("data-seg")) return e;
    return null;
  }

  function reducedMotion() {
    try { return !!(win && win.matchMedia && win.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch { return false; }
  }

  function maybeScroll(target) {
    if (!target || typeof target.getBoundingClientRect !== "function") return;
    if (Date.now() - lastUserScroll < 1500) return;
    const r = target.getBoundingClientRect();
    const h = (win && win.innerHeight) || 0;
    const dockH = dock && !dock.hidden && typeof dock.getBoundingClientRect === "function" ? dock.getBoundingClientRect().height : 0;
    if (!h || (r.top >= 0 && r.bottom <= h - dockH)) return;
    if (typeof target.scrollIntoView === "function") {
      target.scrollIntoView({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
    }
  }

  function highlight({ block, seg }) {
    if (dock) dock.querySelector('[data-role="label"]').textContent = player.label();
    if (!view) return;
    const sameTarget = viewTarget && player.target && (player.target.kind === "saying" || player.target.id === viewTarget.id);
    if (!sameTarget) return;
    const span = view.querySelector(`[data-block="${block}"][data-seg="${seg}"]`);
    const box = blockContainer(view, block);
    if (lastSpoken && lastSpoken !== span) lastSpoken.classList.remove("is-speaking");
    if (lastBlockEl && lastBlockEl !== box) lastBlockEl.classList.remove("is-listening");
    if (span) span.classList.add("is-speaking");
    if (box) box.classList.add("is-listening");
    lastSpoken = span;
    lastBlockEl = box;
    maybeScroll(span || box);
  }

  // ---- dock ---------------------------------------------------------------

  function mountDock(container) {
    dock = el("div", { class: "player-dock", role: "region", "aria-label": "Listening", hidden: true });
    const prev = el("button", { type: "button", class: "player-prev", "data-action": "prev", "aria-label": "Previous section" }, "⏮");
    const toggle = el("button", { type: "button", class: "player-toggle", "data-action": "toggle", "aria-label": "Pause" }, "❚❚");
    const next = el("button", { type: "button", class: "player-next", "data-action": "next", "aria-label": "Next section" }, "⏭");
    const stop = el("button", { type: "button", class: "player-stop", "data-action": "stop", "aria-label": "Stop" }, "■");
    const label = el("span", { class: "player-label", "data-role": "label" }, "");
    const rate = el("button", { type: "button", class: "player-rate", "data-action": "rate", "aria-label": `Speed, ${fmtRate(player.getRate())}` }, fmtRate(player.getRate()));
    prev.addEventListener("click", () => player.prev());
    next.addEventListener("click", () => player.next());
    toggle.addEventListener("click", () => player.toggle());
    stop.addEventListener("click", () => {
      // The dock hides on Stop: hand focus back to the Listen button that
      // started playback, so keyboard users keep their place (ux H4).
      const back = [...controls].find((c) => isCurrent(c.target) && c.play.isConnected && !c.play.hidden);
      player.stop();
      const target = back ? back.play : doc.querySelector("main h1");
      if (target && typeof target.focus === "function") {
        if (!back && !target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
        target.focus();
      }
    });
    rate.addEventListener("click", () => {
      const cur = player.getRate();
      const i = RATES.findIndex((r) => Math.abs(r - cur) < 0.001);
      const v = player.setRate(RATES[(i + 1) % RATES.length]);
      rate.textContent = fmtRate(v);
      rate.setAttribute("aria-label", `Speed, ${fmtRate(v)}`);
    });
    dock.append(prev, toggle, next, stop, label, rate);
    if (container) container.append(dock);
    syncDock();
    return dock;
  }

  function syncDock() {
    if (!dock) return;
    const s = player.state;
    dock.hidden = s === "idle";
    const toggle = dock.querySelector('[data-action="toggle"]');
    const playing = s === "playing";
    toggle.textContent = playing ? "❚❚" : "▶";
    toggle.setAttribute("aria-label", playing ? "Pause" : "Resume");
    const single = player.mode === "saying";
    dock.querySelector('[data-action="prev"]').hidden = single;
    dock.querySelector('[data-action="next"]').hidden = single;
    dock.querySelector('[data-role="label"]').textContent = player.label();
    dock.querySelector('[data-action="rate"]').textContent = fmtRate(player.getRate());
    dock.querySelector('[data-action="rate"]').setAttribute("aria-label", `Speed, ${fmtRate(player.getRate())}`);
  }

  // ---- Listen controls ----------------------------------------------------

  /** [Listen ▾ Full lesson / Sayings only] for a day; [Listen] for a saying. */
  function buildListenControl(target) {
    const wrap = el("div", { class: "listen", role: "group", "aria-label": "Listen", "data-listen-control": target.kind });
    const play = el("button", { type: "button", class: "listen-play", "data-listen-play": true, "data-glyph": true });
    play.append(el("span", { class: "listen-glyph", "aria-hidden": "true" }, "▷"), el("span", { class: "listen-label" }, "Listen"));
    wrap.append(play);
    const note = el("p", { class: "listen-note", "data-listen-note": true, hidden: true });
    let menu = null;
    let more = null;
    if (target.kind === "day") {
      more = el("button", { type: "button", class: "listen-more", "aria-haspopup": "menu", "aria-expanded": "false",
        "aria-label": "Listen options" }, "▾");
      menu = el("div", { class: "listen-menu", role: "menu", hidden: true });
      // The mode last chosen from a day view comes first (Addendum F).
      const order = player.getMode("day") === "full" ? [["full", "Full lesson"], ["sayings", "Sayings only"]] : [["sayings", "Sayings only"], ["full", "Full lesson"]];
      const items = order.map(([mode, text]) => {
        const b = el("button", { type: "button", role: "menuitemradio", "data-listen-mode": mode,
          "aria-checked": String(player.getMode("day") === mode) }, text);
        b.addEventListener("click", () => {
          player.setMode(mode, "day");
          for (const x of items) x.setAttribute("aria-checked", String(x === b));
          setOpen(false);
          player.play(target, mode);
        });
        return b;
      });
      menu.append(...items);
      // The menu pattern (ux M4): opens on the checked item, arrows move,
      // Escape or a click outside closes it and returns focus to ▾.
      const setOpen = (open, focusMore = false) => {
        menu.hidden = !open;
        more.setAttribute("aria-expanded", String(open));
        const focus = (n) => { if (n && typeof n.focus === "function") n.focus(); };
        if (open) {
          focus(items.find((x) => x.getAttribute("aria-checked") === "true") || items[0]);
          if (typeof doc.addEventListener === "function") doc.addEventListener("pointerdown", outside, true);
        } else {
          if (typeof doc.removeEventListener === "function") doc.removeEventListener("pointerdown", outside, true);
          if (focusMore) focus(more);
        }
      };
      const outside = (e) => { if (typeof wrap.contains === "function" && !wrap.contains(e.target)) setOpen(false); };
      more.addEventListener("click", () => setOpen(menu.hidden));
      menu.addEventListener("keydown", (e) => {
        const i = items.indexOf(doc.activeElement);
        if (e.key === "Escape") { e.preventDefault(); setOpen(false, true); }
        else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length].focus();
        } else if (e.key === "Home") { e.preventDefault(); items[0].focus(); }
        else if (e.key === "End") { e.preventDefault(); items[items.length - 1].focus(); }
        else if (e.key === "Tab") setOpen(false);
      });
      for (const x of items) x.setAttribute("tabindex", "-1");
      wrap.append(more, menu);
    }
    play.addEventListener("click", () => {
      if (isCurrent(target) && player.state === "playing") { player.pause(); return; }
      if (isCurrent(target) && player.state === "paused") { player.resume(); return; }
      player.play(target, target.kind === "day" ? player.getMode("day") : undefined);
    });
    wrap.append(note);
    const c = { wrap, play, more, menu, note, target, born: attachGen };
    controls.add(c);
    syncControl(c);
    applyAvailability();
    return wrap;
  }

  /** The per-saying ▷ button. */
  function buildSayingButton(id, { label = false } = {}) {
    const target = { kind: "saying", id };
    const b = el("button", { type: "button", class: "listen-saying", "data-listen-saying": id,
      "aria-label": "Listen to this saying", "data-glyph": true });
    b.append(el("span", { class: "listen-glyph", "aria-hidden": "true" }, "▷"));
    if (label) b.append(el("span", { class: "listen-label", "aria-hidden": "true" }, "Listen"));
    b.addEventListener("click", () => {
      if (isCurrent(target) && player.state === "playing") { player.pause(); return; }
      if (isCurrent(target) && player.state === "paused") { player.resume(); return; }
      player.play(target);
    });
    const c = { wrap: b, play: b, target, note: null, born: attachGen, withLabel: label };
    controls.add(c);
    syncControl(c);
    applyAvailability();
    return b;
  }

  function isCurrent(target) {
    const t = player.target;
    return !!(t && t.kind === target.kind && t.id === target.id);
  }

  function syncControl(c) {
    const current = isCurrent(c.target);
    const playing = current && player.state === "playing";
    const label = playing ? "Pause" : current && player.state === "paused" ? "Resume" : null;
    // The glyph follows the state: ▷ to start or resume, ❚❚ while it plays.
    const glyph = c.play.querySelector(".listen-glyph");
    if (glyph) glyph.textContent = playing ? "❚❚" : "▷";
    c.play.setAttribute("data-state", playing ? "playing" : label ? "paused" : "idle");
    const text = c.play.querySelector(".listen-label");
    if (c.target.kind === "day") {
      if (text) text.textContent = label || "Listen";
      else c.play.textContent = label || "Listen";
    } else {
      if (text) text.textContent = label || "Listen";
      c.play.setAttribute("aria-label", label ? `${label} this saying` : "Listen to this saying");
    }
    c.play.setAttribute("aria-pressed", String(playing));
  }

  let availability = { state: "loading", note: null };

  function applyAvailability() {
    const { state, note } = availability;
    for (const c of controls) {
      const hide = state === "no-voice" || state === "unsupported";
      const disable = state === "offline-network-only" || state === "loading";
      if (c.target.kind === "day") {
        c.play.hidden = hide;
        if (c.more) c.more.hidden = hide;
        c.play.disabled = disable;
        if (c.more) c.more.disabled = disable;
        if (c.menu && (hide || disable)) c.menu.hidden = true;
        if (c.note) {
          c.note.hidden = !(hide || state === "offline-network-only");
          c.note.textContent = c.note.hidden ? "" : note || "";
        }
      } else {
        c.play.hidden = hide;
        c.play.disabled = disable;
      }
    }
  }

  async function refreshAvailability() {
    const r = await player.ready(viewTarget || null, player.getMode(viewTarget && viewTarget.kind === "day" ? "day" : null));
    availability = r;
    applyAvailability();
    return r;
  }

  // ---- spans --------------------------------------------------------------

  /** Fills `container` with one <span data-block data-seg> per sentence. Units
   * with several paragraphs are wrapped in <p>. */
  function renderBlock(container, block, units) {
    if (!container || !units) return container;
    while (container.firstChild) container.removeChild(container.firstChild);
    const textUnits = units.filter((u) => u.role === "text");
    const paras = new Set(textUnits.map((u) => u.para));
    const multi = paras.size > 1;
    let p = null;
    let lastPara = null;
    textUnits.forEach((u, i) => {
      if (multi && u.para !== lastPara) { p = el("p"); container.append(p); lastPara = u.para; }
      const host = multi ? p : container;
      if (i > 0 && !(multi && host.childNodes.length === 0)) host.append(doc.createTextNode(" "));
      host.append(el("span", { "data-block": block, "data-seg": u.seg }, u.text));
    });
    return container;
  }

  /** Display units of a target (speechtext.displayUnits). */
  function unitsFor(target, mode = "full") {
    return displayUnits(target, mode);
  }

  // ---- attach / detach ----------------------------------------------------

  const onNavigate = () => { player.stop(); clearHighlight(); };

  function attach(viewEl, target) {
    detach(false);
    // Forget controls of earlier views that are no longer in the document.
    for (const c of [...controls]) if (c.born < attachGen && c.wrap.isConnected === false) controls.delete(c);
    attachGen += 1;
    view = viewEl;
    viewTarget = target;
    if (view && typeof view.addEventListener === "function") {
      view.addEventListener("wheel", markScroll, { passive: true });
      view.addEventListener("touchmove", markScroll, { passive: true });
    }
    refreshAvailability();
    return () => detach(true);
  }

  function markScroll() { lastUserScroll = Date.now(); }

  function detach(stopPlayback = true) {
    if (stopPlayback && view) player.stop();
    clearHighlight();
    if (view && typeof view.removeEventListener === "function") {
      view.removeEventListener("wheel", markScroll);
      view.removeEventListener("touchmove", markScroll);
    }
    view = null;
    viewTarget = null;
  }

  unsubs.push(player.on("segment", highlight));
  unsubs.push(player.on("state", (e) => {
    if (e.state === "idle") clearHighlight();
    syncDock();
    for (const c of controls) syncControl(c);
  }));
  unsubs.push(player.on("availability", () => { refreshAvailability(); }));
  if (win && typeof win.addEventListener === "function") {
    win.addEventListener("popstate", onNavigate);
    win.addEventListener("neptic:navigate", onNavigate);
  }

  function destroy() {
    detach(true);
    for (const u of unsubs) u();
    if (win && typeof win.removeEventListener === "function") {
      win.removeEventListener("popstate", onNavigate);
      win.removeEventListener("neptic:navigate", onNavigate);
    }
    if (dock && dock.parentNode) dock.parentNode.removeChild(dock);
    controls.clear();
  }

  return {
    mountDock, buildListenControl, buildSayingButton, renderBlock, unitsFor, attach, detach: () => detach(true),
    refreshAvailability, highlight, clearHighlight, destroy, sectionLabel: (b) => NUMERAL[b] || b,
    get availability() { return availability; },
  };
}
