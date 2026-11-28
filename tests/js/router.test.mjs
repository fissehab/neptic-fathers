// The router against app/routes.json (DESIGN §2.1, §6).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRouter } from "../../app/js/ui/router.js";

const doc = JSON.parse(readFileSync(new URL("../../app/routes.json", import.meta.url), "utf8"));
const r = createRouter(doc);

test("every route path ends in / and names a view", () => {
  for (const route of doc.routes) {
    assert.match(route.path, /^\/.*\/$|^\/$/, route.name);
    assert.ok(route.view, route.name);
  }
  assert.equal(doc.base, "/neptic-fathers/");
  assert.equal(doc.fallback.file, "404.html");
});

test("DESIGN §2.1 routes are all present", () => {
  const paths = new Set(doc.routes.map((x) => x.path));
  for (const p of ["/", "/today/", "/d/:id/", "/s/:id/", "/theme/:id/", "/saint/:id/", "/work/:id/", "/scripture/:book/",
    "/path/:id/", "/explore/", "/ask/", "/notebook/", "/favorites/", "/journal/", "/history/", "/glossary/",
    "/lives/", "/paths/", "/search/", "/settings/", "/about/", "/credits/"]) {
    assert.ok(paths.has(p), p);
  }
});

test("matching, with and without the base", () => {
  assert.equal(r.match("/neptic-fathers/").view, "today");
  assert.equal(r.match("/neptic-fathers").view, "today");
  assert.equal(r.match("/neptic-fathers/today/").name, "today-alias");
  const d = r.match("/neptic-fathers/d/humility-07/");
  assert.deepEqual([d.view, d.params.id, d.tab], ["day", "humility-07", "today"]);
  assert.equal(r.match("/s/isaac-hom-064-12/").params.id, "isaac-hom-064-12");
  assert.equal(r.match("/neptic-fathers/d/humility-07").view, "day", "a missing trailing slash still matches");
  assert.equal(r.match("/neptic-fathers/scripture/psalms/").params.book, "psalms");
  assert.deepEqual(r.match("/neptic-fathers/ask/", "?q=can%27t+pray").query, { q: "can't pray" });
  assert.equal(r.match("/neptic-fathers/journal/").tab, "notebook");
  assert.equal(r.match("/neptic-fathers/settings/").tab, null);
  assert.equal(r.match("/neptic-fathers/d/humility-07/index.html").view, "day");
});

test("unknown paths fall back to the 404 view", () => {
  assert.equal(r.match("/neptic-fathers/nope/").view, "notfound");
  assert.equal(r.match("/neptic-fathers/d/Bad_ID/").view, "notfound");
  assert.equal(r.match("/neptic-fathers/d/").view, "notfound");
  assert.equal(r.match("/neptic-fathers/d/a/b/").view, "notfound");
});

test("the Jesus Prayer mode is gone: /prayer/ is not a route and falls back to the 404 view", () => {
  assert.ok(!doc.routes.some((x) => x.path === "/prayer/" || x.view === "prayer" || x.tab === "prayer"));
  assert.ok(!doc.shortcuts.some((s) => /prayer/.test(s.url)));
  assert.equal(r.match("/neptic-fathers/prayer/").view, "notfound");
  const tabs = [...new Set(doc.routes.map((x) => x.tab).filter(Boolean))];
  assert.deepEqual(tabs, ["today", "explore", "ask", "notebook"]);
});

test("href builds base-relative URLs and round-trips", () => {
  assert.equal(r.href("day", { id: "humility-07" }), "d/humility-07/");
  assert.equal(r.href("today"), "./");
  assert.equal(r.href("search", {}, { q: "anger" }), "search/?q=anger");
  assert.equal(r.href("ask", {}, { q: "" }), "ask/");
  assert.throws(() => r.href("day", { id: "../x" }));
  assert.throws(() => r.href("nope"));
  for (const route of doc.routes) {
    const params = Object.fromEntries((route.path.match(/:(\w+)/g) || []).map((p) => [p.slice(1), "sample-id"]));
    const url = "/neptic-fathers/" + r.href(route.name, params).replace(/^\.\//, "");
    assert.equal(r.match(url).name, route.name, route.name);
  }
});

test("the share alias is not shareable and carries noindex; shortcuts match DESIGN", () => {
  const alias = doc.routes.find((x) => x.name === "today-alias");
  assert.equal(alias.noindex, true);
  assert.equal(alias.shareable, false);
  assert.deepEqual(doc.shortcuts.map((s) => s.url), ["./today/", "./journal/"]);
});
