import test from "node:test";
import assert from "node:assert/strict";
import { findSilenceGaps, scoreTranscriptRecall } from "../src/audio/gapFinder.mjs";

test("findSilenceGaps detects opening dialogue gap and mid-clip pauses", () => {
  const words = [
    { text: "कौन", start: 4.2, end: 4.5 },
    { text: "है", start: 4.55, end: 4.7 },
    { text: "वहाँ", start: 6.4, end: 6.9 },
  ];
  const res = findSilenceGaps(words, 7500, 1200);
  assert.equal(res.openingGapMs, 4200);
  assert.equal(res.recommendedGapMs, 4250);
  assert.equal(res.gaps.length, 2);
  assert.equal(res.gaps[0].kind, "opening");
  assert.equal(res.gaps[1].kind, "pause");
});

test("scoreTranscriptRecall handles Indic markup and computes word overlap", () => {
  const res = scoreTranscriptRecall(
    "<whisper>वाराणसी आधी रात परछाई</whisper> [SIGH]",
    "वाराणसी आधी रात"
  );
  assert.equal(res.matched, 3);
  assert.equal(res.total, 4);
  assert.equal(res.percent, 75);
});
