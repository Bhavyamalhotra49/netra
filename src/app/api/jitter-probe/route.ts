import { NextRequest, NextResponse } from "next/server";
import { assessDurationAnomaly, classifyJitterRisk } from "../../../audio/spikeGuard.mjs";
import { inspectWavBuffer } from "../../../audio/wavClock.mjs";
import { lintExpressiveBeat } from "../../../compiler/preflightLinter.mjs";
import { synthesizeExpressiveBeat } from "../../../sarvam/ttsClient.mjs";
import { splitOuterTag } from "@/lib/sarvam/markup";
import { sanitizeErrorMessage } from "@/lib/sarvam/safeError";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const DEFAULT_LINE = "<whisper>वाराणसी स्टेशन पर आधी रात है... एक परछाईं प्लेटफॉर्म पर धीरे-धीरे आगे बढ़ती है।</whisper>";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function synthSafe(apiKey: string, text: string, languageCode: string, speaker: string) {
  let lastErr: unknown;
  for (let i = 0; i < 2; i++) {
    try {
      return await synthesizeExpressiveBeat({ apiKey, text, languageCode, speaker, pace: 1.0 });
    } catch (err) {
      lastErr = err;
      if (/429|rate/i.test(err instanceof Error ? err.message : String(err)) && i === 0) {
        await sleep(1200);
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

export async function POST(request: NextRequest) {
  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "API key is not configured." }, { status: 503 });

  let body: { text?: unknown; languageCode?: unknown; speaker?: unknown; gapMs?: unknown; runs?: unknown } = {};
  try { body = await request.json(); } catch { body = {}; }

  const rawText = typeof body.text === "string" && body.text.trim() ? body.text.trim() : DEFAULT_LINE;
  const lint = lintExpressiveBeat(rawText);
  const safeText = lint.valid ? lint.sanitized : rawText;
  const parts = splitOuterTag(safeText);
  const languageCode = typeof body.languageCode === "string" && body.languageCode.trim() ? body.languageCode.trim() : "hi-IN";
  const speaker = typeof body.speaker === "string" && body.speaker.trim() ? body.speaker.trim() : "ratan_hi_latenight_warm";
  const gapMs = Math.min(15000, Math.max(2000, Number(body.gapMs) || 6000));
  const totalRuns = Math.min(4, Math.max(2, Number(body.runs) || 4));

  const startedAt = Date.now();
  const takes = [];

  try {
    for (let i = 1; i <= totalRuns; i++) {
      const synth = await synthSafe(apiKey, safeText, languageCode, speaker);
      const wav = inspectWavBuffer(synth.audioBuffer);
      const anomaly = assessDurationAnomaly({ charCount: parts.inner.length, openTag: parts.openTag, durationMs: wav.durationMs, gapMs });
      const risk = classifyJitterRisk(wav.durationMs, gapMs);
      takes.push({
        run: i,
        durationMs: wav.durationMs,
        deltaMs: wav.durationMs - gapMs,
        fits: wav.durationMs <= gapMs,
        effectiveCps: anomaly.effectiveCps,
        isTailSpike: anomaly.isTailSpike,
        jitterTier: risk.tier,
        latencyMs: synth.latencyMs,
        requestId: synth.requestId ?? null,
        audioBase64: synth.audioBuffer.toString("base64"),
      });
      if (i < totalRuns) await sleep(420);
    }

    const durs = takes.map((t) => t.durationMs);
    const minMs = Math.min(...durs);
    const maxMs = Math.max(...durs);
    const meanMs = Math.round(durs.reduce((a, b) => a + b, 0) / durs.length);
    const stdDevMs = Math.round(Math.sqrt(durs.reduce((s, d) => s + (d - meanMs) ** 2, 0) / durs.length));

    return NextResponse.json({
      gapMs,
      totalLatencyMs: Date.now() - startedAt,
      stats: {
        runs: takes.length,
        minMs,
        maxMs,
        meanMs,
        stdDevMs,
        spreadMs: maxMs - minMs,
        breachCount: takes.filter((t) => !t.fits).length,
        spikeCount: takes.filter((t) => t.isTailSpike).length,
      },
      takes,
    });
  } catch (err) {
    return NextResponse.json({ error: sanitizeErrorMessage(err, "Variance probe failed.") }, { status: 502 });
  }
}
