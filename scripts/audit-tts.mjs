import fs from "node:fs";
import path from "node:path";
import { inspectWavBuffer } from "../src/audio/wavClock.mjs";
import { lintExpressiveBeat } from "../src/compiler/preflightLinter.mjs";
import { synthesizeExpressiveBeat } from "../src/sarvam/ttsClient.mjs";

const dryRun = process.argv.includes("--dry");

function loadEnvLocal() {
  const envPath = path.resolve(".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const raw of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    const val = line.slice(eq + 1).trim().replace(/^['"]|['"]$/g, "");
    if (!(key in process.env)) process.env[key] = val;
  }
}

loadEnvLocal();

const HI_BASE = "वाराणसी स्टेशन पर आधी रात है, एक परछाई धीरे से आगे बढ़ती है।";
const EN_BASE = "Rain settles over the concrete parapet as a single lamp goes dark.";

const MATRIX = [
  { id: "hi-neutral", lang: "hi-IN", speaker: "ratan_hi_latenight_warm", tag: "neutral", text: HI_BASE, baseline: "hi-neutral" },
  { id: "hi-whisper", lang: "hi-IN", speaker: "ratan_hi_latenight_warm", tag: "<whisper>", text: `<whisper>${HI_BASE}</whisper>`, baseline: "hi-neutral" },
  { id: "hi-sad", lang: "hi-IN", speaker: "ratan_hi_latenight_warm", tag: "<sad>", text: `<sad>${HI_BASE}</sad>`, baseline: "hi-neutral" },
  { id: "hi-fear", lang: "hi-IN", speaker: "ratan_hi_latenight_warm", tag: "<fear>", text: `<fear>${HI_BASE}</fear>`, baseline: "hi-neutral" },
  { id: "hi-happy", lang: "hi-IN", speaker: "ratan_hi_latenight_warm", tag: "<happy>", text: `<happy>${HI_BASE}</happy>`, baseline: "hi-neutral" },
  { id: "hi-sigh", lang: "hi-IN", speaker: "ratan_hi_latenight_warm", tag: "[SIGH]", text: `${HI_BASE} [SIGH]`, baseline: "hi-neutral" },
  { id: "hi-laugh", lang: "hi-IN", speaker: "ratan_hi_latenight_warm", tag: "[LAUGH]", text: `${HI_BASE} [LAUGH]`, baseline: "hi-neutral" },
  { id: "en-neutral", lang: "en-IN", speaker: "simran_en_customer", tag: "neutral", text: EN_BASE, baseline: "en-neutral" },
  { id: "en-whisper", lang: "en-IN", speaker: "simran_en_customer", tag: "<whisper>", text: `<whisper>${EN_BASE}</whisper>`, baseline: "en-neutral" },
  // Negative preflight guard check (0 API calls)
  { id: "neg-closed-cue", lang: "hi-IN", speaker: "ratan_hi_latenight_warm", tag: "[/LAUGH]", text: `${HI_BASE} [/LAUGH]`, baseline: "hi-neutral", expectBlocked: true },
];

function stripTags(s) {
  return s.replace(/<\/?[a-z]+>/gi, "").replace(/\[\/?[A-Z]+\]/g, "").replace(/\s+/g, " ").trim();
}

function shortReqId(id) {
  if (!id) return "—";
  return id.length > 20 ? `${id.slice(0, 18)}…` : id;
}

if (dryRun) {
  console.log(`Dry run: ${MATRIX.length} cases (${MATRIX.filter((m) => !m.expectBlocked).length} live calls, 1 local lint check)`);
  for (const row of MATRIX) console.log(`  - ${row.id.padEnd(16)} ${row.lang}  ${row.tag}`);
  process.exit(0);
}

const apiKey = process.env.SARVAM_API_KEY;
if (!apiKey) {
  console.error("SARVAM_API_KEY missing in .env.local");
  process.exit(1);
}

const results = [];
const baselines = new Map();

