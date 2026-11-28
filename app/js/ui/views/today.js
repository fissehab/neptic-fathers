// Which day Today shows (DESIGN §5.10). The day comes from todayDay() in
// core/schedule.js, which pins {date, day_id} through the history store the
// front end hands it. If the calendar module is unavailable, a pinned record
// for the date is used, and failing that a deterministic stand-in (marked
// below) so the app still opens on a day.

import { services } from "../services.js";
import { ctx } from "../blocks.js";
import * as history from "../../store/history.js";
import { localDate } from "../../store/db.js";

function historyAdapter(store) {
  return {
    get: (date) => history.get(date).catch(() => null),
    put: (row) => {
      const d = store.day(row.day_id);
      return history.pin(row.date, row.day_id, d ? store.daySnapshot(d) : {}, { replace: true }).catch(() => null);
    },
  };
}

// Stand-in used only when core/schedule.js cannot be loaded: rotates through
// the published ordinary days by local day number.
function standInDay(store, now) {
  const days = store.liveDays().filter((d) => !d.kind || d.kind === "ordinary").sort((a, b) => (a.id < b.id ? -1 : 1));
  if (!days.length) return null;
  const n = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000);
  return days[n % days.length];
}

// schedule.js reads withdrawn as [{id, date}] (date = deploy date). The
// content bundle's own list wins; otherwise manifest.withdrawn is passed when
// it already has that shape.
function scheduleContent(store) {
  const raw = store.raw;
  if (raw.withdrawn) return raw;
  const w = store.manifest && store.manifest.withdrawn;
  if (Array.isArray(w) && w.length && w.every((x) => x && typeof x === "object" && x.id)) return { ...raw, withdrawn: w };
  return raw;
}

export async function resolveToday(now = new Date()) {
  const store = ctx.store;
  const date = localDate(now);
  const adapter = historyAdapter(store);
  if (services.schedule && typeof services.schedule.todayDay === "function") {
    try {
      const r = await services.schedule.todayDay({ now, content: scheduleContent(store), scheduleState: store.scheduleState, history: adapter });
      const day = r && r.dayId ? store.day(r.dayId) : null;
      if (day && store.isLive(day)) return { day, date, result: r };
    } catch (err) {
      console.warn("[neptic-fathers] todayDay failed:", err);
    }
  }
  const pinned = await adapter.get(date);
  if (pinned && store.day(pinned.day_id) && store.isLive(store.day(pinned.day_id))) return { day: store.day(pinned.day_id), date, result: null };
  const day = standInDay(store, now);
  if (day) await adapter.put({ date, day_id: day.id });
  return { day, date, result: null };
}
