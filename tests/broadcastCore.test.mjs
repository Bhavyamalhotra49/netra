import test from "node:test";
import assert from "node:assert/strict";
import {
  formatSmpte,
  parseGlossaryTerms,
  protectGlossary,
  restoreGlossary,
} from "../src/audio/broadcastCore.mjs";

test("protectGlossary and restoreGlossary preserve proper nouns across translation", () => {
  const terms = parseGlossaryTerms("Varanasi, Ritu, Varanasi, ACP");
  assert.deepEqual(terms, ["Varanasi", "Ritu", "ACP"]);

  const { protectedText, map } = protectGlossary("At Varanasi station, Ritu waits.", terms);
  assert.equal(map.length, 2);
  assert.ok(!protectedText.includes("Varanasi"));
  assert.ok(!protectedText.includes("Ritu"));

  const simulatedTranslated = protectedText.replace("QZX0Q", "QZX 0 Q");
  const restored = restoreGlossary(simulatedTranslated, map);
  assert.ok(restored.includes("Varanasi"));
  assert.ok(restored.includes("Ritu"));
});

test("formatSmpte formats 24fps DCP and 25fps PAL frame counts accurately", () => {
  assert.equal(formatSmpte(6500, 24), "00:00:06:12");
  assert.equal(formatSmpte(6500, 25), "00:00:06:12");
  assert.equal(formatSmpte(6000, 24), "00:00:06:00");
});
