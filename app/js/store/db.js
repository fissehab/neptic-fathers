// IndexedDB access for the "neptic-fathers" database (DESIGN §5.15).
//
// Every store module talks to a small backend interface, so the same code runs
// on IndexedDB in the browser and on the in-memory backend in node tests:
//   get(store, key)  getAll(store)  put(store, value)  delete(store, key)
//   getByIndex(store, index, value)  getAllByIndex(store, index, value)
//   clear(store)  tx(storeNames, async (t) => ...)   // t has the same methods
//   deleteDatabase()
//
// Stores:
//   journal    {id: uuid, key, day_id, local_date, text, created, updated, from_backup, snapshot}
//              unique index "key" ("<day_id>|<local_date>" for the device's entry;
//              "<day_id>|<local_date>|backup|<id>" for a kept import conflict), index "day_id"
//   favorites  {key: "<kind>:<id>", kind: "day"|"saying", id, saved_at, snapshot}, index "kind"
//   history    {date: "YYYY-MM-DD", day_id, snapshot, ts}       one row per local date
//   paths      {path_id, position, updated}                     continue positions
//   kv         {key, value}  small values the service worker must read (the reminder time)

export const DB_NAME = "neptic-fathers";
export const DB_VERSION = 1;

export const SCHEMA = {
  journal: { keyPath: "id", indexes: [["key", "key", { unique: true }], ["day_id", "day_id", { unique: false }]] },
  favorites: { keyPath: "key", indexes: [["kind", "kind", { unique: false }]] },
  history: { keyPath: "date", indexes: [] },
  paths: { keyPath: "path_id", indexes: [] },
  kv: { keyPath: "key", indexes: [] },
};

let backend = null;
let opening = null;

export function setBackend(b) {
  backend = b;
  opening = null;
}

export async function db() {
  if (backend) return backend;
  if (!opening) {
    opening = openIndexedDB().then((b) => (backend = b)).catch((err) => {
      opening = null;
      throw err;
    });
  }
  return opening;
}

// ------------------------------------------------------------ IndexedDB

function req(r) {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

function wrapStoreOps(getStore) {
  return {
    get: (s, k) => req(getStore(s).get(k)),
    getAll: (s) => req(getStore(s).getAll()),
    put: (s, v) => req(getStore(s).put(v)),
    delete: (s, k) => req(getStore(s).delete(k)),
    clear: (s) => req(getStore(s).clear()),
    getByIndex: (s, i, v) => req(getStore(s).index(i).get(v)),
    getAllByIndex: (s, i, v) => req(getStore(s).index(i).getAll(v)),
  };
}

export function openIndexedDB(idb = globalThis.indexedDB) {
  if (!idb) return Promise.reject(new Error("IndexedDB is not available"));
  return new Promise((resolve, reject) => {
    const open = idb.open(DB_NAME, DB_VERSION);
    open.onupgradeneeded = () => {
      const d = open.result;
      for (const [name, spec] of Object.entries(SCHEMA)) {
        if (d.objectStoreNames.contains(name)) continue;
        const os = d.createObjectStore(name, { keyPath: spec.keyPath });
        for (const [iname, path, opts] of spec.indexes) os.createIndex(iname, path, opts);
      }
    };
    open.onblocked = () => reject(new Error("The database is open in another tab"));
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const d = open.result;
      d.onversionchange = () => d.close();
      const single = (s, mode) => d.transaction(s, mode).objectStore(s);
      const readOps = wrapStoreOps((s) => single(s, "readonly"));
      const writeOps = wrapStoreOps((s) => single(s, "readwrite"));
      resolve({
        kind: "indexeddb",
        get: readOps.get, getAll: readOps.getAll, getByIndex: readOps.getByIndex, getAllByIndex: readOps.getAllByIndex,
        put: writeOps.put, delete: writeOps.delete, clear: writeOps.clear,
        tx(names, fn) {
          const t = d.transaction(names, "readwrite");
          const done = new Promise((res, rej) => {
            t.oncomplete = () => res();
            t.onabort = () => rej(t.error || new Error("Transaction aborted"));
            t.onerror = () => rej(t.error);
          });
          const ops = wrapStoreOps((s) => t.objectStore(s));
          let result;
          const run = Promise.resolve().then(() => fn(ops)).then((r) => { result = r; }, (err) => {
            try { t.abort(); } catch { /* already finished */ }
            throw err;
          });
          return Promise.all([run, done]).then(() => result);
        },
        deleteDatabase() {
          d.close();
          backend = null;
          opening = null;
          return new Promise((res, rej) => {
            const r = idb.deleteDatabase(DB_NAME);
            r.onsuccess = () => res();
            r.onerror = () => rej(r.error);
            r.onblocked = () => res();
          });
        },
      });
    };
  });
}

// ------------------------------------------------------------ in memory

function clone(v) {
  return v === undefined ? undefined : structuredClone(v);
}

export function createMemoryBackend() {
  let data = Object.fromEntries(Object.keys(SCHEMA).map((s) => [s, new Map()]));
  const keyOf = (s, v) => v[SCHEMA[s].keyPath];

  const opsOver = (getData) => ({
    async get(s, k) { return clone(getData()[s].get(k)); },
    async getAll(s) {
      return [...getData()[s].entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([, v]) => clone(v));
    },
    async put(s, v) {
      const k = keyOf(s, v);
      if (k === undefined) throw new Error(`Missing key ${SCHEMA[s].keyPath}`);
      for (const [, path, opts] of SCHEMA[s].indexes) {
        if (!opts.unique) continue;
        for (const [ok, ov] of getData()[s]) {
          if (ok !== k && ov[path] === v[path]) {
            const e = new Error(`Unique index ${path} violated`);
            e.name = "ConstraintError";
            throw e;
          }
        }
      }
      getData()[s].set(k, clone(v));
      return k;
    },
    async delete(s, k) { getData()[s].delete(k); },
    async clear(s) { getData()[s].clear(); },
    async getByIndex(s, i, v) {
      const spec = SCHEMA[s].indexes.find((x) => x[0] === i);
      for (const [, ov] of getData()[s]) if (ov[spec[1]] === v) return clone(ov);
      return undefined;
    },
    async getAllByIndex(s, i, v) {
      const spec = SCHEMA[s].indexes.find((x) => x[0] === i);
      return [...getData()[s].values()].filter((ov) => ov[spec[1]] === v).map(clone);
    },
  });

  const base = opsOver(() => data);
  return {
    kind: "memory",
    ...base,
    async tx(names, fn) {
      const snapshot = Object.fromEntries(Object.entries(data).map(([s, m]) => [s, new Map([...m].map(([k, v]) => [k, clone(v)]))]));
      try {
        return await fn(base);
      } catch (err) {
        data = snapshot;
        throw err;
      }
    },
    async deleteDatabase() {
      data = Object.fromEntries(Object.keys(SCHEMA).map((s) => [s, new Map()]));
    },
    // test helper
    _dump() { return Object.fromEntries(Object.entries(data).map(([s, m]) => [s, [...m.values()]])); },
  };
}

export function uuid() {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === "function") return globalThis.crypto.randomUUID();
  const b = new Uint8Array(16);
  globalThis.crypto.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function localDate(d = new Date()) {
  const y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate();
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function shiftDate(isoDate, days) {
  const [y, m, d] = isoDate.split("-").map(Number);
  return localDate(new Date(y, m - 1, d + days));
}
