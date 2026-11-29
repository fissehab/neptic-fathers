"""What each recorded audio file says, taken from the app's own speechtext.js (DESIGN 5.11,
docs/AUDIO_UPGRADE.md). Shared by tools/gen_audio.py, tools/verify_audio.py and tools/build_site.py.

No third-party imports: build_site runs this under .venv, gen/verify under work/tts/venv.

A *unit* is one recorded file:
    saying  <saying-id>          the attribution, a 0.4 s pause, the saying sentence by sentence
    intro   <day-id>-intro       the theme block ("Today's theme: X." and the day title)
    notes   <day-id>-notes       the context, meditation and question blocks, with 1 s between them

    {"id", "kind", "record", "blocks": [...],
     "items": [{"type": "speech", "block", "seg", "para", "spoken", "plain"} | {"type": "pause", "ms"}]}

`spoken` is exactly what the device voice says (pronunciations applied, Scripture references
expanded, page numbers dropped). `plain` is the same segment without the pronunciation map: the
words a listener should hear, used as the reference when the recording is transcribed.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from common import APP, CONTENT, ROOT, TOOLS  # noqa: E402

# Bump when the synthesis or the post-processing changes in a way that should re-render every file.
GEN_VERSION = "1"
VOICE = "af_heart"
SPEED = 0.92
LANG = "en-us"
SAMPLE_RATE = 24000
TTS_DIR = ROOT / "work" / "tts"
OUT_DIR = Path(os.environ.get("NF_AUDIO_OUT", TTS_DIR / "out"))
MANIFEST = Path(os.environ.get("NF_AUDIO_MANIFEST", TTS_DIR / "audio_manifest.json"))
VERIFY_RESULTS = Path(os.environ.get("NF_AUDIO_VERIFY", TTS_DIR / "verify_results.json"))
NOTE_BLOCKS = ("context", "meditation", "question")
# Respellings that the recorded voice reads badly, replaced for Kokoro only (the device voice and the
# displayed text are unchanged): {"overrides": {"<term or word>": "<what Kokoro is given>"}}.
OVERRIDES = Path(os.environ.get("NF_TTS_OVERRIDES", TOOLS / "tts_overrides.json"))

# Kokoro reads curly quotes and some symbols badly; the words are untouched.
_TTS_MAP = str.maketrans({"’": "'", "‘": "'", "“": '"', "”": '"', "«": '"', "»": '"', "…": "...",
                          "\u00a0": " ", "\u2009": " ", "\u200a": " "})


def load_overrides(content: dict | None = None, path: Path | None = None) -> dict[str, str]:
    """{text as speechtext speaks it: text for Kokoro}. A key that is a pronunciation-map term stands for
    that entry's `spoken` respelling (and those of its forms)."""
    path = path or OVERRIDES
    if not path.exists():
        return {}
    data = json.loads(path.read_text(encoding="utf-8")).get("overrides", {})
    entries = ((content or {}).get("pronunciations") or {}).get("entries", [])
    out = {}
    for term, kokoro in data.items():
        hit = [e for e in entries if term == e.get("term") or term in e.get("forms", [])]
        for e in hit:
            out[e.get("spoken") or e["term"]] = kokoro
        if not hit:
            out[term] = kokoro
    return out


_ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven",
         "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"]
_TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"]


