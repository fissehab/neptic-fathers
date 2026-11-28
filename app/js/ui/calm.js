// Calm reading (DESIGN §2.3, 02_ui_ux §12): full screen, no chrome, text
// 25% larger, a 34rem column, line height 1.8. Section jumps I, II, III and
// Meditation by arrow keys, J/K, a two-finger swipe or the tap bar. A theme
// chosen here holds until the next evening boundary; Auto turns Sepia (or
// Dark) on in the evening.

import { h, icon } from "./dom.js";
import { audio } from "./services.js";
import * as settings from "../store/settings.js";
import { currentTheme } from "./theme.js";

let open = null;

export function openCalm(dayArticle, day) {
  if (open) open.close();
  const prevFocus = document.activeElement;
  const layer = h("div", { class: "calm", role: "dialog", "aria-modal": "true", "aria-label": `Calm reading: ${day.title}`, tabindex: "-1" });
  const inner = h("div", { class: "calm-inner" });
  const copy = dayArticle.cloneNode(true);
  // Unique ids inside the overlay; drop the interactive parts calm mode hides.
  for (const el of copy.querySelectorAll("[id]")) el.id = `calm-${el.id}`;
  for (const el of copy.querySelectorAll("[aria-labelledby]")) el.setAttribute("aria-labelledby", `calm-${el.getAttribute("aria-labelledby")}`);
  for (const el of copy.querySelectorAll(".saying-actions, .journal, .day-actions, .theme-card-link, .day-links, .path-footer, .preparing")) el.remove();
  inner.append(copy);
  layer.append(inner);

  const sections = () => [
    copy.querySelector(".day-title"),
    ...copy.querySelectorAll(".saying-block .saying-head"),
    copy.querySelector(".meditation h2"),
  ].filter(Boolean);
  const jump = (dir) => {
    const list = sections();
    const top = layer.scrollTop + 8;
    let idx = list.findIndex((el) => el.offsetTop > top + 4);
    if (idx < 0) idx = list.length;
    let target = dir > 0 ? list[idx] : list[Math.max(0, idx - 2)];
    if (!target) target = dir > 0 ? list[list.length - 1] : list[0];
    goTo(target);
  };
  const goTo = (el) => {
    el.setAttribute("tabindex", "-1");
    el.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    el.focus({ preventScroll: true });
  };

  const sizeStep = (d) => {
    const i = settings.TEXT_SIZES.indexOf(settings.get("textSize"));
    const n = settings.TEXT_SIZES[Math.min(settings.TEXT_SIZES.length - 1, Math.max(0, i + d))];
    settings.set("textSize", n);
  };
  const setTheme = (t) => settings.overrideTheme(t);

  const bar = h("div", { class: "calm-bar", role: "toolbar", "aria-label": "Calm reading controls", hidden: true });
  const btn = (label, text, fn, extra = {}) => h("button", { type: "button", class: "icon-btn", "aria-label": label, title: label, on: { click: fn }, ...extra }, text);
  bar.append(
    btn("Close calm reading", icon("close"), () => close()),
    h("span", { class: "sep", "aria-hidden": "true" }),
    btn("Smaller text", "A−", () => sizeStep(-1)),
    btn("Larger text", "A+", () => sizeStep(1)),
    h("span", { class: "sep", "aria-hidden": "true" }),
    btn("Light", "☀", () => setTheme("light"), { "aria-pressed": String(currentTheme() === "light") }),
    btn("Sepia", "◐", () => setTheme("sepia"), { "aria-pressed": String(currentTheme() === "sepia") }),
    btn("Dark", "☾", () => setTheme("dark"), { "aria-pressed": String(currentTheme() === "dark") }),
  );
  if (audio.player) {
    bar.append(h("span", { class: "sep", "aria-hidden": "true" }),
      btn("Listen", "▷", () => audio.player.play({ kind: "day", id: day.id }, audio.player.getMode())));
  }
  bar.append(h("span", { class: "sep", "aria-hidden": "true" }));
  ["I", "II", "III"].forEach((n, i) => bar.append(btn(`Go to saying ${i + 1}`, n, () => {
    const t = copy.querySelectorAll(".saying-block .saying-head")[i];
    if (t) goTo(t);
  })));
  bar.append(btn("Go to For Meditation", "❧", () => { const t = copy.querySelector(".meditation h2"); if (t) goTo(t); }));
  const unsub = settings.onChange(() => {
    for (const b of bar.querySelectorAll("[aria-pressed]")) b.setAttribute("aria-pressed", String(b.getAttribute("aria-label").toLowerCase() === currentTheme()));
  });
  layer.append(bar);

  const showBar = () => { bar.hidden = !bar.hidden; };
  layer.addEventListener("click", (e) => {
    if (e.target.closest("a, button")) return;
    const third = window.innerHeight / 3;
    if (e.clientY > third && e.clientY < third * 2) showBar();
  });
  const onKey = (e) => {
    if (e.key === "Escape") { e.preventDefault(); close(); }
    else if (["ArrowDown", "ArrowRight", "j", "J"].includes(e.key) && !e.target.closest("button")) { e.preventDefault(); jump(1); }
    else if (["ArrowUp", "ArrowLeft", "k", "K"].includes(e.key) && !e.target.closest("button")) { e.preventDefault(); jump(-1); }
    else if (e.key === "Tab") trap(e);
  };
  const trap = (e) => {
    const f = [...layer.querySelectorAll("a[href], button:not([hidden])")].filter((x) => x.offsetParent !== null);
    if (!f.length) return;
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  };
  let touchStart = null;
  layer.addEventListener("touchstart", (e) => { touchStart = e.touches.length === 2 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }, { passive: true });
  layer.addEventListener("touchend", (e) => {
    if (!touchStart || !e.changedTouches.length) return;
    const dx = e.changedTouches[0].clientX - touchStart.x, dy = e.changedTouches[0].clientY - touchStart.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) > 40) jump(Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : -1) : (dy < 0 ? 1 : -1));
    touchStart = null;
  });
  document.addEventListener("keydown", onKey);

  document.body.append(layer);
  document.documentElement.classList.add("calm-open");
  layer.focus();

  function close() {
    document.removeEventListener("keydown", onKey);
    unsub();
    layer.remove();
    document.documentElement.classList.remove("calm-open");
    open = null;
    if (prevFocus && prevFocus.focus) prevFocus.focus();
  }
  open = { close };
  return open;
}

export function closeCalm() {
  if (open) open.close();
}
