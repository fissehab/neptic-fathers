// The router reads app/routes.json, the single route list (DESIGN §2.1).
// Every URL ends in "/" and nothing is hash-only. createRouter() is pure, so
// node tests check it against routes.json; History() adds the browser part:
// link interception, pushState, and "Back always reaches Today".

// Content IDs are lowercase slugs; some registry IDs use "_" (work IDs such
// as "mark_counsels"), so both separators are allowed. Never "..", "/" or capitals.
export const ID = "[a-z0-9]+(?:[-_][a-z0-9]+)*";

export function compile(route) {
  const names = [];
  const src = route.path.replace(/[.+*?^${}()|[\]\\]/g, "\\$&").replace(/:(\w+)/g, (_, n) => {
    names.push(n);
    return `(${ID})`;
  });
  return { ...route, names, re: new RegExp(`^${src}$`) };
}

export function createRouter(doc) {
  const routes = doc.routes.map(compile);
  const byName = new Map(routes.map((r) => [r.name, r]));
  const base = (doc.base || "/").replace(/\/?$/, "/");

  // pathname is an absolute path ("/neptic-fathers/d/x/") or one relative to the base ("/d/x/").
  function match(pathname, search = "") {
    let p = pathname || "/";
    if (p.startsWith(base)) p = "/" + p.slice(base.length);
    else if (p + "/" === base) p = "/";
    if (!p.endsWith("/")) p += "/";
    p = p.replace(/\/index\.html\/$/, "/");
    try { p = decodeURI(p); } catch { /* keep raw */ }
    const query = Object.fromEntries(new URLSearchParams(search));
    for (const r of routes) {
      const m = r.re.exec(p);
      if (m) {
        const params = Object.fromEntries(r.names.map((n, i) => [n, m[i + 1]]));
        return { route: r, name: r.name, view: r.view, tab: r.tab ?? null, params, query, path: p };
      }
    }
    return { route: null, name: "notfound", view: doc.fallback.view, tab: null, params: {}, query, path: p };
  }

  // Path relative to the base, without a leading slash ("d/x/"), so it resolves against <base href>.
  function href(name, params = {}, query = null) {
    const r = byName.get(name);
    if (!r) throw new Error(`Unknown route: ${name}`);
    let path = r.path.replace(/:(\w+)/g, (_, n) => {
      const v = params[n];
      if (typeof v !== "string" || !new RegExp(`^${ID}$`).test(v)) throw new Error(`Bad ${n} for ${name}: ${v}`);
      return v;
    });
    path = path.slice(1);
    if (query) {
      const q = new URLSearchParams(Object.entries(query).filter(([, v]) => v != null && v !== ""));
      const s = q.toString();
      if (s) path += `?${s}`;
    }
    return path || "./";
  }

  return { routes, byName, base, match, href, doc };
}

// ------------------------------------------------------------------ browser

export function History(router, onRoute) {
  const base = new URL(document.baseURI).pathname;
  let depth = 0;

  const current = () => router.match(location.pathname, location.search);

  function go(url, { replace = false, state = null } = {}) {
    const abs = new URL(url, document.baseURI);
    if (abs.origin !== location.origin || !abs.pathname.startsWith(base)) {
      location.href = abs.href;
      return;
    }
    if (abs.pathname === location.pathname && abs.search === location.search && !replace) {
      onRoute(current(), { scrollTo: abs.hash || null, same: true });
      return;
    }
    if (replace) history.replaceState({ nf: depth, ...(state || {}) }, "", abs.pathname + abs.search + abs.hash);
    else {
      depth += 1;
      history.pushState({ nf: depth, ...(state || {}) }, "", abs.pathname + abs.search + abs.hash);
    }
    onRoute(current(), { scrollTo: abs.hash || null });
  }

  function back() {
    if (depth > 0) history.back();
    else go("./", { replace: true });
  }

  function start() {
    // Back always reaches Today, even after a standalone launch on a deep link:
    // put Today underneath the landing page when the landing page is not Today.
    const landing = current();
    const st = history.state;
    if (!st || typeof st.nf !== "number") {
      if (landing.view !== "today" && landing.name !== "notfound") {
        const here = location.pathname + location.search + location.hash;
        history.replaceState({ nf: 0, root: true }, "", base);
        history.pushState({ nf: 1 }, "", here);
        depth = 1;
      } else {
        history.replaceState({ nf: 0 }, "", location.pathname + location.search + location.hash);
      }
    } else {
      depth = st.nf;
    }
    addEventListener("popstate", (e) => {
      depth = e.state && typeof e.state.nf === "number" ? e.state.nf : 0;
      onRoute(current(), { pop: true });
    });
    document.addEventListener("click", (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target.closest && e.target.closest("a[href]");
      if (!a || a.target || a.hasAttribute("download") || a.dataset.external != null) return;
      const url = new URL(a.getAttribute("href"), document.baseURI);
      if (url.origin !== location.origin || !url.pathname.startsWith(base)) return;
      if (/\.(json|png|pdf|txt|xml|webmanifest)$/.test(url.pathname)) return;
      if (url.pathname.startsWith(base + "guide/")) return;   // the install guide is a static page, not an app view
      if (url.pathname === location.pathname && url.search === location.search && url.hash) return; // in-page jump
      e.preventDefault();
      go(url.href);
    });
    onRoute(landing, { initial: true });
  }

  return { go, back, start, current, get depth() { return depth; } };
}