def _two(n: int) -> str:
    return _ONES[n] if n < 20 else _TENS[n // 10] + ("-" + _ONES[n % 10] if n % 10 else "")


def year_words(y: int) -> str:
    """A year as it is said: 1919 "nineteen nineteen", 1905 "nineteen oh five", 2006 "two thousand six"."""
    if 2000 <= y <= 2009:
        return "two thousand" + (" " + _ONES[y % 10] if y % 10 else "")
    hi, lo = divmod(y, 100)
    if lo == 0:
        return f"{_two(hi)} hundred"
    return f"{_two(hi)} {'oh ' + _ONES[lo] if lo < 10 else _two(lo)}"


def expand_years(text: str) -> str:
    """Years and year ranges for the recorded voice, which otherwise reads "1919–2006" as "one thousand
    nine hundred nineteen two thousand six". Only 1100-2099 standing alone, never inside a reference."""
    yr = r"(?<![\d:.,])(1[1-9]\d\d|20\d\d)(?![\d:])"
    t = re.sub(yr + r"\s*[–—-]\s*" + yr, lambda m: f"{year_words(int(m.group(1)))} to {year_words(int(m.group(2)))}", text)
    return re.sub(yr, lambda m: year_words(int(m.group(1))), t)


def tts_text(spoken: str, overrides: dict[str, str] | None = None) -> str:
    """The text handed to Kokoro for one segment."""
    t = spoken
    for src in sorted(overrides or {}, key=len, reverse=True):
        t = re.sub(rf"(?<![\w-]){re.escape(src)}(?![\w-])", (overrides or {})[src], t)
    t = t.translate(_TTS_MAP)
    t = re.sub(r"\s*[—–]\s*", " — ", t)
    return re.sub(r"\s{2,}", " ", t).strip()

_NODE_UNITS = r"""
import { readFileSync } from "node:fs";
import * as st from "%(app)s/js/core/speechtext.js";
const content = JSON.parse(readFileSync(0, "utf8"));
const only = new Set(JSON.parse(process.argv[2] || "[]"));
const want = (id) => only.size === 0 || only.has(id);
const pron = content.pronunciations || {};
const both = (target, mode) => {
  const a = st.segments(target, mode, { content, pronunciations: pron });
  const b = st.segments(target, mode, { content, pronunciations: {} });
  if (a.length !== b.length) throw new Error(`segment count differs without pronunciations: ${target.id}`);
  return a.map((s, i) => (s.kind === "speech" ? { ...s, plain: b[i].spoken } : s));
};
const item = (s) => (s.kind === "pause" ? { type: "pause", ms: s.ms }
  : { type: "speech", block: s.block, seg: s.seg, para: s.para || 0, spoken: s.spoken, plain: s.plain });
const units = [];
for (const s of content.sayings) {
  if ((s.use || "main") !== "main" || !want(s.id)) continue;
  const segs = both({ kind: "saying", id: s.id }, "sayings");
  const blocks = [...new Set(segs.filter((x) => x.kind === "speech").map((x) => x.block))];
  units.push({ id: s.id, kind: "saying", record: s.id, blocks, items: segs.map(item) });
}
const NOTES = ["context", "meditation", "question"];
for (const d of content.days) {
  const segs = both({ kind: "day", id: d.id }, "full");
  if (want(`${d.id}-intro`)) {
    const items = segs.filter((x) => x.kind === "speech" && x.block === "theme").map(item);
    if (items.length) units.push({ id: `${d.id}-intro`, kind: "intro", record: d.id, blocks: ["theme"], items });
  }
  if (want(`${d.id}-notes`)) {
    const first = segs.findIndex((x) => x.kind === "speech" && NOTES.includes(x.block));
    if (first >= 0) {
      const part = segs.slice(first).filter((x) => x.kind === "speech" || NOTES.includes(x.after));
      while (part.length && part[part.length - 1].kind === "pause") part.pop();
      const blocks = [...new Set(part.filter((x) => x.kind === "speech").map((x) => x.block))];
      units.push({ id: `${d.id}-notes`, kind: "notes", record: d.id, blocks, items: part.map(item) });
    }
  }
}
process.stdout.write(JSON.stringify(units));
"""


def run_node(script: str, *args: str, stdin: str | None = None) -> str:
    with tempfile.NamedTemporaryFile("w", suffix=".mjs", dir=ROOT / "tools", delete=False,
                                     prefix=".nfaudio-") as f:
        f.write(script)
        path = f.name
    try:
        res = subprocess.run(["node", path, *args], cwd=ROOT, input=stdin, capture_output=True, text=True)
    finally:
        os.unlink(path)
    if res.returncode != 0:
        raise RuntimeError(f"node failed: {res.stderr.strip()[:2000]}")
    return res.stdout


def compiled_content(content_dir: Path = CONTENT) -> dict:
    """The content exactly as the app receives it (build_site.compile_content)."""
    import build_site
    content, problems = build_site.compile_content(build_site.load_source(content_dir), version="")
    if problems:
        print("audio: content problems (continuing):\n  " + "\n  ".join(problems[:20]), file=sys.stderr)
    return content


def units_for(content: dict, only: list[str] | None = None, app: Path = APP) -> list[dict]:
    """Every audio unit of the content (or only the named unit ids)."""
    out = run_node(_NODE_UNITS % {"app": Path(app).resolve().as_posix()}, json.dumps(sorted(only or [])),
                   stdin=json.dumps(content, ensure_ascii=False))
    units = json.loads(out)
    ov = load_overrides(content)
    for u in units:
        for i in u["items"]:
            if i["type"] == "speech":
                i["tts"] = expand_years(tts_text(i["spoken"], ov))
                i["override"] = i["tts"] != tts_text(i["spoken"])
    return units


def speech_items(unit: dict) -> list[dict]:
    return [i for i in unit["items"] if i["type"] == "speech"]


def text_hash(unit: dict, voice: str = VOICE, speed: float = SPEED, lang: str = LANG) -> str:
    """Hash of everything that decides the sound of a file. A saying's block name (s1/s2/s3) is left
    out so that moving a saying to another position does not re-render it."""
    items = []
    for i in unit["items"]:
        if i["type"] == "pause":
            items.append(["p", i["ms"]])
        else:
            row = ["s", i["block"] if unit["kind"] == "notes" else "", i["seg"], i["para"], i["spoken"]]
            if i.get("override"):
                row.append(i["tts"])          # a recorded-voice override changes the sound
            items.append(row)
    payload = {"v": GEN_VERSION, "voice": voice, "speed": speed, "lang": lang, "kind": unit["kind"], "items": items}
    return hashlib.sha256(json.dumps(payload, ensure_ascii=False, sort_keys=True).encode("utf-8")).hexdigest()


def file_name(unit_id: str, sha256: str) -> str:
    """`<id>.<sha8>.m4a`, sha8 being the first 8 hex digits of the file's own SHA-256."""
    return f"{unit_id}.{sha256[:8]}.m4a"


def load_manifest(path: Path = MANIFEST) -> dict:
    if path.exists():
        data = json.loads(path.read_text(encoding="utf-8"))
        data.setdefault("files", {})
        return data
    return {"version": 1, "voice": VOICE, "speed": SPEED, "lang": LANG, "files": {}}


def save_manifest(manifest: dict, path: Path = MANIFEST) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(manifest, ensure_ascii=False, indent=1, sort_keys=True), encoding="utf-8")
    os.replace(tmp, path)


