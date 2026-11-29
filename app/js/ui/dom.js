// Small DOM helpers. Text always goes in through textContent; no innerHTML
// with data, no inline styles (the CSP forbids them).

const SVG = "http://www.w3.org/2000/svg";

// h("a", {href, class, on: {click}}, child, "text", [children]...)
export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) setAttrs(el, attrs);
  append(el, children);
  return el;
}

function setAttrs(el, attrs) {
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "on") for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
    else if (k === "class") el.className = Array.isArray(v) ? v.filter(Boolean).join(" ") : v;
    else if (k === "dataset") Object.assign(el.dataset, v);
    else if (k === "text") el.textContent = v;
    else if (k in el && typeof v !== "string" && k !== "list") el[k] = v;
    else el.setAttribute(k, v === true ? "" : String(v));
  }
}

export function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

// ------------------------------------------------------------ icons
// 24×24 line icons drawn with currentColor.
const PATHS = {
  today: "M12 3.5c1.6 2.2 2.6 3.9 2.6 5.4a2.6 2.6 0 1 1-5.2 0c0-1.5 1-3.2 2.6-5.4ZM5 20.5h14M7 20.5v-4.5h10v4.5M9 16v-2.5h6V16",
  explore: "M4 5.5h6.5a2 2 0 0 1 2 2V20a2 2 0 0 0-2-2H4ZM20 5.5h-6.5a2 2 0 0 0-2 2V20a2 2 0 0 1 2-2H20Z",
  ask: "M5 5h14v10H10l-4 3.5V15H5ZM9.5 8.8a2.5 2.5 0 1 1 3.3 2.4c-.5.2-.8.6-.8 1.1M12 13.6v.2",
  notebook: "M6 3.5h11a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H6ZM9 3.5v17M11.5 8h4M11.5 11h4",
  gear: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM19.4 13.5l1.6 1.2-2 3.4-1.9-.7a7 7 0 0 1-1.8 1l-.3 2h-4l-.3-2a7 7 0 0 1-1.8-1l-1.9.7-2-3.4 1.6-1.2a7 7 0 0 1 0-2.1L3 10.3l2-3.4 1.9.7a7 7 0 0 1 1.8-1l.3-2h4l.3 2a7 7 0 0 1 1.8 1l1.9-.7 2 3.4-1.6 1.2a7 7 0 0 1 0 2.1Z",
  heart: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z",
  share: "M12 15V4M8 7.5 12 3.5l4 4M6 11v8.5h12V11",
  back: "M14.5 5.5 8 12l6.5 6.5",
  more: "M6 12h.01M12 12h.01M18 12h.01",
  close: "M6 6l12 12M18 6 6 18",
  image: "M4 5h16v14H4ZM4 16l5-5 4 4 3-3 4 4M15 9h.01",
  search: "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 1 0 0-13ZM15.5 15.5 20 20",
};

export function icon(name, cls = "") {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", name === "more" ? "3" : "1.6");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  const p = document.createElementNS(SVG, "path");
  p.setAttribute("d", PATHS[name]);
  if (name === "heart") p.setAttribute("class", "ic-heart");
  svg.append(p);
  if (cls) svg.setAttribute("class", cls);
  return svg;
}

// The one ornament: the stylesheet draws "—— ❧ ——" (VISUAL stream).
export function ornament() {
  return h("div", { class: "ornament", "aria-hidden": "true" });
}

// ------------------------------------------------------------ live region and toast
// One aria-live region (DESIGN §2.4): the toast element itself.

let toastTimer = null;
let toastNavHide = null;
// toast(message, {action, onAction, ms, persist, place})
//   persist: stays until dismissed, its action is used, another page opens or
//            another toast replaces it (an Undo must not run out, ux H4).
//   place:   "top" sets data-place="top" (under the top bar, never over the words).
export function toast(message, { action = null, onAction = null, ms = 4000, persist = false, place = null } = {}) {
  const el = document.getElementById("toast");
  if (!el) return;
  clearTimeout(toastTimer);
  if (toastNavHide) { removeEventListener("neptic:navigate", toastNavHide); toastNavHide = null; }
  clear(el);
  el.classList.remove("show");
  if (place) el.dataset.place = place;
  else delete el.dataset.place;
  // Re-insert text so screen readers repeat an identical message.
  requestAnimationFrame(() => {
    el.append(h("span", null, message));
    if (action && onAction) {
      el.append(h("button", { type: "button", on: { click: () => { hide(); onAction(); } } }, action));
    }
    if (persist) {
      el.append(h("button", { type: "button", class: "toast-dismiss", "aria-label": "Dismiss", on: { click: hide } }, "×"));
      toastNavHide = () => hide();
      addEventListener("neptic:navigate", toastNavHide, { once: true });
    }
    el.classList.add("show");
    if (!persist) toastTimer = setTimeout(hide, action ? Math.max(ms, 6000) : ms);
  });
  function hide() {
    if (toastNavHide) { removeEventListener("neptic:navigate", toastNavHide); toastNavHide = null; }
    el.classList.remove("show");
    setTimeout(() => { if (!el.classList.contains("show")) clear(el); }, 250);
  }
}

// share.js announces into [data-live]; mirror its event into a visible toast.
export function listenForAnnouncements() {
  document.addEventListener("nf:announce", (e) => {
    const sheetOpen = document.querySelector("dialog[open]");
    if (!sheetOpen && e.detail && e.detail.message) toast(e.detail.message);
  });
}

// ------------------------------------------------------------ sheets

// sheet(title, build(body, close), {closeLabel})
export function sheet(title, build, { closeLabel = "Close", closeButton = true } = {}) {
  const dlg = h("dialog", { class: "sheet", "aria-labelledby": "sheet-title" });
  const close = () => { if (dlg.open) dlg.close(); dlg.remove(); };
  dlg.append(h("h2", { id: "sheet-title" }, title));
  const body = h("div", { class: "sheet-actions" });
  dlg.append(body);
  if (closeButton) dlg.append(h("button", { type: "button", class: "sheet-close", on: { click: close } }, closeLabel));
  build(body, close);
  dlg.addEventListener("close", () => dlg.remove());
  dlg.addEventListener("click", (e) => { if (e.target === dlg) close(); });
  document.body.append(dlg);
  if (typeof dlg.showModal === "function") dlg.showModal();
  else dlg.setAttribute("open", "");
  const auto = dlg.querySelector("[autofocus]");
  if (auto) auto.focus();
  return { dialog: dlg, close };
}

// A destructive confirmation: focus starts on Cancel, which comes first; the
// danger button is second, so one stray Enter never confirms (ux H7).
export function confirmSheet(title, message, confirmLabel) {
  return new Promise((resolve) => {
    let done = false;
    const s = sheet(title, (body, close) => {
      body.append(h("p", { class: "note" }, message),
        h("div", { class: "confirm-actions" },
          h("button", { type: "button", class: "btn confirm-cancel", autofocus: true, on: { click: close } }, "Cancel"),
          h("button", { type: "button", class: "btn btn-danger", on: { click: () => { done = true; resolve(true); close(); } } }, confirmLabel)));
    }, { closeButton: false });
    s.dialog.addEventListener("close", () => { if (!done) resolve(false); });
  });
}

export function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = h("a", { href: url, download: name, class: "sr-only" });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
