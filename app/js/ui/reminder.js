// The optional morning reminder, free option only (DESIGN §5.12).
// Off by default; permission is asked only from the toggle tap. Where
// Periodic Background Sync exists (installed Chromium apps) the app
// registers "daily-lesson" with a 12-hour minimum interval. The service
// worker reads {enabled, time} from IndexedDB "neptic-fathers", store "kv",
// key "reminder", and shows the notification after that time if nothing was
// shown today (history store). Elsewhere the setting says plainly that free
// reminders are not available.

import * as settings from "../store/settings.js";
import { db } from "../store/db.js";

export const SYNC_TAG = "daily-lesson";
export const MIN_INTERVAL = 12 * 60 * 60 * 1000;

export function reminderSupport() {
  const supported = typeof window !== "undefined" && "serviceWorker" in navigator && "Notification" in window &&
    typeof ServiceWorkerRegistration !== "undefined" && "periodicSync" in ServiceWorkerRegistration.prototype;
  return { supported };
}

async function writeKv(value) {
  try { await (await db()).put("kv", { key: "reminder", value }); } catch { /* storage blocked */ }
}

export async function setReminder({ enabled, time }) {
  const value = { enabled: Boolean(enabled), time };
  if (!enabled) {
    settings.set("reminder", value);
    await writeKv(value);
    try {
      const reg = await navigator.serviceWorker.ready;
      await reg.periodicSync.unregister(SYNC_TAG);
    } catch { /* nothing registered */ }
    return { enabled: false, message: "The reminder is off." };
  }
  // Called from the toggle's change handler (a user gesture).
  let perm = Notification.permission;
  if (perm === "default") perm = await Notification.requestPermission();
  if (perm !== "granted") {
    settings.set("reminder", { enabled: false, time });
    return { enabled: false, message: "Notifications are blocked for this site. You can allow them in the browser's site settings." };
  }
  try {
    const reg = await navigator.serviceWorker.ready;
    if (navigator.permissions) {
      const p = await navigator.permissions.query({ name: "periodic-background-sync" }).catch(() => null);
      if (p && p.state === "denied") {
        settings.set("reminder", { enabled: false, time });
        return { enabled: false, message: "Install the app first: reminders work only in the installed app." };
      }
    }
    await reg.periodicSync.register(SYNC_TAG, { minInterval: MIN_INTERVAL });
  } catch {
    settings.set("reminder", { enabled: false, time });
    return { enabled: false, message: "This browser did not allow a background reminder. Install the app and try again." };
  }
  settings.set("reminder", value);
  await writeKv(value);
  return { enabled: true, message: `On. The reminder comes once a day after ${time}.` };
}