def audio_record(entry: dict) -> dict:
    """The frozen-schema `audio` object for a record (schema/_defs.schema.json#/$defs/audio)."""
    return {"src": f"audio/{entry['file']}", "sha256": entry["sha256"], "duration": entry["duration"],
            "voice": entry.get("voice") or VOICE, "cues": [{"seg": c["seg"], "t": c["t"]} for c in entry["cues"]]}


def verified(entry: dict, results: dict) -> bool:
    """True when tools/verify_audio.py passed this exact file (or a person accepted it after listening)."""
    r = results.get(entry["id"]) if results else None
    return bool(r) and r.get("sha256") == entry["sha256"] and (not r.get("problems") or r.get("accepted", False))


def attach_audio(content: dict, manifest_path: Path = MANIFEST, out_dir: Path = OUT_DIR,
                 app: Path = APP, results_path: Path | None = VERIFY_RESULTS,
                 kinds: tuple[str, ...] | None = None) -> tuple[list[Path], dict]:
    """Fills each compiled record's `audio` field from the generated files whose text still matches the
    current content and that passed verification (results_path=None skips that requirement). A stale,
    unverified or missing file leaves the field null, so that part falls back to the device voice.
    `kinds` (e.g. ("saying",)) limits which parts get recordings; the rest use the device voice.
    Returns (files to publish under site/audio/, stats)."""
    stats = {"attached": 0, "stale": [], "missing": 0, "units": 0, "unverified": []}
    results = None
    if results_path is not None:
        results = json.loads(results_path.read_text(encoding="utf-8")) if results_path.exists() else {}
    if not manifest_path.exists():
        return [], stats
    manifest = load_manifest(manifest_path)["files"]
    if not manifest:
        return [], stats
    units = units_for(content, app=app)
    if kinds is not None:
        units = [u for u in units if u["kind"] in kinds]
    stats["units"] = len(units)
    say_by = {s["id"]: s for s in content["sayings"]}
    day_by = {d["id"]: d for d in content["days"]}
    files: list[Path] = []
    for u in units:
        e = manifest.get(u["id"])
        path = out_dir / e["file"] if e else None
        if not e or not path.exists():
            stats["missing"] += 1
            continue
        if e.get("text_hash") != text_hash(u) or len(e.get("cues", [])) != len(speech_items(u)):
            stats["stale"].append(u["id"])
            continue
        if results is not None and not verified(e, results):
            stats["unverified"].append(u["id"])
            continue
        rec = audio_record(e)
        if u["kind"] == "saying":
            say_by[u["record"]]["audio"] = rec
        else:
            d = day_by[u["record"]]
            a = d.get("audio") if isinstance(d.get("audio"), dict) else {}
            a = {"intro": a.get("intro"), "notes": a.get("notes")}
            a[u["kind"]] = rec
            d["audio"] = a
        files.append(path)
        stats["attached"] += 1
    return files, stats