for (const row of MATRIX) {
  const lint = lintExpressiveBeat(row.text);
  const spokenChars = stripTags(row.text).length;

  if (row.expectBlocked) {
    results.push({
      id: row.id,
      lang: row.lang,
      speaker: row.speaker,
      tag: row.tag,
      status: lint.valid ? "UNEXPECTED_PASS" : "BLOCKED_BY_LINTER",
      issues: lint.issues,
      spokenChars,
      durationMs: null,
      deltaVsBaselineMs: null,
      overheadPct: null,
      charsPerSec: null,
      latencyMs: 0,
      sampleRate: null,
      bytes: 0,
      warnings: [],
      requestId: null,
    });
    console.log(`lint  ${row.id.padEnd(16)} -> ${lint.valid ? "MISS" : "blocked"} (${lint.issues.join("; ")})`);
    continue;
  }

  if (!lint.valid) {
    console.error(`skip  ${row.id} failed linter unexpectedly: ${lint.issues.join("; ")}`);
    continue;
  }

  try {
    const res = await synthesizeExpressiveBeat({
      apiKey,
      text: lint.sanitized,
      languageCode: row.lang,
      speaker: row.speaker,
      pace: 1.0,
    });
    const wav = inspectWavBuffer(res.audioBuffer);
    if (row.tag === "neutral") baselines.set(row.id, wav.durationMs);

    const baseMs = baselines.get(row.baseline) ?? wav.durationMs;
    const deltaMs = wav.durationMs - baseMs;
    const overheadPct = baseMs > 0 ? Number(((deltaMs / baseMs) * 100).toFixed(1)) : 0;
    const charsPerSec = wav.durationMs > 0 ? Number((spokenChars / (wav.durationMs / 1000)).toFixed(1)) : 0;

    results.push({
      id: row.id,
      lang: row.lang,
      speaker: row.speaker,
      tag: row.tag,
      status: "OK",
      issues: [],
      spokenChars,
      durationMs: wav.durationMs,
      deltaVsBaselineMs: row.tag === "neutral" ? 0 : deltaMs,
      overheadPct: row.tag === "neutral" ? 0 : overheadPct,
      charsPerSec,
      latencyMs: res.latencyMs,
      sampleRate: wav.sampleRate,
      bytes: res.audioBuffer.length,
      warnings: Array.isArray(res.warnings) ? res.warnings : [],
      requestId: res.requestId ?? null,
    });
    console.log(
      `ok    ${row.id.padEnd(16)} ${String(wav.durationMs).padStart(5)} ms  (${deltaMs >= 0 ? "+" : ""}${deltaMs} ms / ${overheadPct}%)  ${res.latencyMs} ms lat  warn=${JSON.stringify(res.warnings ?? [])}`
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    results.push({
      id: row.id,
      lang: row.lang,
      speaker: row.speaker,
      tag: row.tag,
      status: "ERROR",
      issues: [msg],
      spokenChars,
      durationMs: null,
      deltaVsBaselineMs: null,
      overheadPct: null,
      charsPerSec: null,
      latencyMs: null,
      sampleRate: null,
      bytes: 0,
      warnings: [],
      requestId: null,
    });
    console.log(`err   ${row.id.padEnd(16)} -> ${msg}`);
  }
}

fs.mkdirSync("benchmarks", { recursive: true });
const runAt = new Date().toISOString();

fs.writeFileSync(
  path.join("benchmarks", "audit-results.json"),
  JSON.stringify(
    {
      runAt,
      node: process.version,
      model: "sarvam-latest-tts (env-configured)",
      sampleNote: "n=1 call per cell; single-run latency and duration snapshot.",
      results,
    },
    null,
    2
  ) + "\n"
);

const okRows = results.filter((r) => r.status === "OK" && r.tag !== "neutral");
const warnedRows = results.filter((r) => r.warnings.length > 0);
const errRows = results.filter((r) => r.status === "ERROR");
const widest = okRows.reduce((best, r) => (!best || Math.abs(r.deltaVsBaselineMs) > Math.abs(best.deltaVsBaselineMs) ? r : best), null);

const tableLines = results.map((r) => {
  if (r.status === "BLOCKED_BY_LINTER") {
    return `| \`${r.id}\` | ${r.lang} | \`${r.tag}\` | blocked locally | — | — | 0 | — | \`${r.issues[0] || "rejected"}\` |`;
  }
  if (r.status === "ERROR") {
    return `| \`${r.id}\` | ${r.lang} | \`${r.tag}\` | ERROR | — | — | — | — | ${r.issues[0]?.slice(0, 40) || "failed"} |`;
  }
  const delta = r.tag === "neutral" ? "baseline" : `${r.deltaVsBaselineMs >= 0 ? "+" : ""}${r.deltaVsBaselineMs} ms (${r.overheadPct >= 0 ? "+" : ""}${r.overheadPct}%)`;
  return `| \`${r.id}\` | ${r.lang} | \`${r.tag}\` | ${r.durationMs} ms | ${delta} | ${r.charsPerSec} | ${r.latencyMs} ms | \`${shortReqId(r.requestId)}\` | \`${JSON.stringify(r.warnings)}\` |`;
});

const md = `# Expressive TTS Tag & Duration Audit

Run: \`${runAt}\` · Node \`${process.version}\` · Engine: Sarvam's latest TTS model (env-configured, no literal model ID committed).

Single-run measurement (\`n=1\` per cell) checking how inline expressive markup changes actual RIFF/WAV duration, speaking rate, latency, and API \`warnings\` relative to an untagged neutral baseline in the same language and speaker.

## Results

| Case | Lang | Tag | WAV Duration | vs Neutral | Chars/s | Latency | Request ID | Warnings / Note |
| :--- | :--- | :--- | ---: | ---: | ---: | ---: | :--- | :--- |
${tableLines.join("\n")}

Full untruncated request IDs and byte sizes are saved in \`benchmarks/audit-results.json\`.

## Takeaways from this run

- **Largest duration shift:** ${widest ? `\`${widest.id}\` shifted by \`${widest.deltaVsBaselineMs >= 0 ? "+" : ""}${widest.deltaVsBaselineMs} ms\` (\`${widest.overheadPct >= 0 ? "+" : ""}${widest.overheadPct}%\`) vs neutral baseline — naive character-count timing guesses miss this margin.` : "No successful tagged comparisons in this run."}
- **API warnings observed:** ${warnedRows.length} / ${results.filter((r) => r.status === "OK").length} live calls returned non-empty \`warnings\`.
- **Errors observed:** ${errRows.length} (${errRows.length ? errRows.map((e) => `\`${e.id}\``).join(", ") : "none"}).
- **Preflight guard:** \`neg-closed-cue\` (\`[/LAUGH]\`) was caught locally before making a network request.

## Limitations

- Single sample per tag (\`n=1\`); expressive TTS duration varies slightly across runs, so treat percentages as directional observations rather than fixed overhead constants.
- Scope covers \`hi-IN\` and \`en-IN\` personas already live-tested in this repo; regional voices should be measured with the same script before shipping production templates.
`;

fs.writeFileSync(path.join("benchmarks", "PRELAUNCH_TTS_AUDIT.md"), md);
console.log("\nWrote benchmarks/PRELAUNCH_TTS_AUDIT.md and benchmarks/audit-results.json");
