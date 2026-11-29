// Export, import (with merge) and Erase all (DESIGN §5.15).
//
// The backup format is schema/backup.schema.json. BACKUP_SCHEMA below is the
// same document (a node test asserts they are identical), checked by the
// small JSON Schema validator in this file, so a file is validated before
// anything is written.
//
// Import merges in one transaction:
// - journal: merge by UUID; identical entries are de-duplicated; on a conflict
//   (same UUID or same {day, date} with different text) both are kept and the
//   imported one is labelled "(from backup)";
// - favorites and history are combined (the device keeps its own rows);
// - path positions: the later timestamp wins.
// Erase all removes only names this app owns: the "neptic-fathers" database
// and "neptic-fathers:*" localStorage keys.

import { db, uuid } from "./db.js";
import { primaryKey, backupKey } from "./journal.js";
import { keyOf, cleanSnapshot } from "./favorites.js";
import { removeOwnKeys, PREFIX } from "./settings.js";

export const FORMAT = "neptic-fathers-backup";
export const FROM_BACKUP_LABEL = "(from backup)";

export const BACKUP_SCHEMA = {
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://fissehab.github.io/neptic-fathers/schema/backup.schema.json",
  "title": "The Neptic Fathers backup",
  "description": "A reader's private data exported from the app: journal, favorites, path positions and, optionally, history. Snapshots name an item; they never hold saying text.",
  "type": "object",
  "required": [
    "format",
    "version",
    "exported_at",
    "journal",
    "favorites",
    "paths"
  ],
  "additionalProperties": false,
  "properties": {
    "format": {
      "const": "neptic-fathers-backup"
    },
    "version": {
      "const": 1
    },
    "app_version": {
      "type": [
        "string",
        "null"
      ],
      "maxLength": 64
    },
    "exported_at": {
      "type": "string",
      "format": "date-time"
    },
    "journal": {
      "type": "array",
      "items": {
        "$ref": "#/$defs/journalEntry"
      }
    },
    "favorites": {
      "type": "array",
      "items": {
        "$ref": "#/$defs/favorite"
      }
    },
    "paths": {
      "type": "array",
      "items": {
        "$ref": "#/$defs/pathPosition"
      }
    },
    "history": {
      "type": "array",
      "items": {
        "$ref": "#/$defs/historyRow"
      }
    }
  },
  "$defs": {
    "recordId": {
      "type": "string",
      "pattern": "^[a-z0-9]+(-[a-z0-9]+)*$",
      "maxLength": 40
    },
    "uuid": {
      "type": "string",
      "pattern": "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$"
    },
    "localDate": {
      "type": "string",
      "pattern": "^[0-9]{4}-[0-9]{2}-[0-9]{2}$"
    },
    "timestamp": {
      "type": "string",
      "format": "date-time"
    },
    "label": {
      "type": "string",
      "maxLength": 200
    },
    "snapshot": {
      "type": "object",
      "additionalProperties": false,
      "properties": {
        "title": {
          "$ref": "#/$defs/label"
        },
        "theme": {
          "$ref": "#/$defs/label"
        },
        "saint": {
          "$ref": "#/$defs/label"
        },
        "reference": {
          "$ref": "#/$defs/label"
        },
        "saints": {
          "type": "array",
          "maxItems": 3,
          "items": {
            "$ref": "#/$defs/label"
          }
        }
      }
    },
    "journalEntry": {
      "type": "object",
      "required": [
        "id",
        "day_id",
        "local_date",
        "text",
        "created",
        "updated"
      ],
      "additionalProperties": false,
      "properties": {
        "id": {
          "$ref": "#/$defs/uuid"
        },
        "day_id": {
          "$ref": "#/$defs/recordId"
        },
        "local_date": {
          "$ref": "#/$defs/localDate"
        },
        "text": {
          "type": "string",
          "maxLength": 100000
        },
        "created": {
          "$ref": "#/$defs/timestamp"
        },
        "updated": {
          "$ref": "#/$defs/timestamp"
        },
        "from_backup": {
          "type": "boolean"
        },
        "snapshot": {
          "$ref": "#/$defs/snapshot"
        }
      }
    },
    "favorite": {
      "type": "object",
      "required": [
        "kind",
        "id",
        "saved_at"
      ],
      "additionalProperties": false,
      "properties": {
        "kind": {
          "enum": [
            "day",
            "saying"
          ]
        },
        "id": {
          "$ref": "#/$defs/recordId"
        },
        "saved_at": {
          "$ref": "#/$defs/timestamp"
        },
        "snapshot": {
          "$ref": "#/$defs/snapshot"
        }
      }
    },
    "pathPosition": {
      "type": "object",
      "required": [
        "path_id",
        "position",
        "updated"
      ],
      "additionalProperties": false,
      "properties": {
        "path_id": {
          "$ref": "#/$defs/recordId"
        },
        "position": {
          "type": "integer",
          "minimum": 0
        },
        "updated": {
          "$ref": "#/$defs/timestamp"
        }
      }
    },
    "historyRow": {
      "type": "object",
      "required": [
        "date",
        "day_id"
      ],
      "additionalProperties": false,
      "properties": {
        "date": {
          "$ref": "#/$defs/localDate"
        },
        "day_id": {
          "$ref": "#/$defs/recordId"
        },
        "ts": {
          "$ref": "#/$defs/timestamp"
        },
        "snapshot": {
          "$ref": "#/$defs/snapshot"
        }
      }
    }
  }
};

