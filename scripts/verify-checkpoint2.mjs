import fs from "node:fs";
import path from "node:path";
import { inspectWavBuffer, evaluateWindowFit } from "../src/audio/wavClock.mjs";
import { lintExpressiveBeat } from "../src/compiler/preflightLinter.mjs";
import { synthesizeExpressiveBeat } from "../src/sarvam/ttsClient.mjs";

// Load .env.local safely with zero external dependencies
const envPath = path.resolve(".env.local");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq > 0) process.env[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
  }
}

const TARGET_WINDOW_MS = 6000;
const RAW_BEAT =
  "<whisper>वाराणसी स्टेशन पर आधी रात है... एक परछाई प्लेटफ़ॉर्म पर धीरे-धीरे आगे बढ़ती है।</whisper>";

console.log("================================================================");
console.log("  sarvam-indic-core · Deterministic Indic Audio Clock Verifier  ");
console.log("================================================================");
console.log("Engine : Sarvam's latest TTS model (env-configured)");

const lint = lintExpressiveBeat(RAW_BEAT);
if (!lint.valid) {
  console.error("Pre-flight linter rejected beat:", lint.issues);
  process.exit(1);
}
console.log(`Lint   : PASS (${lint.charCount}/500 chars · native Indic script verified)`);
console.log(`Window : ${TARGET_WINDOW_MS} ms target budget\n`);
console.log("Synthesizing expressive beat...");

const result = await synthesizeExpressiveBeat({
  apiKey: process.env.SARVAM_API_KEY,
  text: lint.sanitized,
  languageCode: "hi-IN",
  speaker: "anand_hi_documentary",
});

const wav = inspectWavBuffer(result.audioBuffer);
const fit = evaluateWindowFit(wav.durationMs, TARGET_WINDOW_MS);

fs.mkdirSync("out", { recursive: true });
const outFile = path.join("out", "checkpoint2-hi.wav");
fs.writeFileSync(outFile, result.audioBuffer);

console.log("\n--- Telemetry & Broadcast Physics ---");
console.log(`HTTP Status : 200 OK (${result.latencyMs} ms)`);
console.log(`Request ID  : ${result.requestId ?? "n/a"}`);
console.log(`Warnings    : ${JSON.stringify(result.warnings)}`);
console.log(`PCM Format  : ${wav.sampleRate} Hz · ${wav.bitsPerSample}-bit · ${wav.channels}ch`);
console.log(
  `WAV Clock   : ${fit.durationMs} ms / ${fit.windowMs} ms (${fit.fits ? "PASS · Zero Overlap" : `OVERFLOW · Auto-pace ${fit.recommendedPace}x`})`
);
console.log(`Saved Audio : ${outFile} (${result.audioBuffer.length} bytes)`);
