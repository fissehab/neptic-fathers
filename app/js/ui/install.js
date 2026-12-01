// Install help (ux M1, M9): keeps the browser's deferred install prompt
// (Chrome, Edge, Android) and says how to install elsewhere (iOS Safari, or
// out of an in-app browser). installControl() is the one control the About
// card uses; the Today tip uses the same checks.

import { h } from "./dom.js";

let deferred = null;
const listeners = new Set();

export function initInstall() {
  addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e;
    for (const fn of listeners) fn();
  });
  addEventListener("appinstalled", () => { deferred = null; for (const fn of listeners) fn(); });
}

export function isStandalone() {
  try {
    return (window.matchMedia && (matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: window-controls-overlay)").matches))
      || navigator.standalone === true;
  } catch { return false; }
}

export function isIos() {
  const ua = navigator.userAgent || "";
  return /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function canPrompt() { return Boolean(deferred); }

export function onInstallChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }

/** Shows the browser's install dialog; resolves true when accepted. */
export async function promptInstall() {
  if (!deferred) return false;
  const e = deferred;
  deferred = null;
  try {
    await e.prompt();
    const choice = await e.userChoice;
    return choice && choice.outcome === "accepted";
  } catch { return false; } finally { for (const fn of listeners) fn(); }
}

/** One plain sentence on how to install here, or null when installed. */
export function installHint() {
  if (isStandalone()) return null;
  if (isIos()) return "To keep it on your Home Screen, tap Share, then Add to Home Screen.";
  return "To keep it like an app, choose Install from your browser’s menu.";
}

/** True inside the built-in browser of Facebook, Instagram, Messenger, WhatsApp and the like, which cannot install apps. */
export function isInAppBrowser() {
  const ua = navigator.userAgent || "";
  return /FBAN|FBAV|FB_IAB|FBIOS|Instagram|Messenger|WhatsApp|MicroMessenger|Line\/|Snapchat|TikTok|musical_ly|Bytedance/i.test(ua);
}

export const IN_APP_TEXT = "You are reading this inside another app, which cannot install it. Open it in Safari or Chrome: tap ••• or the menu, then Open in browser (or Open in Safari).";

function copyLinkButton() {
  const btn = h("button", { type: "button", class: "btn" }, "Copy link");
  btn.addEventListener("click", async () => {
    const url = new URL(document.baseURI).href;
    try { await navigator.clipboard.writeText(url); btn.textContent = "Link copied"; }
    catch { btn.textContent = url.replace(/^https?:\/\//, ""); }
  });
  return btn;
}

/** The install control: one-tap Install where the browser offers it, the iPhone steps, or the way out of an
 *  in-app browser; always with the guide (the PDF, in a new tab). Re-renders when the install state changes;
 *  once installed, only the guide (to help install it on another device). */
export const GUIDE_PDF = "guide/Neptic-Fathers-Install-Guide.pdf";
export function installControl({ guideHref = GUIDE_PDF } = {}) {
  const box = h("div", { class: "install-control" });
  const guideLink = () => h("a", { class: "btn", href: guideHref, target: "_blank", rel: "noopener" },
    "Install guide (PDF)", h("span", { class: "nf-sr" }, " (opens in a new tab)"));
  const render = () => {
    if (isStandalone()) {
      box.replaceChildren(h("p", { class: "install-btns" }, guideLink()));
    } else if (isInAppBrowser()) {
      box.replaceChildren(h("p", { class: "install-note" }, IN_APP_TEXT), h("p", { class: "install-btns" }, copyLinkButton(), guideLink()));
    } else if (canPrompt()) {
      box.replaceChildren(h("p", { class: "install-btns" },
        h("button", { type: "button", class: "btn btn-primary", on: { click: () => promptInstall() } }, "Install the app"), guideLink()));
    } else if (isIos()) {
      box.replaceChildren(h("p", { class: "install-note" }, "On iPhone or iPad: open it in Safari, tap Share, then Add to Home Screen, then Add."),
        h("p", { class: "install-btns" }, guideLink()));
    } else {
      box.replaceChildren(h("p", { class: "install-btns" }, guideLink()));
    }
  };
  render();
  onInstallChange(render);
  return box;
}
