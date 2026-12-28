import fs from "node:fs";
import path from "node:path";
import { synthesizeExpressiveBeat } from "../src/sarvam/ttsClient.mjs";
import { inspectWavBuffer } from "../src/audio/wavClock.mjs";

// Load .env.local if present
const envPath = path.resolve(".env.local");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
}

const apiKey = process.env.SARVAM_API_KEY;
if (!apiKey) {
  console.error("Missing SARVAM_API_KEY in env or .env.local");
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const safeErr = (err) => {
  const msg = err instanceof Error ? err.message : String(err);
  const http = msg.match(/HTTP\s*(\d{3})/i);
  if (http) return `HTTP ${http[1]}`;
  if (/429|rate/i.test(msg)) return "HTTP 429 (rate limit)";
  if (/abort|timeout/i.test(msg)) return "timeout";
  return "request failed";
};

const ALL_11 = [
  "hi-IN", "en-IN", "bn-IN", "ta-IN", "te-IN", "mr-IN",
  "kn-IN", "ml-IN", "gu-IN", "pa-IN", "od-IN",
];

const WHISPER_HI = "<whisper>वाराणसी स्टेशन पर आधी रात है... एक परछाईं प्लेटफॉर्म पर धीरे-धीरे आगे बढ़ती है।</whisper>";
const NEUTRAL_HI = "वाराणसी स्टेशन पर आधी रात है... एक परछाईं प्लेटफॉर्म पर धीरे-धीरे आगे बढ़ती है।";
const BASE_INNER = "वाराणसी स्टेशन पर आधी रात है... एक परछाईं प्लेटफॉर्म पर धीरे-धीरे आगे बढ़ती है।";

async function translateSafe(input, targetLang) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetch("https://api.sarvam.ai/translate", {
      method: "POST",
      headers: { "Content-Type": "application/json", "api-subscription-key": apiKey },
      body: JSON.stringify({
        input,
        source_language_code: "hi-IN",
        target_language_code: targetLang,
        model: process.env.SARVAM_TRANSLATE_MODEL || "mayura:v1",
        mode: "formal",
      }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const parsed = JSON.parse(await res.text());
    const out = typeof parsed.translated_text === "string" ? parsed.translated_text.trim() : "";
    if (!out) throw new Error("empty translation");
    return out;
  } finally {
    clearTimeout(timer);
  }
}

async function ttsRetry(text, languageCode, speaker) {
  let last;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await synthesizeExpressiveBeat({ apiKey, text, languageCode, speaker, pace: 1.0 });
    } catch (err) {
      last = err;
      if (/429|rate/i.test(String(err)) && attempt < 2) {
        await sleep(1500 * (attempt + 1));
        continue;
      }
      throw err;
    }
  }
  throw last;
}

console.log("=== A. RUN-TO-RUN VARIANCE (5x <whisper> + 1x neutral, 6000ms gap) ===");
const gapMs = 6000;
const neutralRes = await ttsRetry(NEUTRAL_HI, "hi-IN", "ratan_hi_latenight_warm");
const neutralMs = inspectWavBuffer(neutralRes.audioBuffer).durationMs;
console.log(`Neutral control: ${neutralMs}ms (${neutralRes.latencyMs}ms API)`);
await sleep(650);

const whisperRuns = [];
for (let i = 1; i <= 5; i++) {
  const r = await ttsRetry(WHISPER_HI, "hi-IN", "ratan_hi_latenight_warm");
  const ms = inspectWavBuffer(r.audioBuffer).durationMs;
  whisperRuns.push({ run: i, durationMs: ms, overGapMs: Math.max(0, ms - gapMs), latencyMs: r.latencyMs, requestId: r.requestId ?? null });
  console.log(`Whisper run ${i}: ${ms}ms ${ms > gapMs ? `(OVER +${ms - gapMs}ms)` : `(fit -${gapMs - ms}ms)`}`);
  await sleep(650);
}

const durs = whisperRuns.map((x) => x.durationMs);
const mean = durs.reduce((a, b) => a + b, 0) / durs.length;
const stdDev = Math.sqrt(durs.reduce((s, x) => s + (x - mean) ** 2, 0) / durs.length);
const breachCount = durs.filter((x) => x > gapMs).length;
console.log(
  `Stats: min=${Math.min(...durs)}ms max=${Math.max(...durs)}ms mean=${Math.round(mean)}ms ` +
  `stdDev=${Math.round(stdDev)}ms spread=${Math.max(...durs) - Math.min(...durs)}ms ` +
  `gapBreach=${breachCount}/5`
);

console.log("\n=== B. LIVE 11-LANGUAGE TRANSLATE + TTS HEALTH CHECK (pace=1.0) ===");
const langResults = [];
let hiBaseMs = 0;
for (const lang of ALL_11) {
  const speaker = lang === "en-IN" ? "simran_en_customer" : "ratan_hi_latenight_warm";
  const t0 = Date.now();
  try {
    const inner = lang === "hi-IN" ? BASE_INNER : await translateSafe(BASE_INNER, lang);
    await sleep(300);
    const wrapped = `<whisper>${inner}</whisper>`;
    const r = await ttsRetry(wrapped, lang, speaker);
    const wav = inspectWavBuffer(r.audioBuffer);
    if (lang === "hi-IN") hiBaseMs = wav.durationMs;
    const expansionPct = hiBaseMs > 0 ? Number((((wav.durationMs - hiBaseMs) / hiBaseMs) * 100).toFixed(1)) : 0;
    const row = {
      languageCode: lang,
      speaker,
      ok: true,
      chars: inner.length,
      durationMs: wav.durationMs,
      sampleRate: wav.sampleRate,
      expansionVsHiPct: expansionPct,
      latencyMs: Date.now() - t0,
      requestId: r.requestId ?? null,
    };
    langResults.push(row);
    console.log(`PASS ${lang} | ${wav.durationMs}ms (${expansionPct >= 0 ? "+" : ""}${expansionPct}%) | ${wav.sampleRate}Hz | ${inner.length} chars`);
  } catch (err) {
    const code = safeErr(err);
    langResults.push({ languageCode: lang, speaker, ok: false, error: code, latencyMs: Date.now() - t0 });
    console.log(`FAIL ${lang} | ${speaker} | ${code}`);
  }
  await sleep(650);
}

const passCount = langResults.filter((r) => r.ok).length;
const report = {
  generatedAt: new Date().toISOString(),
  gapMs,
  variance: {
    neutralControlMs: neutralMs,
    minMs: Math.min(...durs),
    maxMs: Math.max(...durs),
    meanMs: Math.round(mean),
    stdDevMs: Math.round(stdDev),
    spreadMs: Math.max(...durs) - Math.min(...durs),
    breachRate: `${breachCount}/5`,
    runs: whisperRuns,
  },
  languages: {
    passing: passCount,
    total: ALL_11.length,
    rows: langResults,
  },
};

fs.writeFileSync("docs/benchmarks/latest.json", JSON.stringify(report, null, 2));
console.log(`\nSaved docs/benchmarks/latest.json — ${passCount}/${ALL_11.length} languages PASS`);
