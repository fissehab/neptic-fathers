# Upgrading Listen to recorded audio

Version 1 of Listen reads with the device's own voice (Web Speech API). It is free and works offline. This document explains how to add pre-recorded, high-quality narration later **without changing any screen**.

## 1. How Listen is built

| Module | Role |
|---|---|
| `app/js/core/speechtext.js` | Turns a day or a saying into typed segments: `{kind: "speech", block, seg, role, display, spoken}` or `{kind: "pause", ms}` |
| `app/js/audio/AudioPlayer.js` | The only interface the screens use: `play(target, mode)`, `pause`, `resume`, `stop`, `next`, `prev`, and the events `state`, `segment` and `availability` |
| `app/js/audio/SpeechProvider.js` | The device voice |
| `app/js/audio/RecordedProvider.js` | Recorded files, played as playlists |
| `app/js/audio/cache.js` | Caches files on demand in `neptic-fathers-audio-v1` |
| `app/js/audio/voices.js` | Chooses the voice, and stores the voice, speed and mode settings |
| `app/js/ui/player.js` | The Listen button and mode menu, the docked player and highlighting |

**Blocks:** `theme`, `s1`, `s2`, `s3`, `context`, `meditation`, `question`.

**Segment numbers:** `seg` counts the speech segments inside a block from 0.
- Segment 0 is the block's spoken lead, such as "Context." or a saying's attribution.
- Each later segment is one sentence.
- The screen's `<span data-block data-seg>` elements and the recorded cues use the same numbers. Highlighting therefore works the same way for both providers.

**Choosing a provider:**
- When `play()` is called, AudioPlayer uses RecordedProvider if any part of the target has a file. Otherwise it uses SpeechProvider.
- Inside a playlist, a part with no file, or a file that fails to load, falls back to the device voice **for that part only**.

## 2. Where recordings are declared

The schema fields already exist (`schema/_defs.schema.json#/$defs/audio`):

```jsonc
// a saying record in site/data/content.<h8>.json
"audio": {"src": "audio/ward-poemen-021.3f9a1c2e.m4a", "sha256": "<64 hex>", "duration": 31.4,
          "voice": "af_heart", "cues": [{"seg": 0, "t": 0}, {"seg": 1, "t": 4.82}, {"seg": 2, "t": 12.1}]}

// a day record
"audio": {"intro": { …same shape… },   // the theme block
          "notes": { …same shape… }}   // the context, meditation and question blocks, in that order
```

- `src` is relative to the site root (`site/`), for example `audio/<file>`.
- `null`, which is the default, means no recording: the device voice reads that part.
- **The source files in `content/` keep `audio: null`.** `tools/build_site.py` fills the fields in the compiled
  data from the generated files (section 8), so recordings never cause content churn and are never committed.
- A day's playlist is assembled from the intro file, the three saying files and the notes file, with silent gaps between them. Nothing is recorded twice. A single saying plays its own file, and the same file is reused in the day playlists.

## 3. What each file says

Each file says **exactly** the spoken text of its segments, in order. `tools/gen_audio.py` takes that text from
`app/js/core/speechtext.js` itself (run in node over the compiled content), so the recorded voice and the device
voice say the same words: the pronunciation map applied, Scripture references in LXX numbering, page numbers
never read. Print the script of any file:

```sh
work/tts/venv/bin/python tools/gen_audio.py --script ward-poemen-021        # a saying
work/tts/venv/bin/python tools/gen_audio.py --script humility-07-intro      # a day's theme block
work/tts/venv/bin/python tools/gen_audio.py --script humility-07-notes      # context, meditation, question
```

| File | Blocks | Content |
|---|---|---|
| Saying `<saying-id>` | the saying's own block | The attribution, then the saying, sentence by sentence. For example: "Abba Pee-men, from the Sayings of the Desert Fathers, saying twenty-one." The ordinal ("The second saying") is **not** recorded, so one file serves every position. |
| Day `<day-id>-intro` | `theme` | "Today's theme: Humility." then the day title. |
| Day `<day-id>-notes` | `context`, `meditation`, `question` | "Context." and the note; "For Meditation, written for this app." and the meditation, with Scripture references spoken in LXX numbering only ("Psalm fifty, verse seventeen"); "For today:" and the question. |

**Fixed wording rules** (as in device-voice playback):
- Page numbers are never read.
- The *Unseen Warfare* credit is read "From Unseen Warfare, edited by Saint Nicodemus and Saint Theophan", followed by the part and chapter.
- The Fathers' words are read unaltered.

**Silences** (`tools/gen_audio.py`): 0.4 s after a saying's attribution; 0.32 s between sentences; 0.7 s between
paragraphs; 1.0 s between the context, meditation and question. No silence is added at the ends of a file: the
player inserts the gaps between files (1.0 s after the theme and 1.5 s between sayings, both scaled by 1/speed)
as short silent WAV clips.

