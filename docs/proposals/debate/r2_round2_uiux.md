# Revision 2 debate, round 2: UI/UX Designer

This covers only the points still open.

## 1. Reading length: accept the content designer's 450–700 words

- **Window:** I side with content against 03's 550–1,300. The caps add up to at most 655 words, and 1,300 would turn a calm daily reading into a long one.
- **Enforcement:** the lint enforces the word window. The UI never shows a reading time or a "minutes" badge.
- **A 700-word day on a 375×667 phone** at 100% text size:
  - each saying, at up to about 70 words and 21 px, takes about one screen with its labels;
  - the meditation, at up to 300 words of Literata 18 px, takes about 1.5–2 screens;
  - in all, about 7 screens of one calm scroll.
- **At 150% text size** the same day is about 11 screens.
- **No pagination or "read more" is added.** Calm mode's section jumps (I, II, III, Meditation) and, on wide screens, the margin index already give structure.
- **The e2e test** (saying I within the first 600 px at 320×568) is unchanged.
- **If 03's ceiling stood at 1,300 words** (about 14 screens), I would want the meditation collapsed. That would hide our own words, but it is the wrong fix. Keep the window instead.

## 2. "Russian and Athonite, 18th–19th c.": a balance bucket only, never shown

The bucket name lumps a Greek Athonite with two Russian bishops, so it stays in reports. On screen each Father gets his own `descriptor` and `descriptor_short`:

| Name line | Descriptor | Short form |
|---|---|---|
| ST IGNATIUS BRIANCHANINOV | Russian bishop · †1867 | †1867 |
| ST THEOPHAN THE RECLUSE | Russian bishop and recluse · †1894 | †1894 |
| ST NICODEMUS THE HAGIORITE | Monk of Mount Athos · †1809 | †1809 |

## 3. Crediting *Unseen Warfare* on screen

The saint block for a saying from it:

```
FROM UNSEEN WARFARE, EDITED BY                 (muted prefix)
ST NICODEMUS THE HAGIORITE & ST THEOPHAN THE RECLUSE
Based on L. Scupoli's Spiritual Combat · 1796/1886  (descriptor)
```

- **Short form (<360 px):** "ST NICODEMUS & ST THEOPHAN", with the descriptor "Editors, 18th–19th c."
- **Citation:** *Unseen Warfare*, Part One, ch. 13 · p. N of this edition · ed. St Nicodemus the Hagiorite and St Theophan the Recluse · tr. as listed in Credits.
- **Never credited to one saint:** the saying is never shown as "St Theophan says". Listen reads "From Unseen Warfare, edited by Saint Nicodemus and Saint Theophan." Cards use the same two-name line, which fits at 28 px on a single card.
- **Scupoli** is named on the Work page and in Credits, with one neutral sentence on the book's history. He is not on cards or the theme card, where space goes to the editors.

## 4. Citations without printed pages (*The Arena*, *Unseen Warfare*)

I concede the coordinator's wording, with one change: "(PDF)" never appears on screen, because readers don't have the owner's PDF.

- **On screen and on cards:** "*The Arena*, ch. 33 · p. 245 of this edition".
- **The Work page and Credits** explain, once: "Page numbers for this book count pages in the digital edition used for this app; printed editions differ, so use the chapter."
- **Audit documents** (`selected_passages.md` etc.) keep "PDF p. N" for the owner.
- **Listen** never reads page numbers for any book; it reads "Chapter thirty-three".

## 5. Other points

- **ID strings:** content (`sdf-poemen-021`) and architecture (`ward-poemen-021`) still differ. The UI is indifferent, because IDs are never displayed. I ask only that the schema freeze picks one before curation starts.
- **Unseen Warfare** is never the core and never a feast core. No UI change is needed: it can never sit under "I · THE TEACHING".
- **New glossary terms** *prelest* and *self-distrust* get pronunciations in the Listen map. Lives are added for the three new Fathers.
