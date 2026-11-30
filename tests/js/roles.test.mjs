// app/js/core/roles.js: role labels come from the role, numerals from the role's place (DESIGN Addendum H).
import { test } from "node:test";
import assert from "node:assert/strict";
import { roleInfo, roleOrder, sayingBlocks, countWord, countWordCap, ROLE_ORDERS } from "../../app/js/core/roles.js";
import { ROLES, ROLE_ORDER } from "../../app/js/ui/format.js";

test("three-saying day: I-III; application is III", () => {
  assert.deepEqual(roleOrder(3), ["core", "deepening", "application"]);
  assert.deepEqual(roleInfo("application", 3), { numeral: "III", label: "In practice", spoken: "in practice" });
  assert.deepEqual(sayingBlocks(3), ["s1", "s2", "s3"]);
  assert.equal(countWordCap(3), "Three");
});

test("five-saying day: I-V; application is IV, illumination III, encouragement V", () => {
  assert.deepEqual(roleOrder(5), ROLE_ORDERS[5]);
  const labels = roleOrder(5).map((r) => { const x = roleInfo(r, 5); return `${x.numeral} · ${x.label}`; });
  assert.deepEqual(labels, ["I · The teaching", "II · Going deeper", "III · Further light", "IV · In practice", "V · Take heart"]);
  assert.deepEqual(sayingBlocks(5), ["s1", "s2", "s3", "s4", "s5"]);
  assert.equal(countWord(5), "five");
  assert.equal(roleInfo("nonsense", 5), null);
});

test("format.js keeps its three-saying exports", () => {
  assert.deepEqual(ROLE_ORDER, ["core", "deepening", "application"]);
  assert.equal(ROLES.application.numeral, "III");
  assert.equal(ROLES.encouragement.numeral, "V");
});