## 4. The voice and the file format

- **Voice:** Kokoro v1.0 (local ONNX model, `work/tts/kokoro-v1.0.onnx` and `voices-v1.0.bin`), voice
  **`af_heart`** (American female), speed **0.92**, language `en-us`, for every recorded file. Kokoro runs offline
  in `work/tts/venv`; nothing is sent to a service.
- **Container and codec:** `.m4a`, AAC-LC, mono, **24 kHz** (Kokoro's native rate), encoded with
  `afconvert -f m4af -d aac` at its default bitrate (about 32 kbps for speech). Do not pass `-b`: afconvert
  rejects explicit bitrates at 24 kHz. afconvert writes the `moov` atom first (it reports "optimized"), so the
  files stream progressively.
- **Loudness:** about **−18 LUFS** integrated (pyloudnorm), with a look-ahead limiter that keeps peaks under
  −1 dBFS; 15 ms fade-in and 40 ms fade-out at the file edges, 6 ms fades at every join.
- **Name:** `<id>.<sha8>.m4a`, where `sha8` is the first 8 hex digits of the file's SHA-256 (for example
  `ward-poemen-021.3f9a1c2e.m4a` or `humility-07-notes.81b0d4aa.m4a`). A changed file gets a new name, so caches
  never serve stale audio.
- **Size:** about 4 KB per second: a 30 s saying is about 120 KB, a 3-minute notes file about 0.75 MB. Every
  file stays far under the 5 MB site limit (DESIGN §7).
- **Pace:** the player sets `playbackRate = rate / 0.9` with pitch preserved, so at the default speed setting the
  files play at the recorded pace.

## 5. Cues

`cues` is `[{seg, t}]`, with `t` in seconds from the start of the file at which segment `seg` begins. There is one cue per speech segment, in order.

- **Saying and intro files:** `seg` runs 0, 1, 2, … for the one block.
- **Notes file:** the cues for `context` come first, then `meditation`, then `question`. Each block starts again at `seg` 0, and that restart is how the player tells the blocks apart. The frozen schema allows only `seg` and `t`.
- **How they are made:** each segment is synthesised on its own and the pieces are joined with the silences of
  section 3, so every cue is the exact sample where its segment starts. The verifier checks each cue against the
  time the transcript hears that segment's first word.
- **Build rule:** the build fails if a file's cue count for any block differs from the current number of speech segments in that block, using `cueMismatch(audio, segments, blocks)` from `RecordedProvider.js`. The generator records the hash of the exact text of each file, and the build attaches only files whose hash matches the current content, so a stale file never reaches the check: that part is read by the device voice until `make audio` renders it again.

## 6. Caching and offline use

- Files are **never precached**. A file is fetched the first time it is played and stored in Cache Storage `neptic-fathers-audio-v1`, after its SHA-256 has been verified against `sha256`.
- `AudioPlayer.download(target, mode)` stores every file of a day or saying ahead of time, for a "Keep for offline listening" action.
- Cached files are played from `blob:` URLs. This is allowed by the CSP `media-src 'self' blob:` and avoids Safari's Range-request problems with responses from a service worker.
- **Offline:** an uncached file falls back to the device voice. A target that is fully recorded and cached can be played even on a device with no English voice (`AudioPlayer.ready(target)` reports `ok`).
- **The service worker** (infrastructure) must:
  - not precache `audio/`;
  - not delete `neptic-fathers-audio-v1` in `activate`, because it is not versioned;
  - let `audio/*` requests go to the network or that cache.
- **Erase all** removes the cache together with every other `neptic-fathers-*` name.

## 7. Behaviour differences

| | Device voice | Recorded |
|---|---|---|
| Locked iPhone screen | stops (an iOS limit; documented in the test matrix) | keeps playing, using the same `<audio>` element and Media Session controls |
| Page hidden | pauses, and its timers are cancelled | keeps playing |
| Speed | `utterance.rate` (0.9 by default) | `playbackRate = rate / 0.9` with pitch preserved, so the default plays at the recorded pace |
| Gaps | timers scaled by 1/speed | silent WAV clips through the same element, so no timers run while the screen is locked |
| Ordinal lead ("The second saying") | spoken | not spoken |

## 8. Generating, verifying and publishing (the commands)

