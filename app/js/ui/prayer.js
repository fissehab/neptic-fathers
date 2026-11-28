// Jesus Prayer mode (DESIGN §2.3; owner's spec, Additional feature 6):
// always dark; the prayer text; a short note in our words; an optional
// breath guide (4–10 s per phase); an optional prayer rope of 33, 50 or 100
// knots with a soft vibration at each knot; the screen kept awake while open;
// "The Fathers on the prayer" from verified sayings. Nothing is saved: no
// count, record or comparison is ever stored.

import { h } from "./dom.js";
import { ctx, listSaying, pageTitle } from "./blocks.js";
import * as settings from "../store/settings.js";

export const PRAYER = ["Lord Jesus Christ, Son of God,", "have mercy on me, a sinner."];
const PRAYER_THEMES = ["jesus-prayer", "prayer-of-the-heart", "the-jesus-prayer", "invocation-of-the-name"];

export const supports = {
  vibrate: () => typeof navigator !== "undefined" && typeof navigator.vibrate === "function",
  wakeLock: () => typeof navigator !== "undefined" && "wakeLock" in navigator,
};

// About 12 verified sayings on the prayer, never more than 2 per Father.
export function prayerSayings(store, max = 12) {
  const hit = (s) => [...(s.day_themes || []), ...(s.subthemes || []), ...(s.themes || [])].some((t) => PRAYER_THEMES.includes(t));
  const out = [];
  const per = new Map();
  for (const s of store.mainSayings().filter(hit).sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const who = s.speaker || s.saint;
    if ((per.get(who) || 0) >= 2) continue;
    per.set(who, (per.get(who) || 0) + 1);
    out.push(s);
    if (out.length >= max) break;
  }
  return out;
}

