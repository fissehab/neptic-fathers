#!/usr/bin/env python3
"""The end-to-end double check of the recorded Listen audio (docs/AUDIO_UPGRADE.md). Runs with
work/tts/venv after tools/gen_audio.py:

    work/tts/venv/bin/python tools/verify_audio.py            # verify new or changed files, fix what fails
    work/tts/venv/bin/python tools/verify_audio.py --all      # re-verify every file
    work/tts/venv/bin/python tools/verify_audio.py --no-fix   # report only
    work/tts/venv/bin/python tools/verify_audio.py --only ward-poemen-021

For every file in work/tts/audio_manifest.json:
  * transcribe it locally (faster-whisper small.en) and compare the words with the text speechtext.js
    says for it (word error rate, missing and extra words; spellings of names are matched by sound);
  * check that each cue starts where the transcript hears that segment's first word;
  * check the format (24 kHz, mono, AAC), the SHA-256 and name, leading/trailing silence (> 1.5 s),
    internal silence (> 3 s), clipping, and a speaking rate far from the others;
  * check that the cue count equals the segment count, per block, with the app's own cueMismatch(),
    and that the cues are monotonic.
A file that fails is rendered again with another chunking (by clauses, then continuous) and checked
again; one that still fails is listed with its exact text so a pronunciation entry can be added.
Files a person has listened to and accepted can be listed in work/tts/verify_accept.json
({"<id>": "<sha256>"}). Writes work/tts/verify_report.md and work/tts/verify_results.json.
Exit status 1 while any file has an unresolved problem.
"""
from __future__ import annotations

import argparse
import difflib
import json
import os
import re
import subprocess
import sys
import time
import unicodedata
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import audio_text as at  # noqa: E402

RESULTS = at.TTS_DIR / "verify_results.json"
REPORT = at.TTS_DIR / "verify_report.md"
ACCEPT = at.TTS_DIR / "verify_accept.json"
AUDIT = at.TTS_DIR / "verify_pron.json"
ASR_CACHE = at.TTS_DIR / "asr_cache.json"
WHISPER_MODEL = os.environ.get("NF_WHISPER_MODEL", "small.en")

WER_MAX = 0.03            # word error rate above which a file is flagged ...
MIN_ERRORS = 2            # ... when it also has at least this many errors (one slip in a 20-word saying is 5%)
EDGE_SILENCE_MAX = 1.5    # s of silence at the start or the end
INNER_SILENCE_MAX = 3.0   # s of silence inside
CUE_DRIFT_MAX = 1.5       # s between a cue and where the transcript hears its first word
RATE_BAND = (0.70, 1.40)  # speaking rate relative to the median of all files
SILENCE_DB = -45.0        # frame RMS below this is silence (files sit at about -18 LUFS)
NAME_SIMILARITY = 0.6
NAME_PROBLEM = "name not recognised"
MISSING_RUN = 2           # this many consecutive reference words not heard at all is a dropped phrase
EXTRA_RUN = 3             # this many consecutive words heard that are not in the text is babble

# --------------------------------------------------------------------------- normalisation

_ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven",
         "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"]
_TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"]
_ORD_IRREG = {"one": "first", "two": "second", "three": "third", "five": "fifth", "eight": "eighth",
              "nine": "ninth", "twelve": "twelfth"}


