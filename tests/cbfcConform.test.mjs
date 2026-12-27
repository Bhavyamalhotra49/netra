import test from "node:test";
import assert from "node:assert/strict";
import { applyCbfcCutToGap, rippleReelAfterCut } from "../src/audio/cbfcConform.mjs";

test("applyCbfcCutToGap trims silence gap safely down to 2000ms floor", () => {
  const r = applyCbfcCutToGap(6000, 1500);
  assert.equal(r.nextGapMs, 4500);
  assert.equal(r.actualTrimMs, 1500);

  const floor = applyCbfcCutToGap(2500, 1500);
  assert.equal(floor.nextGapMs, 2000);
});

test("rippleReelAfterCut shrinks intersecting gap and shifts downstream cues", () => {
  const cues = [
    { id: "c1", startMs: 0, gapMs: 6000 },
    { id: "c2", startMs: 12000, gapMs: 4000 },
  ];
  const { updated, affectedCount } = rippleReelAfterCut(cues, 2000, 1500);
  assert.equal(affectedCount, 2);
  assert.equal(updated[0].gapMs, 4500);
  assert.equal(updated[1].startMs, 10500);
});
