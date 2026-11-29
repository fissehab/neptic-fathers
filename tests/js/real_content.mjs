// Loads the real content/ registries the way the build compiles them for the
// app bundle (no internal `teaching` notes), for tests over the real data.
import { readFileSync, readdirSync } from "node:fs";

const root = new URL("../../content/", import.meta.url);
const read = (f) => JSON.parse(readFileSync(new URL(f, root), "utf8"));
const dir = (d) => readdirSync(new URL(d, root)).filter((f) => f.endsWith(".json")).sort().map((f) => read(d + f));

export function realContent() {
  const themesDoc = read("themes.json");
  const sayings = dir("sayings/").map(({ teaching, scores, review, ...rest }) => rest);
  const content = {
    days: dir("days/"),
    sayings,
    saints: read("saints.json").saints,
    works: read("works.json").works,
    translations: read("translations.json").translations,
    themes: themesDoc.themes,
    paths: read("paths.json").paths,
  };
  if (themesDoc.crisis_terms) content.crisis_terms = themesDoc.crisis_terms;
  if (themesDoc.crisis_theme) content.crisis_theme = themesDoc.crisis_theme;
  return content;
}
