import { AUDIO_CACHE, isOnline } from "./env.js";
function hex(buf) {
return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export class AudioCache {
constructor(env, name = AUDIO_CACHE) {
this.env = env;
this.name = name;
this.urls = new Set();
this.inflight = new Map();
}
available() {
return !!(this.env.caches && typeof this.env.caches.open === "function");
}
async _open() {
return this.env.caches.open(this.name);
}
async has(url) {
if (!this.available()) return false;
try {
const c = await this._open();
return !!(await c.match(url));
} catch {
return false;
}
}
store(url, sha256 = null) {
if (!this.available() || !this.env.fetch) return Promise.resolve(false);
if (this.inflight.has(url)) return this.inflight.get(url);
const p = (async () => {
try {
const c = await this._open();
if (await c.match(url)) return true;
if (!isOnline(this.env)) return false;
const res = await this.env.fetch(url, { cache: "no-cache" });
if (!res || !res.ok) return false;
if (sha256 && this.env.crypto && this.env.crypto.subtle) {
const buf = await res.clone().arrayBuffer();
const got = hex(await this.env.crypto.subtle.digest("SHA-256", buf));
if (got !== String(sha256).toLowerCase()) return false;
}
await c.put(url, res);
return true;
} catch {
return false;
} finally {
this.inflight.delete(url);
}
})();
this.inflight.set(url, p);
return p;
}
async resolve(url, sha256 = null) {
if (this.available()) {
try {
const c = await this._open();
const hit = await c.match(url);
if (hit && this.env.URL && typeof this.env.URL.createObjectURL === "function") {
const blob = await hit.blob();
const u = this.env.URL.createObjectURL(blob);
this.urls.add(u);
return { url: u, cached: true };
}
if (hit) return { url, cached: true };
} catch {
}
}
if (!isOnline(this.env)) return null;
this.store(url, sha256);
return { url, cached: false };
}
async remove(url) {
if (!this.available()) return false;
try { return await (await this._open()).delete(url); } catch { return false; }
}
release() {
if (!this.env.URL || typeof this.env.URL.revokeObjectURL !== "function") return;
for (const u of this.urls) this.env.URL.revokeObjectURL(u);
this.urls.clear();
}
}
export function silentWav(ms, sampleRate = 8000) {
const n = Math.max(1, Math.round((ms / 1000) * sampleRate));
const buf = new ArrayBuffer(44 + n);
const v = new DataView(buf);
const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
w(0, "RIFF"); v.setUint32(4, 36 + n, true); w(8, "WAVE");
w(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
w(36, "data"); v.setUint32(40, n, true);
new Uint8Array(buf, 44).fill(128);
return new Uint8Array(buf);
}
