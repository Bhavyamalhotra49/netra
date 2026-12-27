import test from "node:test";
import assert from "node:assert/strict";
import { buildImscTtml } from "../src/audio/ttmlExport.mjs";

test("buildImscTtml outputs valid IMSC1 XML, SMPTE frame rate, and skips song locks", () => {
  const xml = buildImscTtml({
    languageCode: "hi-IN",
    fps: 23.976,
    title: "Varanasi Reel",
    cues: [
      { startMs: 0, durationMs: 5000, text: "<whisper>स्टेशन पर आधी रात & सन्नाटा।</whisper>" },
      { startMs: 10000, durationMs: 8000, text: "[♪ Song]", isSongLock: true },
    ],
  });

  assert.ok(xml.includes('ttp:profile="http://www.w3.org/ns/ttml/profile/imsc1/text"'));
  assert.ok(xml.includes('ttp:frameRateMultiplier="1000 1001"'));
  assert.ok(xml.includes('ttm:role="description"'));
  assert.ok(xml.includes("स्टेशन पर आधी रात &amp; सन्नाटा।"));
  assert.ok(!xml.includes("Song"));
});
