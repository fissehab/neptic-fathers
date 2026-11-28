import { test } from "node:test";
import assert from "node:assert/strict";
import { compilePronunciations, applyPronunciations } from "../../../app/js/core/speechtext.js";
import { loadPronunciations } from "./_helpers.mjs";

const data = loadPronunciations();
const byTerm = new Map();
for (const e of data.entries) for (const f of [e.term, ...(e.forms || [])]) byTerm.set(f.toLowerCase(), e);

const REQUIRED = {
  "Desert Abbas and Ammas": ["Abba", "Amma", "Antony", "Arsenius", "Agathon", "Ammonas", "Bessarion", "Evagrius", "Isidore",
    "Macarius", "Matoes", "Moses", "Pambo", "Paphnutius", "Poemen", "Sisoes", "Silvanus", "Serapion", "Syncletica", "Theodora",
    "Sarah", "Zeno", "Longinus", "Colobos", "Pachomius", "Scetis", "Nitria", "Kellia"],
  "Philokalia authors": ["Philokalia", "Hesychios", "Diadochos", "Photiki", "Philotheos", "Ilias", "Theognostos", "Philimon",
    "Maximos", "Thalassios", "Damaskos", "Symeon", "Nikitas", "Stithatos", "Theoliptos", "Nikiphoros", "Palamas", "Kallistos",
    "Ignatios", "Xanthopoulos", "Karpathos"],
  "Other Fathers": ["Isaac", "Nineveh", "Climacus", "Cassian", "Macarius", "Brianchaninov", "Ignatius", "Theophan", "Nicodemus",
    "Hagiorite", "Silouan", "Athonite", "Sophrony", "Staretz", "Shenouda", "Matta El-Meskeen", "Zosimas", "Chryssavgis", "Scupoli"],
  "Greek and Syriac terms": ["nepsis", "hesychia", "apatheia", "logismoi", "prelest", "penthos", "theoria", "metanoia", "akedia",
    "philautia", "nous", "Theotokos", "Pascha", "ihidaya", "shelya"],
};

test("the file has the expected shape", () => {
  assert.equal(data.version, 1);
  assert.ok(Array.isArray(data.entries) && data.entries.length > 100);
  for (const e of data.entries) {
    assert.equal(typeof e.term, "string", JSON.stringify(e));
    assert.ok(e.spoken && e.spoken.trim(), e.term);
    assert.ok(e.stress && e.stress.trim(), e.term);
    assert.ok(["saint", "place", "term", "title", "work", "author"].includes(e.kind), `${e.term}: ${e.kind}`);
    assert.doesNotMatch(e.spoken, /[A-Z]{2,}/, `${e.term}: spoken text avoids capitals that engines spell out`);
  }
});

for (const [group, names] of Object.entries(REQUIRED)) {
  test(`every required name or term has a pronunciation: ${group}`, () => {
    const missing = names.filter((n) => !byTerm.has(n.toLowerCase()));
    assert.deepEqual(missing, []);
  });
}

test("no term or variant spelling is defined twice", () => {
  const seen = new Set();
  for (const e of data.entries) for (const f of [e.term, ...(e.forms || [])]) {
    const k = e.case_sensitive ? f : f.toLowerCase();
    assert.ok(!seen.has(k), `duplicate ${f}`);
    seen.add(k);
  }
});

test("compiles and applies to running text, leaving ordinary words alone", () => {
  const p = compilePronunciations(data);
  assert.equal(applyPronunciations("Abba Poemen taught nepsis, not or.", p), "Abba Pee-men taught nep-sis, not or.");
  assert.equal(applyPronunciations("Hesychius and Hesychios", p), "Heh-see-kee-oss and Heh-see-kee-oss");
  assert.equal(applyPronunciations("Matta El-Meskeen wrote", p), "Mat-ta el Mes-keen wrote");
});
