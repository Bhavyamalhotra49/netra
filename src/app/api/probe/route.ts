import { NextResponse } from "next/server";
import { inspectWavBuffer } from "../../../audio/wavClock.mjs";
import { lintExpressiveBeat } from "../../../compiler/preflightLinter.mjs";
import { synthesizeExpressiveBeat } from "../../../sarvam/ttsClient.mjs";
import { sanitizeErrorMessage } from "@/lib/sarvam/safeError";
import type { DiagnosticProbeRow } from "@/types/studio";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BASE_LINE = "वाराणसी स्टेशन पर आधी रात है और प्लेटफॉर्म खाली पड़ा है।";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function runSynthSafe(apiKey: string, text: string) {
  let lastErr: unknown;
  for (let i = 0; i < 2; i++) {
    try {
      return await synthesizeExpressiveBeat({
        apiKey,
        text,
        languageCode: "hi-IN",
        speaker: "ratan_hi_latenight_warm",
        pace: 1.0,
      });
    } catch (err) {
      lastErr = err;
      if (/429|rate/i.test(err instanceof Error ? err.message : String(err)) && i === 0) {
        await sleep(1100);
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

export async function POST() {
  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "API key is not configured." }, { status: 503 });
  }

  const startedAt = Date.now();
  const rows: DiagnosticProbeRow[] = [];

  const liveCases = [
    { id: "neutral", label: "Baseline Neutral", tag: "none", text: BASE_LINE },
    { id: "whisper", label: "Whisper Prosody", tag: "<whisper>", text: `<whisper>${BASE_LINE}</whisper>` },
    { id: "sad-sigh", label: "Somber + Breath Cue", tag: "<sad> + [SIGH]", text: `<sad>${BASE_LINE} [SIGH]</sad>` },
  ];

  let baselineMs = 0;

  for (const c of liveCases) {
    try {
      const lint = lintExpressiveBeat(c.text);
      const synth = await runSynthSafe(apiKey, lint.valid ? lint.sanitized : c.text);
      const wav = inspectWavBuffer(synth.audioBuffer);
      if (c.id === "neutral") baselineMs = wav.durationMs;

      const stretchPct =
        baselineMs > 0 && c.id !== "neutral"
          ? Number((((wav.durationMs - baselineMs) / baselineMs) * 100).toFixed(1))
          : 0;

      rows.push({
        id: c.id,
        label: c.label,
        tag: c.tag,
        status: "pass",
        durationMs: wav.durationMs,
        stretchPct,
        latencyMs: synth.latencyMs,
        warnings: Array.isArray(synth.warnings) ? synth.warnings : [],
        note: c.id === "neutral" ? "Reference 1.00× baseline" : `${stretchPct >= 0 ? "+" : ""}${stretchPct}% vs neutral`,
      });
    } catch (err) {
      rows.push({
        id: c.id,
        label: c.label,
        tag: c.tag,
        status: "error",
        durationMs: 0,
        stretchPct: null,
        latencyMs: 0,
        warnings: [],
        note: sanitizeErrorMessage(err, "Probe failed."),
      });
    }
  }

  // Probe 4: Local Preflight Guard (proves malformed [/LAUGH] syntax is caught in 0 ms before spending API credits)
  const badSyntax = "<whisper>गलत टैग परीक्षण [LAUGH]टेक्स्ट[/LAUGH]</whisper>";
  const guardLint = lintExpressiveBeat(badSyntax);
  rows.push({
    id: "preflight-guard",
    label: "Preflight Syntax Guard",
    tag: "[LAUGH]...[/LAUGH]",
    status: guardLint.valid ? "error" : "blocked-preflight",
    durationMs: 0,
    stretchPct: null,
    latencyMs: 0,
    warnings: [],
    note: guardLint.valid ? "Unexpectedly passed" : "Blocked locally (0 ms · 0 credits spent)",
  });

  return NextResponse.json({
    recordedAt: new Date().toISOString(),
    totalLatencyMs: Date.now() - startedAt,
    baselineMs,
    rows,
  });
}
