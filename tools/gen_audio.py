#!/usr/bin/env python3
"""Generate the recorded Listen audio with Kokoro (local, offline), voice af_heart (DESIGN 5.11,
docs/AUDIO_UPGRADE.md). Runs with work/tts/venv:

    work/tts/venv/bin/python tools/gen_audio.py               # every saying, day intro and day notes (incremental)
    work/tts/venv/bin/python tools/gen_audio.py --only ward-poemen-021,humility-07-notes
    work/tts/venv/bin/python tools/gen_audio.py --kind saying --limit 5
    work/tts/venv/bin/python tools/gen_audio.py --script ward-poemen-021   # print what a file says
    work/tts/venv/bin/python tools/gen_audio.py --force       # re-render even unchanged files

The words come from app/js/core/speechtext.js (run in node over the compiled content), so recorded
and device audio say exactly the same thing: pronunciations, Scripture references in LXX numbering,
no page numbers. Each speech segment (a lead or one sentence) is synthesised on its own and the
pieces are joined with fixed silences, which gives exact cue times for highlighting.

Output, in work/tts/out/ (git-ignored): `<id>.<sha8>.m4a`, 24 kHz mono AAC (afconvert), about
-18 LUFS, short fades. work/tts/audio_manifest.json records, per file, the hash of the text it was
made from: a file whose text is unchanged is skipped. tools/build_site.py publishes the files
into site/audio/ and fills each record's `audio` field.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import audio_text as at  # noqa: E402

MODEL = at.TTS_DIR / "kokoro-v1.0.onnx"
VOICES = at.TTS_DIR / "voices-v1.0.bin"
TARGET_LUFS = -18.0
PEAK_CEILING_DB = -1.0
SENTENCE_GAP = 0.32      # s between sentences of one paragraph
PARAGRAPH_GAP = 0.70     # s between paragraphs
CLAUSE_GAP = 0.12        # s between the pieces of a sentence split at its clauses
FADE_IN = 0.015
FADE_OUT = 0.040
EDGE_FADE = 0.006        # every synthesised piece, against clicks at the joins
CHUNKINGS = ("sentence", "clause", "continuous")

def tts_text(spoken: str, overrides: dict[str, str] | None = None) -> str:
    """The text handed to Kokoro for one segment (audio_text.tts_text)."""
    return at.tts_text(spoken, overrides)


def clause_pieces(text: str, min_words: int = 6) -> list[str]:
    """A sentence split after commas, semicolons and colons, pieces of at least `min_words` words."""
    parts = re.split(r"(?<=[,;:])\s+", text)
    out: list[str] = []
    for p in parts:
        if out and len(out[-1].split()) < min_words:
            out[-1] = f"{out[-1]} {p}"
        else:
            out.append(p)
    if len(out) > 1 and len(out[-1].split()) < min_words:
        out[-2] = f"{out[-2]} {out.pop()}"
    return out


def gap_after(items: list[dict], i: int) -> float:
    """Seconds of silence after speech item i (0 at the end of the file)."""
    if i + 1 >= len(items):
        return 0.0
    nxt = items[i + 1]
    if nxt["type"] == "pause":
        return nxt["ms"] / 1000.0
    cur = items[i]
    if nxt["block"] != cur["block"]:
        return 1.0
    if nxt["para"] != cur["para"]:
        return PARAGRAPH_GAP
    return SENTENCE_GAP


def plan(units: list[dict], manifest: dict, out_dir: Path, force: bool = False) -> tuple[list[dict], list[dict]]:
    """(units to render, units skipped because their text hash is unchanged and the file exists)."""
    todo, skip = [], []
    files = manifest.get("files", {})
    for u in units:
        e = files.get(u["id"])
        if not force and e and e.get("text_hash") == at.text_hash(u) and (out_dir / e["file"]).exists():
            skip.append(u)
        else:
            todo.append(u)
    return todo, skip


# --------------------------------------------------------------------------- synthesis (worker side)

_KOKORO = None


def _kokoro(threads: int = 0):
    global _KOKORO
    if _KOKORO is None:
        import onnxruntime as rt
        from kokoro_onnx import Kokoro
        opts = rt.SessionOptions()
        if threads:
            opts.intra_op_num_threads = threads
            opts.inter_op_num_threads = 1
        sess = rt.InferenceSession(str(MODEL), sess_options=opts, providers=["CPUExecutionProvider"])
        _KOKORO = Kokoro.from_session(sess, str(VOICES))
    return _KOKORO


def _fade(a, n_in: int, n_out: int):
    import numpy as np
    a = a.astype(np.float32, copy=True)
    if n_in and len(a) > n_in:
        a[:n_in] *= np.linspace(0.0, 1.0, n_in, dtype=np.float32)
    if n_out and len(a) > n_out:
        a[-n_out:] *= np.linspace(1.0, 0.0, n_out, dtype=np.float32)
    return a


def _synth(text: str, chunking: str, threads: int):
    import numpy as np
    k = _kokoro(threads)
    sr = at.SAMPLE_RATE
    edge = int(EDGE_FADE * sr)
    if chunking == "continuous":
        a, _ = k.create(text, voice=at.VOICE, speed=at.SPEED, lang=at.LANG, continuous=True)
        return _fade(a, edge, edge)
    pieces = clause_pieces(text) if chunking == "clause" else [text]
    out = []
    for j, p in enumerate(pieces):
        a, _ = k.create(p, voice=at.VOICE, speed=at.SPEED, lang=at.LANG)
        out.append(_fade(a, edge, edge))
        if j + 1 < len(pieces):
            out.append(np.zeros(int(CLAUSE_GAP * sr), dtype=np.float32))
    return np.concatenate(out)


def render(unit: dict, chunking: str = "sentence", threads: int = 0):
    """(samples float32 at 24 kHz, cues [{block, seg, t}]) for a unit, before loudness and fades."""
    import numpy as np
    sr = at.SAMPLE_RATE
    items = unit["items"]
    parts, cues, n = [], [], 0
    for i, it in enumerate(items):
        if it["type"] != "speech":
            continue
        text = it.get("tts") or tts_text(it["spoken"])
        if re.search(r"[^\W_]", text):
            a = _synth(text, chunking, threads)
        else:   # a segment with no words (a stray closing quote): keep its cue, 50 ms of silence
            a = np.zeros(int(0.05 * sr), dtype=np.float32)
        cues.append({"block": it["block"], "seg": it["seg"], "t": round(n / sr, 3)})
        parts.append(a)
        n += len(a)
        g = int(round(gap_after(items, i) * sr))
        if g:
            parts.append(np.zeros(g, dtype=np.float32))
            n += g
    return np.concatenate(parts), cues


def limit(x, ceiling: float, block: int = 120, attack_blocks: int = 2, release_s: float = 0.12):
    """A look-ahead peak limiter: the gain dips smoothly around the rare synthesis peaks that would pass
    `ceiling`, instead of turning the whole file down. Guarantees |x| <= ceiling."""
    import numpy as np
    n = len(x)
    if n == 0 or float(np.max(np.abs(x))) <= ceiling:
        return x
    nb = -(-n // block)
    pad = np.ones(nb * block)
    a = np.abs(x)
    with np.errstate(divide="ignore"):
        pad[:n] = np.minimum(1.0, ceiling / np.maximum(a, 1e-12))
    bmin = pad.reshape(nb, block).min(axis=1)
    env = bmin.copy()
    env[1:] = np.minimum(env[1:], bmin[:-1])
    env[:-1] = np.minimum(env[:-1], bmin[1:])
    rel = block / (release_s * at.SAMPLE_RATE)
    att = 1.0 / max(1, attack_blocks)
    e = env.tolist()
    for k in range(1, nb):                      # release: recover slowly after a peak
        e[k] = min(e[k], e[k - 1] + rel)
    for k in range(nb - 2, -1, -1):             # attack: ramp down ahead of a peak
        e[k] = min(e[k], e[k + 1] + att)
    centres = np.arange(nb) * block + block / 2
    g = np.interp(np.arange(n), centres, np.asarray(e))
    y = x * g
    return np.clip(y, -ceiling, ceiling)


def master(samples):
    """Loudness-normalised to about -18 LUFS with the peak kept under -1 dBFS, and edge fades.
    Returns (samples, integrated LUFS, peak dBFS)."""
    import numpy as np
    import pyloudnorm as pyln
    sr = at.SAMPLE_RATE
    x = samples.astype(np.float64)
    meter = pyln.Meter(sr)
    lufs = meter.integrated_loudness(x) if len(x) >= sr // 2 else float("-inf")
    if np.isfinite(lufs):
        x = x * (10 ** ((TARGET_LUFS - lufs) / 20))
    x = limit(x, 10 ** (PEAK_CEILING_DB / 20))
    x = _fade(x.astype(np.float32), int(FADE_IN * sr), int(FADE_OUT * sr))
    out_lufs = meter.integrated_loudness(x.astype(np.float64)) if len(x) >= sr // 2 else float("-inf")
    peak = float(np.max(np.abs(x))) if len(x) else 0.0
    return x, round(float(out_lufs), 2), round(20 * np.log10(max(peak, 1e-9)), 2)


def encode(samples, dest_dir: Path, unit_id: str, tmp_dir: Path) -> tuple[Path, str, int]:
    """Writes `<id>.<sha8>.m4a` (AAC via afconvert; no -b: it fails at 24 kHz). (path, sha256, bytes)."""
    import soundfile as sf
    tmp_dir.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=tmp_dir) as td:
        wav = Path(td) / f"{unit_id}.wav"
        m4a = Path(td) / f"{unit_id}.m4a"
        sf.write(wav, samples, at.SAMPLE_RATE, subtype="PCM_16")
        subprocess.run(["afconvert", "-f", "m4af", "-d", "aac", str(wav), str(m4a)], check=True,
                       capture_output=True)
        data = m4a.read_bytes()
        sha = hashlib.sha256(data).hexdigest()
        dest_dir.mkdir(parents=True, exist_ok=True)
        dest = dest_dir / at.file_name(unit_id, sha)
        shutil.move(str(m4a), dest)
    return dest, sha, len(data)


def make_file(unit: dict, out_dir: str, chunking: str = "sentence", threads: int = 0) -> dict:
    """Renders, masters and encodes one unit. Returns its manifest entry (worker entry point)."""
    t0 = time.time()
    out = Path(out_dir)
    samples, cues = render(unit, chunking, threads)
    samples, lufs, peak = master(samples)
    path, sha, size = encode(samples, out, unit["id"], at.TTS_DIR / "tmp")
    return {"id": unit["id"], "kind": unit["kind"], "record": unit["record"], "blocks": unit["blocks"],
            "file": path.name, "sha256": sha, "bytes": size,
            "duration": round(len(samples) / at.SAMPLE_RATE, 3), "cues": cues,
            "text_hash": at.text_hash(unit), "voice": at.VOICE, "speed": at.SPEED, "lang": at.LANG,
            "chunking": chunking, "lufs": lufs, "peak_db": peak, "gen_version": at.GEN_VERSION,
            "render_seconds": round(time.time() - t0, 2)}


def _init_worker():
    os.environ.setdefault("OMP_NUM_THREADS", "1")


def store_entry(manifest: dict, entry: dict, out_dir: Path) -> None:
    """Puts an entry into the manifest and deletes the file it replaces."""
    old = manifest["files"].get(entry["id"])
    if old and old.get("file") != entry["file"]:
        p = out_dir / old["file"]
        if p.exists():
            p.unlink()
    manifest["files"][entry["id"]] = entry


def prune(manifest: dict, out_dir: Path, keep_ids: set[str]) -> list[str]:
    """Drops manifest entries for units that no longer exist and deletes files nothing references."""
    gone = [k for k in manifest["files"] if k not in keep_ids]
    for k in gone:
        del manifest["files"][k]
    live = {e["file"] for e in manifest["files"].values()}
    removed = []
    if out_dir.is_dir():
        for p in out_dir.glob("*.m4a"):
            if p.name not in live:
                p.unlink()
                removed.append(p.name)
    return gone + removed


def generate(units: list[dict], out_dir: Path = at.OUT_DIR, manifest_path: Path = at.MANIFEST,
             jobs: int = 3, threads: int = 3, force: bool = False, log=print) -> dict:
    manifest = at.load_manifest(manifest_path)
    todo, skip = plan(units, manifest, out_dir, force)
    log(f"gen_audio: {len(units)} files: {len(skip)} unchanged, {len(todo)} to render "
        f"({jobs} workers x {threads} threads)")
    t0 = time.time()
    done, failed = 0, []
    todo.sort(key=lambda u: -sum(len(i.get("spoken", "")) for i in u["items"]))
    with ProcessPoolExecutor(max_workers=jobs, initializer=_init_worker) as ex:
        futs = {ex.submit(make_file, u, str(out_dir), "sentence", threads): u for u in todo}
        for f in as_completed(futs):
            u = futs[f]
            try:
                entry = f.result()
            except Exception as e:  # noqa: BLE001 - report and continue with the rest
                failed.append({"id": u["id"], "error": f"{type(e).__name__}: {e}"})
                log(f"  FAILED {u['id']}: {e}")
                continue
            store_entry(manifest, entry, out_dir)
            at.save_manifest(manifest, manifest_path)       # after every file, so an interrupted run resumes
            done += 1
            if done % 25 == 0 or done == len(todo):
                el = time.time() - t0
                log(f"  {done}/{len(todo)} rendered, {el / 60:.1f} min, ~{el / done * (len(todo) - done) / 60:.1f} min left")
    at.save_manifest(manifest, manifest_path)
    elapsed = time.time() - t0
    entries = [manifest["files"][u["id"]] for u in units if u["id"] in manifest["files"]]
    summary = {"files": len(entries), "rendered": done, "skipped": len(skip), "failed": failed,
               "seconds": round(elapsed, 1),
               "audio_seconds": round(sum(e["duration"] for e in entries), 1),
               "bytes": sum(e["bytes"] for e in entries)}
    log(f"gen_audio: rendered {done} in {elapsed / 60:.1f} min; {summary['files']} files, "
        f"{summary['audio_seconds'] / 3600:.2f} h of audio, {summary['bytes'] / 1e6:.1f} MB"
        + (f"; {len(failed)} FAILED" if failed else ""))
    return summary


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--content", type=Path, default=at.CONTENT)
    ap.add_argument("--app", type=Path, default=at.APP, help="the app whose speechtext.js gives the words")
    ap.add_argument("--out", type=Path, default=at.OUT_DIR)
    ap.add_argument("--manifest", type=Path, default=at.MANIFEST)
    ap.add_argument("--only", help="comma-separated unit ids (saying id, <day>-intro, <day>-notes)")
    ap.add_argument("--kind", choices=["saying", "intro", "notes"])
    ap.add_argument("--limit", type=int)
    ap.add_argument("--jobs", type=int, default=3)
    ap.add_argument("--threads", type=int, default=3)
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--no-prune", action="store_true", help="keep files of units that no longer exist")
    ap.add_argument("--script", metavar="ID", help="print what the file ID says and exit")
    a = ap.parse_args(argv)
    content = at.compiled_content(a.content)
    if a.script:
        for u in at.units_for(content, [a.script], app=a.app):
            for it in u["items"]:
                print(f"   (pause {it['ms']} ms)" if it["type"] == "pause" else
                      f"{it['block']}:{it['seg']}\t{it['tts']}")
        return 0
    only = [x.strip() for x in a.only.split(",")] if a.only else None
    all_units = at.units_for(content, app=a.app)
    units = [u for u in all_units if (not only or u["id"] in only) and (not a.kind or u["kind"] == a.kind)]
    if only:
        missing = set(only) - {u["id"] for u in units}
        if missing:
            print(f"gen_audio: unknown unit ids: {', '.join(sorted(missing))}", file=sys.stderr)
            return 2
    if a.limit:
        units = units[:a.limit]
    summary = generate(units, a.out, a.manifest, a.jobs, a.threads, a.force)
    if not only and not a.kind and not a.limit and not a.no_prune:
        manifest = at.load_manifest(a.manifest)
        removed = prune(manifest, a.out, {u["id"] for u in all_units})
        at.save_manifest(manifest, a.manifest)
        if removed:
            print(f"gen_audio: pruned {len(removed)} stale entries/files")
    (at.TTS_DIR / "gen_summary.json").write_text(json.dumps(summary, indent=1))
    return 1 if summary["failed"] else 0


if __name__ == "__main__":
    sys.exit(main())
