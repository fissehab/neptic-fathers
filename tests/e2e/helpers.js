// Shared helpers for the e2e specs.
import fs from "node:fs";
import { createRequire } from "node:module";
import { expect } from "@playwright/test";

const require = createRequire(import.meta.url);

// Collect page errors. Expected and ignored: the missing sw.js and web
// manifest of the unbuilt app, and WebKit's report about the inline styles
// of its own <select> shadow DOM (not ours; the page has no inline styles).
export function watchErrors(page) {
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error" && !/sw\.js|bad HTTP response code \(404\)|Failed to load resource|Refused to apply a stylesheet because its hash/.test(m.text())) errors.push(m.text());
  });
  return errors;
}

export async function ready(page) {
  await expect(page.locator("main h1").first()).toBeVisible();
}

export function axeSource() {
  const candidates = [process.env.AXE_PATH];
  try { candidates.push(require.resolve("axe-core/axe.min.js")); } catch { /* not installed */ }
  for (const c of candidates) if (c && fs.existsSync(c)) return fs.readFileSync(c, "utf8");
  return null;
}

export async function axe(page) {
  const src = axeSource();
  if (!src) return null;
  await page.evaluate(src); // evaluate is not subject to the page CSP
  return page.evaluate(async () => {
    const r = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } });
    return r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 3).map((n) => n.target.join(" ")) }));
  });
}

