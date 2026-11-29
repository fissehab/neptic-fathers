# Font licences

All fonts are self-hosted and licensed under the SIL Open Font License, Version 1.1.
Neither font declares a Reserved Font Name, so the subsets below may keep their names.
The full licence texts are in this folder.

| File | Family | Use | Size | Licence |
|---|---|---|---|---|
| `eb-garamond-400-latin.woff2` | EB Garamond Regular (static instance, wght 400) | the Fathers' words, titles, true small caps, cards | 30.4 KB | OFL 1.1, `OFL-EBGaramond.txt` |
| `eb-garamond-italic-400-latin.woff2` | EB Garamond Italic (static instance, wght 400) | work titles in citations, attribution prefixes, glossary terms | 31.6 KB | OFL 1.1, `OFL-EBGaramond.txt` |
| `eb-garamond-semibold-italic-latin.woff2` | EB Garamond SemiBold Italic (static instance, wght 600; Latin letters and punctuation only) | the day's theme words inside the sayings | 21.4 KB | OFL 1.1, `OFL-EBGaramond.txt` |
| `literata-roman-latin.woff2` | Literata roman (variable, wght 400–600, opsz fixed at 12) | body, commentary, Scripture | 31.0 KB | OFL 1.1, `OFL-Literata.txt` |
| `literata-italic-400-latin.woff2` | Literata italic (static instance, wght 400, opsz 12) | emphasis, Scripture quotations, Greek terms | 18.0 KB | OFL 1.1, `OFL-Literata.txt` |

Total: 132.4 KB (DESIGN §2.4 and §7 budget: 150 KB).

## Sources

- **EB Garamond:** Copyright 2017 The EB Garamond Project Authors
  (https://github.com/octaviopardo/EBGaramond12). Taken from the google/fonts repository,
  `ofl/ebgaramond/EBGaramond[wght].ttf` (Version 1.003,
  sha256 `ef9512f92f6d579e5dc75af59a5a4b1b8b47d2eda89e00b954d44520e5369027`) and
  `ofl/ebgaramond/EBGaramond-Italic[wght].ttf`
  (sha256 `bba2c4499c93c9612b90b9825d32b07da52fce2fe57562a1eb6b833553f93c4e`), downloaded 2026-11-28.
- **Literata:** Copyright 2017 The Literata Project Authors (https://github.com/googlefonts/literata).
  Reused from the owner's LexiMaster app (`static/fonts/`, the Google Fonts Latin variable files,
  Version 3.103): roman sha256 `33b49c485e21a38bbfe68de764cc5b329b82c74e6ae4dc0cd9ace5b349da25fe`,
  italic sha256 `8552d197eb02bdc753fc5355ad317d508b80a65acfa85a0cb58cf91aa2425dd5`.

## How the subsets were made

With fontTools 4.59 (`fontTools.varLib.instancer` then `fontTools.subset`), woff2 flavour,
hinting removed, layout features kept: kern, liga, clig, calt, ccmp, locl, mark, mkmk, onum, smcp, c2sc.

Characters kept: U+0020–007E, U+00A0–00FF, Œ œ Š š Ÿ Ž ž ı, the macron vowels Ā ā Ē ē Ī ī Ō ō Ū ū,
the combining grave, acute, macron and diaeresis, typographic quotes and dashes, † ‡ • … ‰ ′ ″ ‹ › ⁄ ™ −,
thin and narrow spaces, and the fleurons ❦ ❧ ☙ (EB Garamond only). The two EB Garamond roman and italic files
share this list (fontTools 4.6x, features kern, liga, onum, lnum, pnum, tnum, smcp, c2sc, mark, mkmk, locl).
The SemiBold Italic keeps only U+0020–007E, U+00A0–00FF, Œ œ, the macron vowels, curly quotes, en and em
dashes and the ellipsis (features kern, liga, onum).

The app's one ornament is the hedera ❧ from EB Garamond. The CSS face "NF Glyphs" lends † ‡ ❦ ❧ ☙ from the
EB Garamond file to every font stack (unicode-range), so they never fall back to a system font.

Commands (run outside the repository):

```
instancer.instantiateVariableFont(EBGaramond[wght].ttf, {"wght": 400})
instancer.instantiateVariableFont(EBGaramond-Italic[wght].ttf, {"wght": 400}) and {"wght": 600}
instancer.instantiateVariableFont(Literata roman, {"opsz": 12, "wght": (400, 600)})
instancer.instantiateVariableFont(Literata italic, {"opsz": 12, "wght": 400})
subset.Subsetter(flavor="woff2", unicodes=<the list above>, layout_features=<the list above>)
```
