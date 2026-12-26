import test from "node:test";
import assert from "node:assert/strict";
import { inspectWavBuffer, evaluateWindowFit } from "../src/audio/wavClock.mjs";
import { lintExpressiveBeat } from "../src/compiler/preflightLinter.mjs";

function createSyntheticWav(durationSeconds = 2, sampleRate = 22050) {
  const channels = 1;
  const bitsPerSample = 16;
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const dataBytes = Math.round(byteRate * durationSeconds);
  const buf = Buffer.alloc(44 + dataBytes);

  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVE", 8, "ascii");
  buf.write("fmt ", 12, "ascii");
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(channels, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(byteRate, 28);
  buf.writeUInt16LE(channels * (bitsPerSample / 8), 32);
  buf.writeUInt16LE(bitsPerSample, 34);
  buf.write("data", 36, "ascii");
  buf.writeUInt32LE(dataBytes, 40);
  return buf;
}

test("inspectWavBuffer computes exact millisecond duration from RIFF PCM header", () => {
  const wav = inspectWavBuffer(createSyntheticWav(3.5, 22050));
  assert.equal(wav.durationMs, 3500);
  assert.equal(wav.sampleRate, 22050);
  assert.equal(wav.channels, 1);
});

test("evaluateWindowFit flags overflow and computes safe pace adjustment", () => {
  const pass = evaluateWindowFit(4200, 5000);
  assert.equal(pass.fits, true);
  assert.equal(pass.recommendedPace, 1.0);

  const overflow = evaluateWindowFit(6000, 5000);
  assert.equal(overflow.fits, false);
  assert.equal(overflow.recommendedPace, 1.2);
});

test("lintExpressiveBeat approves valid tags and rejects closed sound tags or over-length text", () => {
  const ok = lintExpressiveBeat("<whisper>वाराणसी स्टेशन पर आधी रात है। [SIGH]</whisper>");
  assert.equal(ok.valid, true);

  const badClose = lintExpressiveBeat("<happy>Hello [LAUGH][/LAUGH]</happy>");
  assert.equal(badClose.valid, false);

  const tooLong = lintExpressiveBeat("a".repeat(501));
  assert.equal(tooLong.valid, false);
});