// ------------------------------------------------------------ validator
// Supports the keywords the backup schema uses: type, const, enum, required,
// properties, additionalProperties, items, pattern, maxLength, minimum,
// maxItems, format (date-time) and local "$ref": "#/$defs/...".

const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

function typeOf(v) {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  if (typeof v === "number") return Number.isInteger(v) ? "integer" : "number";
  return typeof v;
}

export function validate(value, schema = BACKUP_SCHEMA) {
  const errors = [];
  const root = schema;
  const walk = (v, s, path) => {
    if (errors.length > 20) return;
    if (s.$ref) {
      const name = s.$ref.replace("#/$defs/", "");
      return walk(v, root.$defs[name], path);
    }
    if ("const" in s && v !== s.const) errors.push(`${path}: must be ${JSON.stringify(s.const)}`);
    if (s.enum && !s.enum.includes(v)) errors.push(`${path}: must be one of ${s.enum.join(", ")}`);
    if (s.type) {
      const types = Array.isArray(s.type) ? s.type : [s.type];
      const t = typeOf(v);
      if (!types.includes(t) && !(t === "integer" && types.includes("number"))) {
        errors.push(`${path}: expected ${types.join(" or ")}`);
        return;
      }
    }
    if (typeof v === "string") {
      if (s.maxLength != null && [...v].length > s.maxLength) errors.push(`${path}: too long`);
      if (s.pattern && !new RegExp(s.pattern, "u").test(v)) errors.push(`${path}: bad format`);
      if (s.format === "date-time" && (!DATE_TIME.test(v) || Number.isNaN(Date.parse(v)))) errors.push(`${path}: not a date-time`);
    }
    if (typeof v === "number" && s.minimum != null && v < s.minimum) errors.push(`${path}: below ${s.minimum}`);
    if (Array.isArray(v)) {
      if (s.maxItems != null && v.length > s.maxItems) errors.push(`${path}: too many items`);
      if (s.items) v.forEach((item, i) => walk(item, s.items, `${path}[${i}]`));
    }
    if (v && typeof v === "object" && !Array.isArray(v)) {
      for (const r of s.required || []) if (!(r in v)) errors.push(`${path}: missing ${r}`);
      const props = s.properties || {};
      for (const [k, item] of Object.entries(v)) {
        if (props[k]) walk(item, props[k], `${path}.${k}`);
        else if (s.additionalProperties === false) errors.push(`${path}: unexpected ${k}`);
      }
    }
  };
  walk(value, schema, "$");
  return { valid: errors.length === 0, errors };
}

// ------------------------------------------------------------ export

const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));

export async function exportBackup({ includeHistory = false, appVersion = null, now = new Date() } = {}) {
  const d = await db();
  const journal = (await d.getAll("journal")).map((e) => ({
    ...pick(e, ["id", "day_id", "local_date", "text", "created", "updated"]),
    from_backup: Boolean(e.from_backup),
    snapshot: cleanSnapshot(e.snapshot || {}),
  }));
  const favorites = (await d.getAll("favorites")).map((f) => ({
    ...pick(f, ["kind", "id", "saved_at"]), snapshot: cleanSnapshot(f.snapshot || {}),
  }));
  const paths = (await d.getAll("paths")).map((p) => pick(p, ["path_id", "position", "updated"]));
  const out = { format: FORMAT, version: 1, app_version: appVersion, exported_at: now.toISOString(), journal, favorites, paths };
  if (includeHistory) {
    out.history = (await d.getAll("history")).map((h) => ({
      ...pick(h, ["date", "day_id", "ts"]), snapshot: cleanSnapshot(h.snapshot || {}),
    }));
  }
  return out;
}

export function backupFileName(now = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `neptic-fathers-backup-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}.json`;
}

// ------------------------------------------------------------ import

export class BackupError extends Error {
  constructor(message, errors = []) {
    super(message);
    this.name = "BackupError";
    this.errors = errors;
  }
}

