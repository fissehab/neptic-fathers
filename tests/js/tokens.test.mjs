// Colour tokens meet WCAG 2.2 (DESIGN §2.4) in Light, Sepia and Dark:
// body text (ink, ink-2) at least 7:1 (AAA) on every
// reading surface, every other text pair at least 4.5:1 (AA), UI boundaries
// at least 3:1. Also: no pure black or white backgrounds, no pure black ink,
// and the Fathers' leaf and the meditation panel are visibly distinct.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../../app/css/tokens.css", import.meta.url), "utf8");
function block(selector) {
  const i = css.indexOf(selector + " {");
  assert.ok(i >= 0, selector);
  const body = css.slice(i, css.indexOf("}", i));
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*(#[0-9A-Fa-f]{6})/g)].map((m) => [m[1], m[2]]));
}
const lum = (hex) => {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const themes = {
  light: block(":root"),
  sepia: block(':root[data-theme="sepia"]'),
  dark: block(':root[data-theme="dark"]'),
};

// The ratios this palette was designed to (rounded down); a regression below
// these fails even while it is still above the AA floor.
const DESIGNED = {
  light: { "ink/bg": 14.2, "ink/leaf": 12.1, "ink/panel": 12.5, "ink-2/bg": 10.0, "muted/bg": 5.9, "accent/bg": 8.2, "gilt/bg": 5.9, "gilt/panel": 5.3 },
  sepia: { "ink/bg": 11.8, "ink/leaf": 10.1, "ink/panel": 10.2, "ink-2/bg": 8.7, "muted/bg": 6.2, "accent/bg": 7.8, "gilt/bg": 6.2, "gilt/panel": 5.3 },
  dark: { "ink/bg": 13.8, "ink/leaf": 11.5, "ink/panel": 11.0, "ink-2/bg": 10.5, "muted/bg": 7.1, "accent/bg": 7.3, "gilt/bg": 9.0, "gilt/panel": 7.2 },
};

const SURFACES = ["bg", "surface", "leaf", "panel"];

for (const [name, t] of Object.entries(themes)) {
  test(`${name}: body text at least 7:1 on every reading surface`, () => {
    for (const fg of ["ink", "ink-2"]) {
      for (const bg of SURFACES) assert.ok(ratio(t[fg], t[bg]) >= 7, `${fg} on ${bg}: ${ratio(t[fg], t[bg]).toFixed(2)}`);
      assert.ok(ratio(t[fg], t.hl) >= 7, `${fg} on hl: ${ratio(t[fg], t.hl).toFixed(2)}`);
    }
  });
  test(`${name}: every other text pair at least 4.5:1`, () => {
    for (const fg of ["muted", "accent", "gilt"]) {
      for (const bg of SURFACES) assert.ok(ratio(t[fg], t[bg]) >= 4.5, `${fg} on ${bg}: ${ratio(t[fg], t[bg]).toFixed(2)}`);
    }
    for (const fg of ["muted", "accent", "gilt"]) assert.ok(ratio(t[fg], t.hl) >= 4.5, `${fg} on hl: ${ratio(t[fg], t.hl).toFixed(2)}`);
    assert.ok(ratio(t["on-fill"], t["accent-fill"]) >= 7, `on-fill on accent-fill: ${ratio(t["on-fill"], t["accent-fill"]).toFixed(2)}`);
    assert.ok(ratio(t.ink, t["accent-soft"]) >= 7, "ink on accent-soft");
    assert.ok(ratio(t.accent, t["accent-soft"]) >= 4.5, "accent on accent-soft");
  });
  test(`${name}: UI boundaries at least 3:1`, () => {
    for (const bg of ["bg", "surface"]) {
      assert.ok(ratio(t.control, t[bg]) >= 3, `control on ${bg}: ${ratio(t.control, t[bg]).toFixed(2)}`);
      assert.ok(ratio(t.focus, t[bg]) >= 3, `focus on ${bg}`);
      assert.ok(ratio(t.accent, t[bg]) >= 3, `saying rule on ${bg}`);
    }
    assert.ok(ratio(t.accent, t.leaf) >= 3, "accent on the leaf");
    for (const bg of ["bg", "leaf", "panel"]) assert.ok(ratio(t["saying-rule"], t[bg]) >= 3, `saying rule on ${bg}: ${ratio(t["saying-rule"], t[bg]).toFixed(2)}`);
  });
  test(`${name}: the designed ratios hold`, () => {
    for (const [pair, min] of Object.entries(DESIGNED[name])) {
      const [fg, bg] = pair.split("/");
      assert.ok(ratio(t[fg], t[bg]) >= min, `${pair}: ${ratio(t[fg], t[bg]).toFixed(2)} < ${min}`);
    }
  });
  test(`${name}: the parchment leaf is clearly visible, and the words stay crisp on it`, () => {
    const lr = ratio(t.leaf, t.bg);
    assert.ok(lr >= 1.10 && lr <= 1.25, `leaf/page luminance ratio ${lr.toFixed(3)} is outside 1.10-1.25 (owner asked for a visible parchment leaf)`);
    assert.ok(ratio(t.ink, t.leaf) >= 10, `ink on leaf: ${ratio(t.ink, t.leaf).toFixed(2)}`);
    assert.ok(ratio(t["theme-word"], t.leaf) >= 4.5, `theme-word on leaf: ${ratio(t["theme-word"], t.leaf).toFixed(2)}`);
    assert.ok(ratio(t["saying-rule"], t.leaf) >= 3, "saying rule on leaf");
  });
  test(`${name}: theme words at least 4.5:1, distinct from the ink`, () => {
    for (const bg of [...SURFACES, "hl"]) assert.ok(ratio(t["theme-word"], t[bg]) >= 4.5, `theme-word on ${bg}: ${ratio(t["theme-word"], t[bg]).toFixed(2)}`);
    assert.notEqual(t["theme-word"], t.ink);
  });
  test(`${name}: the night accent is a deep dusty rose, not salmon`, () => {
    if (name !== "dark") return;
    assert.equal(t.accent.toUpperCase(), "#D8968A");
    assert.ok(ratio(t.accent, t.bg) >= 7, `accent on bg: ${ratio(t.accent, t.bg).toFixed(2)}`);
  });
  test(`${name}: restful, not stark; the leaf and the panel are distinct`, () => {
    for (const k of ["bg", "surface", "leaf", "panel"]) assert.ok(!/^#(000000|FFFFFF)$/i.test(t[k]), `${k} is pure black or white`);
    assert.ok(!/^#000000$/i.test(t.ink) && !/^#FFFFFF$/i.test(t.ink), "ink is pure black or white");
    assert.ok(ratio(t.ink, t.bg) <= 16, `ink on bg is starker than 16:1 (${ratio(t.ink, t.bg).toFixed(2)})`);
    assert.ok(ratio(t.leaf, t.bg) >= 1.10, `leaf vs page (the Fathers' words vs our commentary on the page): ${ratio(t.leaf, t.bg).toFixed(3)}`);
    assert.notEqual(t.leaf, t.bg, "the leaf differs from the page");
  });
}
