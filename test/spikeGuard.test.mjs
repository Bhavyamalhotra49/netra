import assert from "node:assert/strict";
import test from "node:test";
import { assessDurationAnomaly, classifyJitterRisk } from "../src/audio/spikeGuard.mjs";
import {
  buildMibConformanceReport,
  estimateFilmEconomics,
  formatSmpteTimecode,
  generateMibSdhVtt,
} from "../src/audio/mibCompliancePack.mjs";

test("flags the observed 9440ms Hindi <whisper> tail spike as an anomaly", () => {
  const res = assessDurationAnomaly({
    charCount: 79,
    openTag: "<whisper>",
    durationMs: 9440,
    gapMs: 6000,
  });
  assert.equal(res.isTailSpike, true);
  assert.ok(res.effectiveCps < 9.8);
});

test("zero false positives across all 11 live Pan-India benchmark rows", () => {
  const rows = [
    ["hi-IN", 79, 6320], ["en-IN", 83, 6160], ["bn-IN", 85, 6480],
    ["ta-IN", 97, 7600], ["te-IN", 85, 8000], ["mr-IN", 76, 6960],
    ["kn-IN", 92, 7280], ["ml-IN", 96, 7280], ["gu-IN", 86, 8160],
    ["pa-IN", 90, 7280], ["od-IN", 77, 7040],
  ];
  for (const [lang, chars, durationMs] of rows) {
    const res = assessDurationAnomaly({ charCount: chars, openTag: "<whisper>", durationMs, gapMs: 6000 });
    assert.equal(res.isTailSpike, false, `False positive on ${lang}: ${res.effectiveCps} cps`);
  }
});

test("classifies stochastic jitter risk tiers accurately", () => {
  assert.equal(classifyJitterRisk(6240, 6000).tier, "overflow");
  assert.equal(classifyJitterRisk(5920, 6000).tier, "high");
  assert.equal(classifyJitterRisk(5600, 6000).tier, "medium");
  assert.equal(classifyJitterRisk(5280, 6000).tier, "low");
});

test("generates MIB-2026 Clause 3.2 SDH VTT with non-speech cues and speaker labels", () => {
  const vtt = generateMibSdhVtt([
    {
      gapMs: 6000,
      durationMs: 4880,
      adText: "<whisper>Varanasi at midnight.</whisper>",
      ambienceLabel: "distant station hum",
      actorName: "Ritu",
      actorCaption: "Kaun hai wahan?",
    },
  ]);
  assert.match(vtt, /^WEBVTT/);
  assert.match(vtt, /\[distant station hum\]/);
  assert.match(vtt, /Ritu: Kaun hai wahan\?/);
});

test("builds MIB-2026 Clause 5.1 ACR report with SMPTE timecodes and Bulbul economics", () => {
  assert.equal(formatSmpteTimecode(1500, 24), "00:00:01:12");
  const econ = estimateFilmEconomics({ cueChars: 100, languageCount: 11 });
  assert.equal(econ.featureBaseOneLangInr, 36);
  assert.equal(econ.featureAllLangsInr, 396);

  const report = buildMibConformanceReport({
    title: "Varanasi Reel",
    fps: 24,
    cbfcTrimAppliedMs: 1500,
    languagesTested: 11,
    cues: [
      { id: "varanasi", title: "Varanasi Station", languageCode: "hi-IN", gapMs: 6000, durationMs: 4880, adText: "<whisper>Test line</whisper>", pace: 1.0 },
    ],
  });
  assert.equal(report.releaseRecord.releaseDecision, "PASS_FOR_DCP_AND_OTT");
  assert.equal(report.releaseRecord.zeroCloudVideoUpload, true);
  assert.equal(report.summary.passingCues, 1);
});
