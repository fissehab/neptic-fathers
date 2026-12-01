// A static server for the e2e specs: the app at /neptic-fathers/ with the
// synthetic fixtures from tests/fixtures/ui/data/ as /neptic-fathers/data/.
// Any other path under the base gets the app shell (as the build's one
// index.html per route does). Usage: node tests/e2e/serve.mjs [port]
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const APP = join(root, "app");
const DATA = process.env.NF_DATA_DIR || join(root, "tests", "fixtures", "ui", "data");
const BASE = "/neptic-fathers/";
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json", ".woff2": "font/woff2", ".svg": "image/svg+xml",
  ".png": "image/png", ".md": "text/markdown; charset=utf-8", ".webmanifest": "application/manifest+json", ".pdf": "application/pdf" };

async function file(path) {
  try { const s = await stat(path); return s.isFile() ? await readFile(path) : null; } catch { return null; }
}

export function startServer(port = 0) {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    let p = decodeURIComponent(url.pathname);
    if (p === "/" || p === "/neptic-fathers") { res.writeHead(302, { location: BASE }); return res.end(); }
    if (!p.startsWith(BASE)) { res.writeHead(404); return res.end("not found"); }
    const rel = normalize(p.slice(BASE.length)).replace(/^(\.\.(\/|$))+/, "");
    let body = null, type = null;
    if (rel === "guide" || rel.startsWith("guide/")) {   // the static install guide (repo guide/, copied by the build)
      const g = rel.replace(/^guide\/?/, "");
      body = await file(join(root, "guide", g || "index.html")); type = TYPES[extname(g || "x.html")] || "application/octet-stream";
    } else if (rel.startsWith("data/")) { body = await file(join(DATA, rel.slice(5))); type = TYPES[extname(rel)]; }
    else if (extname(rel)) { body = await file(join(APP, rel)); type = TYPES[extname(rel)] || "application/octet-stream"; }
    if (!body && !extname(rel)) { body = await file(join(APP, "index.html")); type = TYPES[".html"]; }
    if (!body) { res.writeHead(404); return res.end("not found"); }
    res.writeHead(200, { "content-type": type, "cache-control": "no-store" });
    res.end(body);
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.argv[2] || 4173);
  startServer(port).then(() => console.log(`http://127.0.0.1:${port}${BASE}`));
}