One-time setup (already done on the owner's Mac; the model files live in `work/tts/`):

```sh
python3.12 -m venv work/tts/venv
work/tts/venv/bin/pip install kokoro-onnx soundfile numpy pyloudnorm faster-whisper
# the Whisper model used by the verifier (behind a TLS-inspecting proxy, export the system roots first):
security find-certificate -a -p /Library/Keychains/System.keychain \
  /System/Library/Keychains/SystemRootCertificates.keychain > work/tts/models/ca.pem
SSL_CERT_FILE=$PWD/work/tts/models/ca.pem work/tts/venv/bin/python -c \
  "from faster_whisper import download_model; download_model('small.en', cache_dir='work/tts/models')"
```

Every release with changed text:

```sh
make audio          # tools/gen_audio.py: renders new or changed files only (work/tts/out/, work/tts/audio_manifest.json)
make verify-audio   # tools/verify_audio.py: transcribes and checks them, re-renders failures, writes work/tts/verify_report.md
make site           # tools/build_site.py: attaches verified, current files and copies them to site/audio/
make deploy         # publishes site/ (with site/audio/) to gh-pages only
```

- **Incremental:** `make audio` skips every file whose text hash is unchanged; `make verify-audio` re-checks only
  files that are new, changed or failed last time (`--all` re-checks everything).
- **Useful options:** `tools/gen_audio.py --only <id>[,<id>…]`, `--kind saying|intro|notes`, `--force`,
  `--jobs N --threads N` (default 3 × 3), `--content DIR --app DIR` (a frozen snapshot, so that content edited
  during a long run does not change under it; pass the same to the verifier); `tools/verify_audio.py --only …`, `--no-fix`, `--audit-only`
  (only the pronunciation-map audit).
- **What the verifier checks** (DESIGN "double check end to end"): a local transcription (faster-whisper
  `small.en`) of every file compared with the intended text (word error rate above 3 % with at least 2 errors,
  a dropped phrase of 2+ words, 3+ inserted words, a name not recognised even by sound); every cue against the
  transcript's word times (drift over 1 s); format (AAC, 24 kHz, mono); SHA-256 and name; leading or trailing
  silence over 1.5 s; internal silence over 3 s; clipping; a speaking rate outside 0.7–1.4 × the median; the
  cue count per block with the app's own `cueMismatch()`; monotonic cues. A failing file is rendered again by
  clauses, then continuously, and kept if it then passes. It also synthesises every respelling in
  `content/pronunciations.json` in a carrier sentence and reports the ones the transcript does not hear as the
  name (with how the plain spelling fares), since such an entry is wrong in every file that uses it.
- **Recorded-voice overrides:** `tools/tts_overrides.json` maps a pronunciation-map term to the text Kokoro is
  given instead of its `spoken` respelling, for respellings Kokoro's phonemizer misreads (it spells "Sy-ny" as
  the letters S, N, Y). The device voice and the screen are unchanged; only the files that contain the term are
  re-rendered. Check a candidate with the audit before adding it.
- **Accepting a file by ear:** a file that still fails only because the transcriber misspells a word can be
  accepted after listening: add `"<id>": "<sha256>"` to `work/tts/verify_accept.json` (the SHA-256 ties the
  acceptance to that exact file).
- **What the build publishes:** only files whose text hash matches the current content **and** that passed the
  verifier (or were accepted). Anything else keeps `audio: null` and the device voice reads it. The build log
  prints `recorded audio: N/M files attached`. `AUDIO=0 make site` builds without recordings.
- **Never committed:** `work/` is git-ignored, and so is `site/`. The audio (about 120–250 MB for the whole
  release) reaches only the gh-pages deploy commit, which `tools/deploy.sh` force-pushes as one commit, so the
  repository never grows with re-renders.
- After publishing, listen to one full day per platform from the manual matrix (`docs/test_matrix.md`),
  including on a locked screen, offline after one play, and with other audio playing.

## 9. Tests

- `tests/py/test_audio_tools.py`: the file scripts match `speechtext.js` segment for segment (saying, intro and
  notes files together reproduce the full lesson); naming and text hashing; the cue record against the frozen
  schema; the incremental skip; the build attaching only current, verified files and passing `cueMismatch()`;
  the verifier's normalisation, alignment, word error rate, name matching, cue checks and report.
- `tests/e2e/audio_recorded.spec.js` (Chromium and WebKit): a fixture day with recorded intro, saying and notes
  files (AAC where the browser plays it) plays through RecordedProvider without the device voice, fetches only
  the files of the chosen mode, and highlights every sentence in order; a single saying plays its own file.

`tests/js/audio/recorded.test.mjs` generates tone WAV files with known lengths and cues, then checks:
- playlist assembly;
- block inference in a notes file;
- cue-driven highlighting in order;
- silent gaps;
- per-part fallback when a file is missing or fails to load;
- SHA-256 verification;
- playback from the cache while offline;
- next and previous section across files and speech;
- pause and resume inside a file;
- Media Session;
- that a hidden page keeps recorded audio playing while `pagehide` stops it.
