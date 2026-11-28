# Manual test matrix

What the automated tests cannot check: real devices, real share sheets, voices, locked screens and social previews (DESIGN 6). Run it before each release against the live site, https://fissehab.github.io/neptic-fathers/, and record the date, the device and OS version, and pass or fail with a note.

Automated coverage, for reference:
- `make test`: pytest and node --test.
- `make e2e`: the built site in Playwright Chromium and WebKit (install criteria, offline cold reloads, update takeover, tombstones, CSP), plus the front-end specs (layout, axe-core, Listen with a mocked voice, share fallbacks, journal).

## Devices

| Code | Device | Browser |
|---|---|---|
| IP | iPhone, current iOS | Safari |
| IP16 | iPhone on iOS 16.4–17 (oldest supported) | Safari |
| IPAD | iPad, current iPadOS | Safari |
| AND | Android phone, current | Chrome |
| ANDS | Android phone | Samsung Internet |
| TAB | Android tablet | Chrome |
| MAC | Mac, current macOS | Safari and Chrome |
| WIN | Windows 11 | Edge and Chrome |
| LNX | Linux | Firefox |

## 1. Install

| # | Check | IP | IPAD | AND | ANDS | TAB | MAC | WIN |
|---|---|---|---|---|---|---|---|---|
| 1.1 | Install from the browser (Add to Home Screen / Install app / address-bar icon / Add to Dock) | | | | | | | |
| 1.2 | The icon is the flame over the open book on oxblood, unclipped (maskable on Android) | | | | | | | |
| 1.3 | Opens standalone, with no browser bar; the status bar colour fits the theme | | | | | | | |
| 1.4 | The first launch shows "Preparing for offline reading…", then "Ready to read offline" | | | | | | | |
| 1.5 | Long-press shortcuts: Today, Prayer, Journal (Android, desktop) | – | – | | | | | |
| 1.6 | Opening a shared `/d/<id>/` link in the installed app shows that day; Back reaches Today | | | | | | | |

## 2. Offline

| # | Check | IP | IPAD | AND | TAB | MAC | WIN |
|---|---|---|---|---|---|---|---|
| 2.1 | Aeroplane mode, cold start: Today opens with the same day as before | | | | | | |
| 2.2 | Offline: Explore, a theme, a saint, a `/d/` and an `/s/` page, Search and Ask all work | | | | | | |
| 2.3 | First launch with no data and no connection: the calm "connect once" screen; [Try again] works when the connection returns | | | | | | |
| 2.4 | After a release: the new version takes over only at a cold start or on a calm screen; the journal and favorites are intact | | | | | | |

## 3. Listen

| # | Check | IP | IPAD | AND | MAC (Safari) | MAC (Chrome) | WIN (Edge) | LNX (Firefox) |
|---|---|---|---|---|---|---|---|---|
| 3.1 | Sayings only: theme, then the three sayings with their attributions and pauses | | | | | | | |
| 3.2 | Full lesson: adds Context, "For Meditation, written for this app", and the question | | | | | | | |
| 3.3 | ▷ under one saying reads only that saying | | | | | | | |
| 3.4 | Pause, resume, next and previous; speed 0.9× by default | | | | | | | |
| 3.5 | Navigating away stops speech and cancels the pause timers | | | | | | | |
| 3.6 | Screen locked: device speech stops on iPhone (documented); recorded audio continues where provided | | | | | | | |
| 3.7 | With other audio playing (music, a podcast), Listen interrupts or ducks it as the OS does | | | | | | | |
| 3.8 | No English voice, or only network voices while offline: Listen is hidden or disabled, with a note | | | | | | | |
| 3.9 | Names come out right: Poemen, Sisoes, Silouan, Shenouda, Chryssavgis, Zosimas, Brianchaninov | | | | | | | |

## 4. Share and cards

| # | Check | IP | AND | MAC | WIN |
|---|---|---|---|---|---|
| 4.1 | ↗ Share day opens the system share sheet in the tap; the URL is `/d/<id>/`, never `/today/` | | | | |
| 4.2 | ↗ under a saying: the text, "— Saint, Work, Reference, p. N", the translation line and the `/s/<id>/` link | | | | |
| 4.3 | Fallbacks where there is no share sheet: copy link, copy text with attribution, Facebook | | | | |
| 4.4 | Square and portrait cards: the full saying at 44 px or more, never truncated; a format that cannot fit is disabled | | | | |
| 4.5 | The theme card is offered only when all three sayings fit | | | | |
| 4.6 | Share image goes to the share sheet with the file; otherwise Download PNG | | | | |

## 5. Social previews (after each deploy)

Run every share page that `deploy.sh` lists as changed.

| # | Check | Result |
|---|---|---|
| 5.1 | Facebook Sharing Debugger (https://developers.facebook.com/tools/debug/): Scrape Again; title, description and 1200×630 image correct, no warnings | |
| 5.2 | WhatsApp: paste a `/d/` and an `/s/` link; the preview shows the image and the title | |
| 5.3 | iMessage and Telegram link previews | |
| 5.4 | A withdrawn ID shows the "no longer available" page, with no saying text in the preview | |

## 6. Text size, themes and layout

| # | Check | IP (narrow) | IPAD | AND | MAC (wide) | WIN |
|---|---|---|---|---|---|---|
| 6.1 | 150% text size, narrow screen: the per-saying controls fold into "⋯ Saying options", with no sideways scroll | | | | | |
| 6.2 | 150% text size, wide screen (220 px rail with split view) | | | | | |
| 6.3 | Light, Sepia and Dark: text readable and focus ring visible | | | | | |
| 6.4 | Evening Sepia from 19:00 to 06:00 under Auto | | | | | |
| 6.5 | Calm reading: larger text, section jumps I, II, III and Meditation; Esc closes | | | | | |
| 6.6 | VoiceOver / TalkBack: role labels read inside the headings ("Saying 1 of 3, the teaching") | | | | | |

## 7. Reminder, data and prayer

| # | Check | IP | AND (installed) | WIN (installed Edge) |
|---|---|---|---|---|
| 7.1 | Morning reminder: the iPhone shows the plain "not available" note with no toggle | | – | – |
| 7.2 | Reminder on: permission asked only from the tap; a notification arrives after the chosen time on a day the app was not opened; tapping it opens Today | – | | |
| 7.3 | Export, then Erase all, then Import: journal, favorites and paths come back; nothing outside `neptic-fathers` was touched | | | |
| 7.4 | Prayer: always dark; breath guide; rope counter vibrates where supported; the screen stays awake | | | |