export function parseBackup(textOrObject) {
  let obj = textOrObject;
  if (typeof textOrObject === "string") {
    try { obj = JSON.parse(textOrObject); } catch { throw new BackupError("This file is not a Neptic Fathers backup."); }
  }
  const { valid, errors } = validate(obj);
  if (!valid) throw new BackupError("This file is not a valid Neptic Fathers backup.", errors);
  return obj;
}

export async function importBackup(textOrObject) {
  const data = parseBackup(textOrObject);
  const summary = { journalAdded: 0, journalSkipped: 0, journalConflicts: 0, favoritesAdded: 0, historyAdded: 0, pathsUpdated: 0 };
  const d = await db();
  await d.tx(["journal", "favorites", "history", "paths"], async (t) => {
    const all = await t.getAll("journal");
    const byId = new Map(all.map((e) => [e.id, e]));
    const sameText = (a, b) => a.text === b.text;
    const duplicateOnDay = (e) => all.some((x) => x.day_id === e.day_id && x.local_date === e.local_date && sameText(x, e));

    // Roles survive a round trip: the entries that were the device's own
    // (from_backup false) are placed first, so they take the primary slot of
    // their {day, date}; entries that were imported alongside stay alongside.
    // An entry already on this device is never displaced: an incoming entry
    // for the same {day, date} is kept next to it, marked "from backup".
    const incoming = data.journal.map((e, i) => [e, i])
      .sort((a, b) => (Boolean(a[0].from_backup) - Boolean(b[0].from_backup)) || a[1] - b[1])
      .map(([e]) => e);
    for (const e of incoming) {
      const existing = byId.get(e.id);
      if (existing && existing.day_id === e.day_id && existing.local_date === e.local_date && sameText(existing, e)) {
        summary.journalSkipped++;
        continue;
      }
      if (duplicateOnDay(e)) { summary.journalSkipped++; continue; }
      const primary = all.find((x) => x.key === primaryKey(e.day_id, e.local_date));
      const snapshot = cleanSnapshot(e.snapshot || {});
      let rec;
      if (!e.from_backup && !existing && !primary) {
        rec = { ...e, key: primaryKey(e.day_id, e.local_date), from_backup: false, snapshot };
        summary.journalAdded++;
      } else {
        const id = existing ? uuid() : e.id;
        rec = { ...e, id, key: backupKey(e.day_id, e.local_date, id), from_backup: true, snapshot };
        if (e.from_backup && !existing) summary.journalAdded++;
        else summary.journalConflicts++;
      }
      await t.put("journal", rec);
      all.push(rec);
      byId.set(rec.id, rec);
    }

    for (const f of data.favorites) {
      const key = keyOf(f.kind, f.id);
      if (await t.get("favorites", key)) continue;
      await t.put("favorites", { key, kind: f.kind, id: f.id, saved_at: f.saved_at, snapshot: cleanSnapshot(f.snapshot || {}) });
      summary.favoritesAdded++;
    }

    for (const h of data.history || []) {
      if (await t.get("history", h.date)) continue;
      await t.put("history", { date: h.date, day_id: h.day_id, ts: h.ts || new Date().toISOString(), snapshot: cleanSnapshot(h.snapshot || {}) });
      summary.historyAdded++;
    }

    for (const p of data.paths) {
      const cur = await t.get("paths", p.path_id);
      if (cur && Date.parse(cur.updated) >= Date.parse(p.updated)) continue;
      await t.put("paths", { path_id: p.path_id, position: p.position, updated: p.updated });
      summary.pathsUpdated++;
    }
  });
  return summary;
}

// ------------------------------------------------------------ erase

export const OWN_NAMES = Object.freeze({ database: "neptic-fathers", storagePrefix: PREFIX, cachePrefix: "neptic-fathers-" });

export const AUDIO_CACHE = "neptic-fathers-audio-v1";

// Removes the reader's data: the IndexedDB database, our localStorage keys and
// the downloaded audio cache. The app shell and readings caches stay, so the
// app still opens offline; nothing outside our own names is touched.
export async function eraseAll({ cacheStorage = globalThis.caches } = {}) {
  const d = await db();
  await d.deleteDatabase();
  const keys = removeOwnKeys();
  // The per-tab reading positions (sessionStorage) go too.
  try {
    const ss = globalThis.sessionStorage;
    if (ss) for (const k of Object.keys(ss)) if (k.startsWith(PREFIX)) { ss.removeItem(k); keys.push(k); }
  } catch { /* blocked */ }
  const caches = [];
  if (cacheStorage && typeof cacheStorage.delete === "function") {
    try { if (await cacheStorage.delete(AUDIO_CACHE)) caches.push(AUDIO_CACHE); } catch { /* blocked */ }
  }
  return { database: OWN_NAMES.database, keys, caches };
}