export function renderPrayer() {
  const store = ctx.store;
  const cleanups = [];
  const root = h("div", { class: "prayer-mode" });
  root.append(pageTitle("The Jesus Prayer"));
  root.querySelector("h1").classList.add("sr-only");
  root.append(h("p", { class: "prayer-text", lang: "en" }, PRAYER.map((l) => h("span", null, l))));

  // ---- wake lock
  let lock = null;
  const wantWake = () => supports.wakeLock() && settings.get("prayerWake");
  const acquire = async () => {
    if (!wantWake() || document.hidden) return;
    try { lock = await navigator.wakeLock.request("screen"); lock.addEventListener("release", () => { lock = null; }); } catch { lock = null; }
  };
  const onVis = () => { if (!document.hidden && !lock) acquire(); };
  document.addEventListener("visibilitychange", onVis);
  acquire();
  cleanups.push(() => { document.removeEventListener("visibilitychange", onVis); if (lock) lock.release().catch(() => {}); lock = null; });

  // ---- controls
  const breathBtn = h("button", { type: "button", class: "btn", "aria-pressed": "false" }, "Breath guide");
  const ropeBtn = h("button", { type: "button", class: "btn", "aria-pressed": "false" }, "Prayer rope");
  root.append(h("div", { class: "prayer-controls", role: "group", "aria-label": "Prayer options" }, breathBtn, ropeBtn));

  // ---- breath guide
  const breath = h("div", { class: "breath", hidden: true });
  const circle = h("div", { class: "breath-circle", "aria-hidden": "true" });
  const phase = h("p", { class: "breath-phase", "aria-live": "off" });
  // Pace: 4–10 seconds per phase, with a − / + stepper.
  const pace = { value: settings.get("breathSeconds") };
  const paceText = h("span", { class: "meta", "aria-live": "polite" }, `${pace.value} seconds each way`);
  const step = (d) => {
    const v = Math.min(10, Math.max(4, pace.value + d));
    if (v === pace.value) return;
    pace.value = v;
    paceText.textContent = `${v} seconds each way`;
    try { settings.set("breathSeconds", v); } catch { /* ignore */ }
    if (breathTimer) { stopBreath(); runBreath(true); }
  };
  breath.append(circle, phase, h("div", { class: "prayer-controls", role: "group", "aria-label": "Breath pace" },
    h("button", { type: "button", class: "btn", "aria-label": "Slower", on: { click: () => step(1) } }, "−"),
    paceText,
    h("button", { type: "button", class: "btn", "aria-label": "Faster", on: { click: () => step(-1) } }, "+")));
  root.append(breath);
  let breathTimer = null;
  const runBreath = (inhale = true) => {
    const secs = Number(pace.value);
    circle.style.setProperty("--breath", `${secs}s`);
    circle.classList.toggle("in", inhale);
    phase.textContent = inhale ? `Breathe in: ${PRAYER[0].replace(/,$/, "")}` : `Breathe out: ${PRAYER[1]}`;
    breathTimer = setTimeout(() => runBreath(!inhale), secs * 1000);
  };
  const stopBreath = () => { clearTimeout(breathTimer); breathTimer = null; circle.classList.remove("in"); phase.textContent = ""; };
  breathBtn.addEventListener("click", () => {
    const on = breath.hidden;
    breath.hidden = !on;
    breathBtn.setAttribute("aria-pressed", String(on));
    if (on) runBreath(true); else stopBreath();
  });
  cleanups.push(stopBreath);

  // ---- prayer rope (in memory only)
  const rope = h("div", { class: "rope", hidden: true });
  const knotsSel = h("div", { class: "choices", role: "radiogroup", "aria-label": "Knots on the rope" });
  let knots = settings.get("ropeKnots");
  let at = 0;
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", "0 0 220 220");
  svg.setAttribute("class", "rope-svg");
  svg.setAttribute("aria-hidden", "true");
  const pos = h("p", { class: "meta", "aria-live": "off" });
  const tap = h("button", { type: "button", class: "btn btn-primary rope-tap" }, "Next knot");
  const drawRope = () => {
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    const r = 92, size = knots >= 100 ? 2.6 : knots >= 50 ? 3.6 : 5;
    for (let i = 0; i < knots; i++) {
      const a = (i / knots) * Math.PI * 2 - Math.PI / 2;
      const c = document.createElementNS(svgNS, "circle");
      c.setAttribute("cx", String(110 + r * Math.cos(a)));
      c.setAttribute("cy", String(110 + r * Math.sin(a)));
      c.setAttribute("r", String(size));
      if (i < at) c.setAttribute("class", "done");
      if (i === at % knots && at > 0 && at < knots) c.setAttribute("class", "current");
      svg.append(c);
    }
    pos.textContent = at === 0 ? `A rope of ${knots} knots` : at >= knots ? "The rope is complete. Begin again when you wish." : `Knot ${at} of ${knots}`;
  };
  for (const n of [33, 50, 100]) {
    const id = `knots-${n}`;
    const input = h("input", { type: "radio", name: "knots", id, value: String(n), checked: n === knots });
    input.addEventListener("change", () => { knots = n; at = 0; try { settings.set("ropeKnots", n); } catch { /* ignore */ } drawRope(); });
    knotsSel.append(h("label", { class: "choice", for: id }, input, h("span", null, `${n}`)));
  }
  tap.addEventListener("click", () => {
    at = at >= knots ? 1 : at + 1;
    if (supports.vibrate() && settings.get("prayerVibrate")) { try { navigator.vibrate(15); } catch { /* ignore */ } }
    drawRope();
  });
  rope.append(knotsSel, svg, pos, tap);
  root.append(rope);
  ropeBtn.addEventListener("click", () => {
    const on = rope.hidden;
    rope.hidden = !on;
    ropeBtn.setAttribute("aria-pressed", String(on));
    if (on) { at = 0; drawRope(); }
  });

  // ---- a short note in our words, then the Fathers on the prayer
  root.append(h("div", { class: "prayer-howto" },
    h("p", null, "Say the prayer slowly and attentively, with the mind in the words. When the attention wanders, gently return to the words."),
    h("p", { class: "note" }, "The breath guide and the rope are optional aids. Attention and humility matter more than any method; ask your spiritual father before taking up a breathing practice. Nothing you do here is counted or saved.")));

  const list = prayerSayings(store);
  if (list.length) {
    const det = h("details", { class: "prayer-teaching" }, h("summary", null, "The Fathers on the prayer"));
    const stack = h("div", { class: "stack" });
    for (const s of list) stack.append(listSaying(s));
    det.append(stack);
    root.append(det);
  }

  document.body.classList.add("in-prayer");
  cleanups.push(() => document.body.classList.remove("in-prayer"));
  return { el: root, title: "The Jesus Prayer", cleanup: () => cleanups.forEach((f) => f()) };
}
