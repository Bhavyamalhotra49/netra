import test from "node:test";
import assert from "node:assert/strict";
import { extractSilenceWindows } from "../src/audio/srtGapExtractor.mjs";

const SAMPLE_SRT = `1
00:00:05,500 --> 00:00:07,200
कौन है वहाँ?

2
00:00:08,000 --> 00:00:09,500
रुक जाओ।

3
00:00:15,500 --> 00:00:17,000
दरवाज़ा बंद करो।`;

test("extractSilenceWindows finds opening and inter-dialogue gaps >= 2000ms", () => {
  const { cues, windows } = extractSilenceWindows(SAMPLE_SRT, 2000, 250);
  assert.equal(cues.length, 3);
  assert.equal(windows.length, 2);
  assert.equal(windows[0].rawGapMs, 5500);
  assert.equal(windows[0].usableGapMs, 5250);
  assert.equal(windows[1].rawGapMs, 6000);
  assert.equal(windows[1].usableGapMs, 5500);
  assert.equal(windows[1].nextDialogue, "दरवाज़ा बंद करो।");
});
