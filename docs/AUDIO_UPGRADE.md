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
// content/sayings/<id>.json
"audio": {"src": "audio/ward-poemen-021.3f9a1c2e.m4a", "sha256": "<64 hex>", "duration": 31.4,
          "voice": "narrator-name", "cues": [{"seg": 0, "t": 0}, {"seg": 1, "t": 4.82}, {"seg": 2, "t": 12.1}]}

// content/days/<id>.json
"audio": {"intro": { …same shape… },   // the theme block
          "notes": { …same shape… }}   // the context, meditation and question blocks, in that order
```

- `src` is relative to the site root (`site/`), for example `audio/<file>`.
- `null`, which is the default, means no recording: the device voice reads that part.
- A day's playlist is assembled from the intro file, the three saying files and the notes file, with silent gaps between them. Nothing is recorded twice. A single saying plays its own file, and the same file is reused in the day playlists.

## 3. What each file must say

Each file says **exactly** the spoken text of its segments, in order. Print the current script with this command:

```sh
node --input-type=module -e '
import { segments } from "./app/js/core/speechtext.js";
import { readFileSync } from "node:fs";
const content = JSON.parse(readFileSync(process.argv[1], "utf8"));   // site/data/content.<h8>.json
const [kind, id, mode] = process.argv.slice(2);
for (const s of segments({ kind, id }, mode || "full", { content }))
  console.log(s.kind === "pause" ? `   (pause ${s.ms} ms)` : `${s.block}:${s.seg}\t${s.spoken}`);
' site/data/content.<h8>.json saying ward-poemen-021
```

The `spoken` text already has pronunciations applied, such as "Pee-men". Narrators should read the **displayed** words and use the `stress` column of `content/pronunciations.json` as a guide. For synthetic voices, IPA or SSML `<phoneme>` tags may be added from that file.

| File | Blocks | Content |
|---|---|---|
| Saying | the saying's own block | The attribution, then the saying, sentence by sentence. For example: "Abba Poemen, from the Sayings of the Desert Fathers, saying twenty-one." The ordinal ("The second saying") is **not** recorded, so one file serves every position. |
| Day `intro` | `theme` | "Today's theme: Humility." then the day title. |
| Day `notes` | `context`, `meditation`, `question` | "Context." and the note; "For Meditation, written for this app." and the meditation, with Scripture references spoken in LXX numbering only ("Psalm fifty, verse seventeen"); "For today:" and the question. |

**Fixed wording rules** (as in device-voice playback):
- Page numbers are never read.
- The *Unseen Warfare* credit is read "From Unseen Warfare, edited by Saint Nicodemus and Saint Theophan", followed by the part and chapter.
- The Fathers' words are read unaltered.

**Silences:**
- Leave about 0.4 s after a saying's attribution.
- Leave about 1 s between the context, meditation and question in the notes file.
- Do not add silence at the ends of a file. The player inserts the gaps between files (1.0 s after the theme and 1.5 s between sayings, both scaled by 1/speed) as short silent WAV clips.

## 4. File format

- **Container and codec:** `.m4a` (AAC-LC), mono, 64 kbps, 44.1 kHz, with `-movflags +faststart`.
- **Loudness:** −16 LUFS integrated, true peak at most −1.5 dBTP, using two-pass `loudnorm`.
- **Name:** `<id>.<sha8>.m4a`, where `sha8` is the first 8 hex digits of the file's SHA-256 (for example `ward-poemen-021.3f9a1c2e.m4a` or `humility-07-notes.81b0d4aa.m4a`). A changed file gets a new name, so caches never serve stale audio.
- **Size:** a 30 s saying is about 240 KB, and a 3-minute notes file is about 1.4 MB. Every file must stay under the 5 MB site limit (section 7 of DESIGN.md).

```sh
ffmpeg -i take.wav -af loudnorm=I=-16:TP=-1.5:LRA=11:print_format=summary -f null -          # pass 1: measure
ffmpeg -i take.wav -af loudnorm=I=-16:TP=-1.5:LRA=11:measured_I=…:measured_TP=…:measured_LRA=…:measured_thresh=…:offset=…:linear=true \
       -ac 1 -ar 44100 -c:a aac -b:a 64k -movflags +faststart out.m4a                          # pass 2: encode
sha=$(shasum -a 256 out.m4a | cut -c1-64); mv out.m4a "site-audio/ward-poemen-021.${sha:0:8}.m4a"
```

## 5. Cues

`cues` is `[{seg, t}]`, with `t` in seconds from the start of the file at which segment `seg` begins. There is one cue per speech segment, in order.

- **Saying and intro files:** `seg` runs 0, 1, 2, … for the one block.
- **Notes file:** the cues for `context` come first, then `meditation`, then `question`. Each block starts again at `seg` 0, and that restart is how the player tells the blocks apart. The frozen schema allows only `seg` and `t`.
- **Build rule:** the build fails if a file's cue count for any block differs from the current number of speech segments in that block. Use the same count as `cueMismatch(audio, segments, blocks)` in `RecordedProvider.js`, which returns `[]` when the cues match. When the text, the pronunciation map or the sentence splitting changes, re-check the cues: re-record, or re-align if the words are unchanged.

**Producing cues:**
- **TTS with timestamps** (for example, a provider's "with timestamps" or word-boundary output): take the start time of the first word of each segment.
- **Human narration:** use forced alignment (for example aeneas or whisperX) of the recording against the segment texts from section 3, then take each segment's start.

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

## 8. Upgrade steps

1. Pick the narration voice. Record or synthesise the saying files first, because they are reused across every day and mode, then the day intros, then the notes files.
2. Print each script (section 3), produce the audio, and encode and name it (section 4).
3. Produce the cues (section 5).
4. Put the files in `site/audio/`, or in a source folder that the build copies there. Fill in the `audio` fields in `content/sayings/*.json` and `content/days/*.json`.
5. Run `make check`. The cue-count rule and the schema must pass. Then run `node --test`.
6. Listen to one full day per platform from the manual matrix (`docs/test_matrix.md`), including on a locked screen, offline after one play, and with other audio playing.
7. Deploy. Nothing in `app/js/ui/*` or the views changes.

## 9. Tests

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