def number_words(n: int) -> str:
    """As speechtext.js numberToWords, with 1100-1999 read as years ("eighteen ninety")."""
    if n < 20:
        return _ONES[n]
    if n < 100:
        return _TENS[n // 10] + ("-" + _ONES[n % 10] if n % 10 else "")
    if 1100 <= n <= 1999 and n % 100:
        return number_words(n // 100) + " " + (number_words(n % 100) if n % 100 >= 10 else "oh " + _ONES[n % 100])
    if n < 1000:
        r = n % 100
        return _ONES[n // 100] + " hundred" + (" " + number_words(r) if r else "")
    if n < 1_000_000:
        r = n % 1000
        return number_words(n // 1000) + " thousand" + (" " + number_words(r) if r else "")
    return str(n)


def ordinal_words(n: int) -> str:
    w = number_words(n)
    m = re.search(r"([a-z]+)$", w)
    last = m.group(1)
    if last in _ORD_IRREG:
        rep = _ORD_IRREG[last]
    elif last.endswith("y"):
        rep = last[:-1] + "ieth"
    else:
        rep = last + "th"
    return w[:m.start()] + rep


_SPELL = {"judgement": "judgment", "grey": "gray", "towards": "toward", "afterwards": "afterward",
          "oh": "o", "st": "saint", "sts": "saints", "fr": "father", "mr": "mister", "amongst": "among",
          "whilst": "while", "learnt": "learned", "dreamt": "dreamed", "spelt": "spelled", "okay": "ok",
          "offence": "offense", "defence": "defense", "pretence": "pretense", "practise": "practice",
          "ploughed": "plowed", "plough": "plow", "programme": "program", "sceptic": "skeptic",
          "jewellery": "jewelry", "connexion": "connection", "shew": "show", "shewed": "showed",
          "shewn": "shown", "shewing": "showing", "labourer": "laborer", "mould": "mold"}
# Archaic forms Whisper tends to modernise: the voice says them clearly, so they count as the same word.
_EQUIV = [{"shalt", "shall"}, {"wilt", "will"}, {"hath", "has"}, {"hast", "has"}, {"doth", "does"},
          {"dost", "do"}, {"saith", "says"}, {"canst", "can"}, {"wast", "was"}, {"didst", "did"},
          # "1 Timothy" is transcribed with a digit; the voice says "First Timothy"
          {"first", "one"}, {"second", "two"}, {"third", "three"}]



def canon(word: str) -> str:
    """One spelling for both sides: British and American forms, a few abbreviations."""
    w = _SPELL.get(word, word)
    if len(w) > 4 and w.endswith("our") and not w.endswith(("hour", "four", "pour", "tour", "your")):
        w = w[:-3] + "or"
    w = re.sub(r"our(s|ed|ing|able|ite|ites)$", lambda m: "or" + m.group(1), w) if len(w) > 6 else w
    w = re.sub(r"is(e|ed|es|ing|ation|ations)$", lambda m: "iz" + m.group(1), w) if len(w) > 5 else w
    w = re.sub(r"(?<=[aeiou])ll(ed|ing|er)$", lambda m: "l" + m.group(1), w)
    w = re.sub(r"tre$", "ter", w) if len(w) > 4 else w
    w = w.replace("ll", "l")                  # tranquillity/tranquility, fulfil/fulfill
    return w


_ROMAN = {"ii": 2, "iii": 3, "iv": 4, "v": 5, "vi": 6, "vii": 7, "viii": 8, "ix": 9, "x": 10, "xi": 11,
          "xii": 12, "xiii": 13, "xiv": 14, "xv": 15, "xvi": 16, "xvii": 17, "xviii": 18, "xix": 19, "xx": 20}


_EQUIV_MAP = {canon(w): frozenset(canon(x) for x in s) for s in _EQUIV for w in s}


def _num_token(tok: str) -> str:
    if tok in _ROMAN:                        # "Conference III" may be transcribed as a numeral
        return number_words(_ROMAN[tok])
    m = re.fullmatch(r"(\d+)(st|nd|rd|th)", tok)
    if m:
        return ordinal_words(int(m.group(1)))
    if re.fullmatch(r"\d+", tok):
        return number_words(int(tok))
    return tok


def norm_words(text: str) -> list[str]:
    """Words for comparison: lower case, no punctuation, digits as words, one spelling.
    A word that ended in 's (a possessive) is kept as its bare form."""
    t = unicodedata.normalize("NFKC", text or "").lower()
    t = t.replace("’", "'").replace("‘", "'")
    t = re.sub(r"(\d),(\d{3})", r"\1\2", t)
    t = re.sub(r"(\d+):(\d+)", r"\1 \2", t)
    t = re.sub(r"(\d+)\s*[-–—]\s*(\d+)", r"\1 to \2", t)     # a range "5-6" is said "five to six"
    t = t.replace("&", " and ")
    t = re.sub(r"[‐-―\-/]", " ", t)
    t = re.sub(r"'s\b", "", t)
    t = re.sub(r"s'(?=\s|$)", "s", t)
    t = re.sub(r"[^\w\s']", " ", t)
    out = []
    for tok in t.split():
        tok = tok.strip("'_")
        if not tok:
            continue
        tok = tok.replace("'", "")
        tok = _num_token(tok)
        for w in tok.replace("-", " ").split():
            out.append(canon(w))
    return out


def phonetic_key(word: str) -> str:
    """A rough sound key, so that "Poemen" and "Pimen", "Hesychios" and "Hasikios" match."""
    w = re.sub(r"[^a-z]", "", word.lower())
    for a, b in (("ph", "f"), ("th", "t"), ("sh", "s"), ("ch", "k"), ("ck", "k"), ("gh", "g"), ("kh", "k"),
                 ("qu", "kw"), ("x", "ks"), ("c", "k"), ("q", "k"), ("z", "s"), ("v", "f"), ("y", "i"),
                 ("w", "u"), ("j", "g")):
        w = w.replace(a, b)
    if len(w) > 1:
        w = w[0] + w[1:].replace("h", "")
    w = re.sub(r"[aeiou]+", "a", w)
    w = re.sub(r"(.)\1+", r"\1", w)
    return w


def sounds_alike(a: str, b: str) -> bool:
    ka, kb = phonetic_key(a), phonetic_key(b)
    if not ka or not kb:
        return False
    if ka == kb:
        return True
    return difflib.SequenceMatcher(None, ka, kb).ratio() >= NAME_SIMILARITY


def close_name(a: str, b: str) -> bool:
    """Stricter than sounds_alike, for a name heard as two words or two words heard as one."""
    ka, kb = phonetic_key(a), phonetic_key(b)
    return bool(ka and kb) and (ka == kb or difflib.SequenceMatcher(None, ka, kb).ratio() >= 0.8)


def same_word(r: str, h: str) -> bool:
    return r == h or (r in _EQUIV_MAP and h in _EQUIV_MAP[r])


# --------------------------------------------------------------------------- alignment and WER

def align(ref: list[str], hyp: list[str], names: set[str] = frozenset()) -> list[tuple]:
    """Minimum-edit alignment of reference and transcript words. Operations:
        ("ok", i, j)  ("name", i, j)  ("sub", i, j)  ("del", i, None)  ("ins", None, j)
        ("ok2", i, (j, j+1))  one reference word heard as two ("every one"/"everyone", a name)
        ("ok2r", (i, i+1), j)  two reference words heard as one
    Names (reference words in `names`) that sound alike cost nothing ("name")."""
    n, m = len(ref), len(hyp)
    INF = 10 ** 9
    cost = [[INF] * (m + 1) for _ in range(n + 1)]
    back = [[None] * (m + 1) for _ in range(n + 1)]
    cost[0][0] = 0
    for i in range(n + 1):
        for j in range(m + 1):
            c = cost[i][j]
            if c >= INF:
                continue
            if i < n and j < m:
                r, h = ref[i], hyp[j]
                if same_word(r, h):
                    op, k = "ok", 0
                elif r in names and sounds_alike(r, h):
                    op, k = "name", 0
                elif len(r) >= 6 and close_name(r, h):
                    op, k = "near", 0      # a spelling variant of a long word ("vainglory"/"vanglary")
                else:
                    op, k = "sub", 1
                if c + k < cost[i + 1][j + 1]:
                    cost[i + 1][j + 1] = c + k
                    back[i + 1][j + 1] = (op, i, j)
            for k in range(2, 5 if (i < n and ref[i] in names) else 3):
                if i < n and j + k - 1 < m:
                    joined = "".join(hyp[j:j + k])
                    if joined == ref[i] or phonetic_key(joined) == phonetic_key(ref[i]) or \
                            (ref[i] in names and close_name(ref[i], joined)):
                        if c < cost[i + 1][j + k]:
                            cost[i + 1][j + k] = c
                            back[i + 1][j + k] = ("ok2", i, (j, k))
            if i + 1 < n and j < m and (ref[i] + ref[i + 1] == hyp[j] or
                                        phonetic_key(ref[i] + ref[i + 1]) == phonetic_key(hyp[j]) or
                                        ((ref[i] in names or ref[i + 1] in names)
                                         and close_name(ref[i] + ref[i + 1], hyp[j]))):
                if c < cost[i + 2][j + 1]:
                    cost[i + 2][j + 1] = c
                    back[i + 2][j + 1] = ("ok2r", i, j)
            if i < n and c + 1 < cost[i + 1][j]:
                cost[i + 1][j] = c + 1
                back[i + 1][j] = ("del", i, None)
            if j < m and c + 1 < cost[i][j + 1]:
                cost[i][j + 1] = c + 1
                back[i][j + 1] = ("ins", None, j)
    ops = []
    i, j = n, m
    while i or j:
        op, a, b = back[i][j]
        if op == "ok2":
            ops.append((op, a, tuple(range(b[0], b[0] + b[1]))))
            i, j = a, b[0]
        elif op == "ok2r":
            ops.append((op, (a, a + 1), b))
            i, j = a, b
        else:
            ops.append((op, a, b))
            i, j = (a if a is not None else i), (b if b is not None else j)
    ops.reverse()
    return ops


def wer_stats(ref: list[str], hyp: list[str], names: set[str] = frozenset()) -> dict:
    ops = align(ref, hyp, names)
    s = sum(1 for o in ops if o[0] == "sub")
    d = sum(1 for o in ops if o[0] == "del")
    ins = sum(1 for o in ops if o[0] == "ins")
    errors = s + d + ins
    return {"ref_words": len(ref), "hyp_words": len(hyp), "sub": s, "del": d, "ins": ins, "errors": errors,
            "wer": round(errors / max(1, len(ref)), 4), "ops": ops}


def error_spans(ref: list[str], hyp: list[str], ops: list[tuple], context: int = 3) -> list[dict]:
    """Each run of consecutive errors, with the reference words around it."""
    spans, cur = [], None
    ri = 0
    for o in ops:
        kind = o[0]
        if kind in ("sub", "del", "ins"):
            if cur is None:
                cur = {"ref": [], "heard": [], "at": ri}
            if kind in ("sub", "del"):
                cur["ref"].append(ref[o[1]])
            if kind in ("sub", "ins"):
                cur["heard"].append(hyp[o[2]])
        else:
            if cur is not None:
                spans.append(cur)
                cur = None
        if o[1] is not None:
            ri = (o[1][1] if isinstance(o[1], tuple) else o[1]) + 1
    if cur is not None:
        spans.append(cur)
    for sp in spans:
        a = sp["at"]
        sp["context"] = " ".join(ref[max(0, a - context):a] + ["[" + " ".join(sp["ref"]) + "]"]
                                 + ref[a + len(sp["ref"]):a + len(sp["ref"]) + context])
    return spans


def name_words(units: list[dict], pron_terms: list[str]) -> set[str]:
    """Words treated as names: the pronunciation map's terms, and capitalised words that never occur
    in lower case anywhere in the spoken text."""
    caps, lower = set(), set()
    for u in units:
        for it in at.speech_items(u):
            for tok in re.findall(r"[^\W\d_][\w'’\-]*", it["plain"]):
                for part in re.split(r"[-'’]", tok):
                    if not part:
                        continue
                    (caps if part[0].isupper() else lower).add(part.lower())
    out = {canon(w) for w in caps - lower}
    for t in pron_terms:
        out.update(norm_words(t))
    return out


# --------------------------------------------------------------------------- per-file checks

def reference(unit: dict) -> tuple[list[str], list[int]]:
    """The reference words of a unit and, for each, the index of its speech segment."""
    words, seg_of = [], []
    for k, it in enumerate(at.speech_items(unit)):
        w = norm_words(it["plain"])
        words += w
        seg_of += [k] * len(w)
    return words, seg_of


def check_cues(cues: list[dict], unit: dict, duration: float) -> list[str]:
    problems = []
    speech = at.speech_items(unit)
    if len(cues) != len(speech):
        problems.append(f"{len(cues)} cues for {len(speech)} segments")
    ts = [c["t"] for c in cues]
    if any(b <= a for a, b in zip(ts, ts[1:])):
        problems.append("cues are not strictly increasing")
    if ts and ts[0] != 0:
        problems.append(f"first cue at {ts[0]} s, not 0")
    if ts and ts[-1] >= duration:
        problems.append(f"last cue at {ts[-1]} s is past the end ({duration} s)")
    for c, it in zip(cues, speech):
        if c.get("seg") != it["seg"] or (c.get("block") and c["block"] != it["block"]):
            problems.append(f"cue {c} does not match segment {it['block']}:{it['seg']}")
            break
    return problems


def cue_drift(ops: list[tuple], seg_of: list[int], word_times: list[float], cues: list[dict]) -> list[dict]:
    """For each segment after the first: how far its cue is from the time the transcript hears the
    segment's first word (only where that word was recognised)."""
    first_ref = {}
    for i, s in enumerate(seg_of):
        first_ref.setdefault(s, i)
    heard = {}
    for o in ops:
        if o[0] in ("ok", "name", "near", "ok2", "sub"):
            j = o[2][0] if isinstance(o[2], tuple) else o[2]
            heard[o[1]] = word_times[j]
        elif o[0] == "ok2r":
            heard[o[1][0]] = word_times[o[2]]
    out = []
    for s, i in first_ref.items():
        if s == 0 or s >= len(cues) or i not in heard:
            continue
        out.append({"seg": s, "cue": cues[s]["t"], "heard": round(heard[i], 2),
                    "drift": round(heard[i] - cues[s]["t"], 2)})
    return out


def silence_stats(samples, sr: int) -> dict:
    import numpy as np
    frame = int(0.02 * sr)
    n = len(samples) // frame
    if n == 0:
        return {"lead": 0.0, "tail": 0.0, "inner_max": 0.0, "clipped": 0}
    x = samples[:n * frame].reshape(n, frame).astype(np.float64)
    rms = np.sqrt(np.mean(x * x, axis=1))
    db = 20 * np.log10(np.maximum(rms, 1e-9))
    loud = np.nonzero(db > SILENCE_DB)[0]
    if len(loud) == 0:
        return {"lead": n * 0.02, "tail": n * 0.02, "inner_max": n * 0.02, "clipped": 0}
    lead = loud[0] * 0.02
    tail = (n - 1 - loud[-1]) * 0.02
    gaps = np.diff(loud) - 1
    inner = float(gaps.max()) * 0.02 if len(gaps) else 0.0
    a = np.abs(samples)
    hot = a >= 0.99
    runs = int(np.sum(hot[2:] & hot[1:-1] & hot[:-2])) if len(a) > 2 else 0
    return {"lead": round(float(lead), 2), "tail": round(float(tail), 2), "inner_max": round(inner, 2),
            "clipped": runs, "peak": round(float(a.max()), 3)}


def probe(path: Path) -> dict:
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_name,sample_rate,channels",
                        "-of", "json", str(path)], capture_output=True, text=True, check=True)
    s = json.loads(r.stdout)["streams"][0]
    return {"codec": s.get("codec_name"), "sample_rate": int(s.get("sample_rate", 0)), "channels": s.get("channels")}


def decode(path: Path, sr: int):
    import numpy as np
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-f", "f32le", "-ac", "1", "-ar", str(sr), "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32)


def gaps_total(unit: dict) -> float:
    from gen_audio import gap_after
    items = unit["items"]
    return sum(gap_after(items, i) for i, it in enumerate(items) if it["type"] == "speech")


class Transcriber:
    def __init__(self, model: str = WHISPER_MODEL):
        from faster_whisper import WhisperModel
        os.environ.setdefault("HF_HUB_OFFLINE", "1")
        root = str(at.TTS_DIR / "models")
        try:
            self.m = WhisperModel(model, device="mps", compute_type="float16", download_root=root)
            self.device = "mps"
        except Exception:  # noqa: BLE001 - no Metal: use the CPU
            self.m = WhisperModel(model, device="cpu", compute_type="int8", download_root=root)
            self.device = "cpu"

    def raw(self, samples16k) -> dict:
        """The transcript as Whisper gives it: {"text", "words": [raw word], "times": [start s]}."""
        segs, _ = self.m.transcribe(samples16k, beam_size=5, language="en", word_timestamps=True,
                                    condition_on_previous_text=False, vad_filter=False)
        text, words, times = [], [], []
        for s in segs:
            text.append(s.text.strip())
            for w in (s.words or []):
                words.append(w.word)
                times.append(round(float(w.start), 2))
        return {"text": " ".join(text), "words": words, "times": times}

    def __call__(self, samples16k) -> tuple[str, list[str], list[float]]:
        return normalised(self.raw(samples16k))


def normalised(raw: dict) -> tuple[str, list[str], list[float]]:
    """(text, normalised words, the start time of each)."""
    words, times = [], []
    for w, t in zip(raw["words"], raw["times"]):
        for nw in norm_words(w):
            words.append(nw)
            times.append(t)
    return raw["text"], words, times


class AsrCache:
    """Transcripts by file SHA-256 (work/tts/asr_cache.json), so that re-checking a file whose audio is
    unchanged, after a threshold or normalisation change, needs no new transcription."""

    def __init__(self, path: Path, model: str):
        self.path, self.model = path, model
        self.data = json.loads(path.read_text()) if path.exists() else {}
        self.tr = None
        self.dirty = 0

    @property
    def device(self):
        return self.tr.device if self.tr else "cached"

    def get(self, sha: str, samples_fn) -> tuple[str, list[str], list[float]]:
        key = f"{self.model}:{sha}"
        if key not in self.data:
            self.tr = self.tr or Transcriber(self.model)
            self.data[key] = self.tr.raw(samples_fn())
            self.dirty += 1
            if self.dirty % 10 == 0:
                self.save()
        return normalised(self.data[key])

    def __call__(self, samples16k):       # for clips that are not files (the audit)
        self.tr = self.tr or Transcriber(self.model)
        return self.tr(samples16k)

    def save(self):
        self.path.write_text(json.dumps(self.data, ensure_ascii=False))


def verify_file(unit: dict, entry: dict, out_dir: Path, transcribe, names: set[str]) -> dict:
    """Every check of one file. Returns a result dict with `problems` (empty when it passes)."""
    from common import sha256_file
    path = out_dir / entry["file"]
    res = {"id": unit["id"], "kind": unit["kind"], "file": entry["file"], "sha256": entry["sha256"],
           "text_hash": entry.get("text_hash"), "chunking": entry.get("chunking"), "problems": [],
           "duration": entry["duration"]}
    p = res["problems"]
    if not path.exists():
        p.append("file missing")
        return res
    sha = sha256_file(path)
    if sha != entry["sha256"] or not entry["file"].endswith(f".{sha[:8]}.m4a"):
        p.append("SHA-256 does not match the manifest or the file name")
    if entry.get("text_hash") != at.text_hash(unit):
        p.append("stale: the text changed since this file was made")
    fmt = probe(path)
    res["format"] = fmt
    if fmt["codec"] != "aac" or fmt["sample_rate"] != at.SAMPLE_RATE or fmt["channels"] != 1:
        p.append(f"format {fmt}, expected aac 24000 Hz mono")
    p += check_cues(entry["cues"], unit, entry["duration"])
    x = decode(path, at.SAMPLE_RATE)
    sil = silence_stats(x, at.SAMPLE_RATE)
    res["silence"] = sil
    if sil["lead"] > EDGE_SILENCE_MAX or sil["tail"] > EDGE_SILENCE_MAX:
        p.append(f"edge silence {sil['lead']} s / {sil['tail']} s")
    if sil["inner_max"] > INNER_SILENCE_MAX:
        p.append(f"internal silence of {sil['inner_max']} s")
    if sil["clipped"]:
        p.append(f"clipping ({sil['clipped']} samples)")
    if abs(len(x) / at.SAMPLE_RATE - entry["duration"]) > 0.25:
        p.append(f"decoded length {len(x) / at.SAMPLE_RATE:.2f} s differs from the manifest {entry['duration']} s")
    ref, seg_of = reference(unit)
    res["speech_seconds"] = round(max(0.1, entry["duration"] - gaps_total(unit)), 2)
    res["rate_wps"] = round(len(ref) / res["speech_seconds"], 3)
    if isinstance(transcribe, AsrCache):
        text, hyp, times = transcribe.get(sha, lambda: decode(path, 16000))
    else:
        text, hyp, times = transcribe(decode(path, 16000))
    st = wer_stats(ref, hyp, names)
    res.update({k: v for k, v in st.items() if k != "ops"})
    res["transcript"] = text
    res["names_heard"] = sorted({f"{ref[o[1]]}~{hyp[o[2]] if isinstance(o[2], int) else ''.join(hyp[j] for j in o[2])}"
                                 for o in st["ops"] if o[0] in ("name", "near")
                                 or (o[0] == "ok2" and ref[o[1]] in names)})
    res["spans"] = error_spans(ref, hyp, st["ops"])
    if st["wer"] > WER_MAX and st["errors"] >= MIN_ERRORS:
        p.append(f"WER {st['wer']:.1%} ({st['errors']} errors in {st['ref_words']} words)")
    dropped = [sp for sp in res["spans"] if len(sp["ref"]) - len(sp["heard"]) >= MISSING_RUN]
    if dropped or st["del"] > max(2, 0.02 * len(ref)):
        p.append(f"missing words ({st['del']} deleted" +
                 (f"; dropped: {' / '.join(' '.join(sp['ref']) for sp in dropped)}" if dropped else "") + ")")
    babble = [sp for sp in res["spans"] if len(sp["heard"]) - len(sp["ref"]) >= EXTRA_RUN]
    if babble or st["ins"] > max(3, 0.02 * len(ref)):
        p.append(f"extra words ({st['ins']} inserted" +
                 (f"; heard: {' / '.join(' '.join(sp['heard']) for sp in babble)}" if babble else "") + ")")
    misheard = sorted({f"{' '.join(sp['ref'])} -> {' '.join(sp['heard']) or '(nothing)'}"
                       for sp in res["spans"] if any(w in names for w in sp["ref"])
                       and (sp["heard"] or len(sp["ref"]) >= 2)})
    if misheard:
        p.append(f"{NAME_PROBLEM}: {'; '.join(misheard)}")
    drift = cue_drift(st["ops"], seg_of, times, entry["cues"])
    res["drift"] = drift
    res["cue_drift_max"] = max((abs(d["drift"]) for d in drift), default=0.0)
    bad = [d for d in drift if abs(d["drift"]) > CUE_DRIFT_MAX]
    if bad:
        p.append(f"cue drift over {CUE_DRIFT_MAX} s at segments {[d['seg'] for d in bad]}")
    return res


def rate_problems(results: dict) -> None:
    """Flags files whose speaking rate is far from the median of all files."""
    rates = sorted(r["rate_wps"] for r in results.values() if r.get("rate_wps") and r.get("ref_words", 0) >= 8)
    if not rates:
        return
    med = rates[len(rates) // 2]
    for r in results.values():
        if r.get("rate_wps") and r.get("ref_words", 0) >= 8:
            k = r["rate_wps"] / med
            r["rate_ratio"] = round(k, 3)
            r["problems"] = [x for x in r["problems"] if not x.startswith("speaking rate")]
            if not RATE_BAND[0] <= k <= RATE_BAND[1]:
                r["problems"].append(f"speaking rate {r['rate_wps']} words/s is {k:.2f}x the median {med}")


def cue_mismatch_app(content: dict, manifest: dict, app: Path = at.APP) -> list[str]:
    """The app's own cueMismatch() for every file, against segments made from the content directly."""
    script = r"""
import { readFileSync } from "node:fs";
import * as st from "%(app)s/js/core/speechtext.js";
import { cueMismatch } from "%(app)s/js/audio/RecordedProvider.js";
const { content, files } = JSON.parse(readFileSync(0, "utf8"));
st.configure({ content, pronunciations: content.pronunciations });
const out = [];
const strip = (e) => ({ ...e, cues: e.cues.map((c) => ({ seg: c.seg, t: c.t })) });
for (const [id, e] of Object.entries(files)) {
  if (e.kind === "saying") {
    if (!content.sayings.some((s) => s.id === id)) { out.push(`${id}: no such saying`); continue; }
    const segs = st.segments({ kind: "saying", id }, "sayings");
    const blocks = [segs.find((s) => s.kind === "speech").block];
    for (const p of cueMismatch(strip(e), segs, blocks)) out.push(`${id}: ${p}`);
  } else {
    if (!content.days.some((d) => d.id === e.record)) { out.push(`${id}: no such day`); continue; }
    const segs = st.segments({ kind: "day", id: e.record }, "full");
    const all = e.kind === "intro" ? ["theme"] : ["context", "meditation", "question"];
    const blocks = all.filter((b) => segs.some((s) => s.kind === "speech" && s.block === b));
    for (const p of cueMismatch(strip(e), segs, blocks)) out.push(`${id}: ${p}`);
  }
}
console.log(JSON.stringify(out));
""" % {"app": Path(app).resolve().as_posix()}
    return json.loads(at.run_node(script, stdin=json.dumps({"content": content, "files": manifest},
                                                            ensure_ascii=False)))


# --------------------------------------------------------------------------- pronunciation-map audit

AUDIT_CARRIER = "We read the words of {x} today."


def heard_slot(ref_words: list[str], hyp: list[str], slot: tuple[int, int]) -> list[str]:
    """The transcript words between the last carrier word recognised before the slot and the first one
    recognised after it (reference words slot[0]..slot[1]-1 are the term)."""
    lo, hi = -1, len(hyp)
    for o in align(ref_words, hyp):
        if o[0] not in ("ok", "ok2", "ok2r"):
            continue
        r = o[1][0] if isinstance(o[1], tuple) else o[1]
        js = o[2] if isinstance(o[2], tuple) else (o[2],)
        if r < slot[0]:
            lo = max(lo, max(js))
        elif r >= slot[1]:
            hi = min(hi, min(js))
    return hyp[lo + 1:hi]


def pron_audit(entries: list[dict], transcribe, threads: int = 4, log=print,
               overrides: dict[str, str] | None = None) -> list[dict]:
    """Synthesises every pronunciation-map respelling in a carrier sentence, and the plain term too,
    and checks that the transcript hears the term. A respelling that Kokoro reads as letters or as
    other words shows up here once, instead of in every file that uses it."""
    import numpy as np
    import gen_audio
    out = []
    pre = norm_words(AUDIT_CARRIER.split("{x}")[0])
    post = norm_words(AUDIT_CARRIER.split("{x}")[1])
    for n, e in enumerate(entries, 1):
        term, spoken = e["term"], e.get("spoken") or e["term"]
        row = {"term": term, "spoken": spoken}
        if overrides and spoken in overrides:          # what the recorded voice is actually given
            spoken = row["recorded_as"] = overrides[spoken]
        for key, text in (("spoken", spoken), ("plain", term)):
            if key == "plain" and spoken == term:
                row["heard_plain"], row["ok_plain"] = row["heard_spoken"], row["ok_spoken"]
                continue
            a = gen_audio._synth(gen_audio.tts_text(AUDIT_CARRIER.format(x=text)), "sentence", threads)
            x16 = np.interp(np.arange(0, len(a), at.SAMPLE_RATE / 16000), np.arange(len(a)), a).astype(np.float32)
            _, hyp, _ = transcribe(x16)
            tw = norm_words(term)
            ref = pre + tw + post
            got = heard_slot(ref, hyp, (len(pre), len(pre) + len(tw)))
            joined = "".join(got)
            ok = bool(got) and ("".join(tw) == joined or sounds_alike("".join(tw), joined))
            row[f"heard_{key}"], row[f"ok_{key}"] = " ".join(got) or "(nothing)", ok
        out.append(row)
        if n % 25 == 0:
            log(f"  pronunciation audit {n}/{len(entries)}")
    return out


def run_audit(entries: list[dict], transcribe=None, threads: int = 4, force: bool = False,
              overrides: dict[str, str] | None = None) -> list[dict]:
    """The audit, cached in work/tts/verify_pron.json until the map, the overrides, the voice or the
    generator changes."""
    key = at.hashlib.sha256(json.dumps([entries, overrides or {}, at.VOICE, at.SPEED, at.LANG, at.GEN_VERSION,
                                        AUDIT_CARRIER],
                                       sort_keys=True).encode()).hexdigest()
    if not force and AUDIT.exists():
        cached = json.loads(AUDIT.read_text())
        if cached.get("key") == key:
            return cached["rows"]
    rows = pron_audit(entries, transcribe or Transcriber(), threads, overrides=overrides)
    AUDIT.write_text(json.dumps({"key": key, "rows": rows}, ensure_ascii=False, indent=1))
    return rows


# --------------------------------------------------------------------------- suggestions and report

def suggest(results: dict, units_by: dict, names: set[str], pron_terms: set[str]) -> list[dict]:
    """Pronunciation entries to consider: name words that are misheard in files that still fail."""
    seen = {}
    for r in results.values():
        if not r["problems"]:
            continue
        for sp in r.get("spans", []):
            for w in sp["ref"]:
                if w in names and w not in pron_terms:
                    seen.setdefault(w, {"term": w, "heard": set(), "files": set()})
                    seen[w]["heard"].add(" ".join(sp["heard"]) or "(nothing)")
                    seen[w]["files"].add(r["id"])
    return [{"term": v["term"], "heard": sorted(v["heard"]), "files": sorted(v["files"])}
            for v in sorted(seen.values(), key=lambda v: -len(v["files"]))]


def write_report(results: dict, units_by: dict, summary: dict, suggestions: list[dict], path: Path = REPORT):
    L = ["# Recorded audio: verification report", "",
         f"Voice **{at.VOICE}**, speed {at.SPEED}, {at.LANG}. Transcribed with faster-whisper "
         f"{summary.get('model')} on {summary.get('device')}. Generated by tools/verify_audio.py "
         f"on {time.strftime('%Y-%m-%d %H:%M')}.", "",
         "## Summary", "",
         "| | |", "|---|---|"]
    for k, v in summary.items():
        if k not in ("model", "device", "_audit"):
            L.append(f"| {k.replace('_', ' ')} | {v} |")
    L += ["", f"Thresholds: WER > {WER_MAX:.0%} with at least {MIN_ERRORS} errors; any 2+ missing words; "
          f"3+ extra words; edge silence > {EDGE_SILENCE_MAX} s; internal silence > {INNER_SILENCE_MAX} s; "
          f"clipping; cue drift > {CUE_DRIFT_MAX} s; rate outside {RATE_BAND[0]}-{RATE_BAND[1]}x the median.", ""]
    fixed = [r for r in results.values() if r.get("fixed_by")]
    if fixed:
        L += ["## Fixed by another chunking", ""]
        for r in sorted(fixed, key=lambda r: r["id"]):
            L.append(f"- `{r['id']}`: {r['fixed_by']} (was: {'; '.join(r.get('first_problems', []))})")
        L.append("")
    bad = [r for r in results.values() if r["problems"] and not r.get("accepted")]
    L += [f"## Still failing ({len(bad)})", ""]
    if not bad:
        L += ["None.", ""]
    for r in sorted(bad, key=lambda r: r["id"]):
        L.append(f"### `{r['id']}` ({r['kind']}, {r.get('duration')} s)")
        L.append("")
        L.append("- " + "\n- ".join(r["problems"]))
        for sp in r.get("spans", [])[:12]:
            L.append(f"  - said `{sp['context']}`, heard `{' '.join(sp['heard']) or '(nothing)'}`")
        u = units_by.get(r["id"])
        if u:
            L += ["", "<details><summary>exact text</summary>", ""]
            L += [f"    {it['block']}:{it['seg']}  {it['spoken']}" for it in at.speech_items(u)]
            L += ["", "</details>"]
        L.append("")
    acc = [r for r in results.values() if r.get("accepted")]
    if acc:
        L += [f"## Accepted after listening ({len(acc)})", ""] + [f"- `{r['id']}`" for r in sorted(acc, key=lambda r: r["id"])] + [""]
    if suggestions:
        L += ["## Suggested pronunciation entries", "",
              "Names misheard in files that still fail. Add an entry to content/pronunciations.json "
              "(`spoken` respelling), then `make audio verify-audio`.", "",
              "| term | heard as | files |", "|---|---|---|"]
        for s in suggestions:
            L.append(f"| {s['term']} | {', '.join(s['heard'])} | {len(s['files'])} ({', '.join(s['files'][:3])}) |")
        L.append("")
    audit = summary.get("_audit") or []
    bad_audit = [x for x in audit if not x["ok_spoken"]]
    if audit:
        L += [f"## Pronunciation map audit ({len(bad_audit)} of {len(audit)} entries not heard as the name)", "",
              f"Each `spoken` respelling of content/pronunciations.json was synthesised in the sentence "
              f"\"{AUDIT_CARRIER.format(x='…')}\" and transcribed; so was the plain term. "
              "A respelling that is not heard as the name is likely mispronounced in every file that uses it.", ""]
        if bad_audit:
            L += ["| term | spoken (respelling) | heard | plain term heard | suggestion |", "|---|---|---|---|---|"]
            for x in bad_audit:
                sug = ("use the plain spelling for the recorded voice (Kokoro says it correctly)" if x["ok_plain"]
                       else "needs a new respelling; listen")
                L.append(f"| {x['term']} | {x['spoken']} | {x['heard_spoken']} | {x['heard_plain']} | {sug} |")
            L.append("")
        ov = [x for x in audit if x.get("recorded_as")]
        if ov:
            L += ["Recorded-voice overrides in use (tools/tts_overrides.json):", "",
                  "| term | device-voice respelling | given to Kokoro | heard |", "|---|---|---|---|"]
            L += [f"| {x['term']} | {x['spoken']} | {x['recorded_as']} | {x['heard_spoken']} |" for x in ov]
            L.append("")
    names = {}
    for r in results.values():
        for nh in r.get("names_heard", []):
            a, b = nh.split("~", 1)
            if a != b:
                names.setdefault(a, set()).add(b)
    if names:
        L += ["## Names matched by sound (for a listening spot-check)", "",
              "The transcript spelled these names differently; they were counted as correct.", "",
              "| name | transcribed as |", "|---|---|"]
        for a in sorted(names):
            L.append(f"| {a} | {', '.join(sorted(names[a]))[:200]} |")
        L.append("")
    path.write_text("\n".join(L), encoding="utf-8")


# --------------------------------------------------------------------------- main

def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--content", type=Path, default=at.CONTENT)
    ap.add_argument("--app", type=Path, default=at.APP, help="the app whose speechtext.js gives the words")
    ap.add_argument("--out", type=Path, default=at.OUT_DIR)
    ap.add_argument("--manifest", type=Path, default=at.MANIFEST)
    ap.add_argument("--only", help="comma-separated unit ids")
    ap.add_argument("--all", action="store_true", help="re-verify files that already passed")
    ap.add_argument("--no-fix", action="store_true")
    ap.add_argument("--audit-only", action="store_true", help="only the pronunciation-map audit")
    ap.add_argument("--no-audit", action="store_true")
    ap.add_argument("--model", default=WHISPER_MODEL)
    ap.add_argument("--threads", type=int, default=6, help="Kokoro threads when re-rendering")
    ap.add_argument("--results", type=Path, default=RESULTS)
    ap.add_argument("--report", type=Path, default=REPORT)
    a = ap.parse_args(argv)
    t0 = time.time()
    content = at.compiled_content(a.content)
    units = at.units_for(content, app=a.app)
    units_by = {u["id"]: u for u in units}
    manifest = at.load_manifest(a.manifest)
    files = manifest["files"]
    pron = (content.get("pronunciations") or {}).get("entries", [])
    pron_terms_raw = [f for e in pron for f in [e["term"], *e.get("forms", [])]]
    pron_terms = {w for t in pron_terms_raw for w in norm_words(t)}
    names = name_words(units, pron_terms_raw)
    accept = json.loads(ACCEPT.read_text()) if ACCEPT.exists() else {}
    prev = json.loads(a.results.read_text()) if a.results.exists() else {}
    only = set(x.strip() for x in a.only.split(",")) if a.only else None

    if a.audit_only:
        audit = run_audit(pron, None, a.threads, force=True, overrides=at.load_overrides(content))
        bad = [x for x in audit if not x["ok_spoken"]]
        for x in bad:
            print(f"  {x['term']}: '{x['spoken']}' heard as '{x['heard_spoken']}'; plain heard as '{x['heard_plain']}'")
        print(f"verify_audio: pronunciation audit: {len(bad)} of {len(audit)} entries not heard as the name ({AUDIT})")
        return 0
    missing_units = [u["id"] for u in units if u["id"] not in files]
    orphans = [k for k in files if k not in units_by]
    app_cues = cue_mismatch_app(content, {k: v for k, v in files.items() if k in units_by}, a.app)

    todo = []
    for u in units:
        if u["id"] not in files or (only and u["id"] not in only):
            continue
        e = files[u["id"]]
        p = prev.get(u["id"])
        if not a.all and p and p.get("sha256") == e["sha256"] and p.get("text_hash") == at.text_hash(u) \
                and not p["problems"]:
            continue
        todo.append(u)
    print(f"verify_audio: {len(files)} files in the manifest, {len(todo)} to check "
          f"({len(missing_units)} units have no file, {len(orphans)} orphan entries)")
    results = {k: v for k, v in prev.items() if k in units_by and k in files}
    tr = AsrCache(ASR_CACHE, a.model)
    for n, u in enumerate(todo, 1):
        results[u["id"]] = verify_file(u, files[u["id"]], a.out, tr, names)
        if n % 25 == 0 or n == len(todo):
            print(f"  {n}/{len(todo)} checked, {(time.time() - t0) / 60:.1f} min, "
                  f"{sum(1 for r in results.values() if r['problems'])} flagged so far")
            a.results.write_text(json.dumps(results, ensure_ascii=False, indent=1))
    rate_problems(results)
    for line in app_cues:
        rid = line.split(":", 1)[0]
        if rid in results and f"app cueMismatch: {line}" not in results[rid]["problems"]:
            results[rid]["problems"].append(f"app cueMismatch: {line}")

    flagged_first = [k for k, r in results.items() if r["problems"]]
    fixed = 0
    if not a.no_fix and flagged_first:
        import gen_audio
        for rid in flagged_first:
            r = results[rid]
            u = units_by[rid]
            if "file missing" in r["problems"] or all(x.startswith(NAME_PROBLEM) for x in r["problems"]):
                r["first_problems"] = list(r["problems"])
                continue          # re-chunking does not change how a name is pronounced: see the audit
            best = r
            for chunking in gen_audio.CHUNKINGS:
                if chunking == r.get("chunking"):
                    continue
                try:
                    entry = gen_audio.make_file(u, str(a.out), chunking, a.threads)
                except Exception as e:  # noqa: BLE001 - try the next chunking
                    print(f"  {rid}: {chunking} failed: {e}")
                    continue
                trial = verify_file(u, entry, a.out, tr, names)
                if (len(trial["problems"]), trial.get("errors", 99)) < (len(best["problems"]), best.get("errors", 99)):
                    gen_audio.store_entry(manifest, entry, a.out)   # deletes the file it replaces
                    best = trial
                elif entry["file"] != files[rid]["file"]:
                    (a.out / entry["file"]).unlink(missing_ok=True)
                if not best["problems"]:
                    break
            if best is not r:
                best["first_problems"] = r["problems"]
                if not best["problems"]:
                    best["fixed_by"] = f"re-rendered by {best['chunking']}"
                    fixed += 1
                results[rid] = best
            else:
                r["first_problems"] = list(r["problems"])
            at.save_manifest(manifest, a.manifest)
            a.results.write_text(json.dumps(results, ensure_ascii=False, indent=1))
        rate_problems(results)
    for rid, r in results.items():
        r["accepted"] = bool(r["problems"]) and accept.get(rid) == r["sha256"]
    remaining = [r for r in results.values() if r["problems"] and not r["accepted"]]
    durations = [files[k]["duration"] for k in results if k in files]
    summary = {
        "files_checked_this_run": len(todo),
        "files_in_manifest": len(files),
        "units_without_file": len(missing_units),
        "orphan_entries": len(orphans),
        "flagged_before_fixing": len(flagged_first),
        "fixed_by_rechunking": fixed,
        "still_failing": len(remaining),
        "accepted_after_listening": sum(1 for r in results.values() if r.get("accepted")),
        "median_wer": f"{sorted(r.get('wer', 0) for r in results.values())[len(results) // 2]:.2%}" if results else "-",
        "total_words": sum(r.get("ref_words", 0) for r in results.values()),
        "total_errors": sum(r.get("errors", 0) for r in results.values()),
        "corpus_wer": f"{sum(r.get('errors', 0) for r in results.values()) / max(1, sum(r.get('ref_words', 0) for r in results.values())):.2%}",
        "total_audio_hours": round(sum(durations) / 3600, 2),
        "max_cue_drift_s": max((r.get("cue_drift_max", 0) for r in results.values()), default=0),
        "app_cue_mismatches": len(app_cues),
        "minutes": round((time.time() - t0) / 60, 1),
        "model": a.model, "device": getattr(tr, "device", "-"),
    }
    audit = None if a.no_audit else run_audit(pron, tr, a.threads, overrides=at.load_overrides(content))
    if audit is not None:
        summary["pron_entries_misheard"] = f"{sum(1 for x in audit if not x['ok_spoken'])} of {len(audit)}"
        summary["_audit"] = audit
    tr.save()
    sugg = suggest(results, units_by, names, pron_terms)
    a.results.write_text(json.dumps(results, ensure_ascii=False, indent=1))
    write_report(results, units_by, summary, sugg, a.report)
    print(f"verify_audio: {summary['flagged_before_fixing']} flagged, {fixed} fixed, "
          f"{summary['still_failing']} still failing; corpus WER {summary['corpus_wer']}; report {a.report}")
    if missing_units:
        print(f"verify_audio: {len(missing_units)} units have no file yet (run tools/gen_audio.py)")
    return 1 if remaining or missing_units else 0


if __name__ == "__main__":
    sys.exit(main())
