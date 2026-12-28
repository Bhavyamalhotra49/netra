import { sanitizeErrorMessage } from "@/lib/sarvam/safeError";
import { NextRequest, NextResponse } from "next/server";
import { assessDurationAnomaly, classifyJitterRisk, getProsodyOverheadMs } from "../../../audio/spikeGuard.mjs";
import { evaluateWindowFit, inspectWavBuffer } from "../../../audio/wavClock.mjs";
import { lintExpressiveBeat } from "../../../compiler/preflightLinter.mjs";
import { synthesizeExpressiveBeat } from "../../../sarvam/ttsClient.mjs";
import {
  computeTargetChars,
  rewrapOuterTag,
  splitOuterTag,
  stripReasoningAndQuotes,
} from "@/lib/sarvam/markup";
import type { AutoFitPass } from "@/types/studio";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_PASSES = 4;
const TIME_BUDGET_MS = 42_000;
const HEADROOM_BY_PASS = [0.84, 0.72, 0.6, 0.5];
const MAX_SPIKE_RETRIES = 2;

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function stripPauses(text: string): string {
  return text
    .replace(/\s*(?:\.\.\.|…)\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function rewriteLine(opts: {
  apiKey: string;
  model: string;
  languageCode: string;
  innerText: string;
  targetChars: number;
  targetWords: number;
  gapMs: number;
  currentMeasuredMs: number;
  pass: number;
}): Promise<{ text: string; latencyMs: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18_000);
  const startedAt = Date.now();
  const currentWords = countWords(opts.innerText);
  const overMs = opts.currentMeasuredMs > opts.gapMs ? opts.currentMeasuredMs - opts.gapMs : 0;

  try {
    const res = await fetch("https://api.sarvam.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": opts.apiKey,
      },
      body: JSON.stringify({
        model: opts.model,
        temperature: opts.pass >= 3 ? 0.05 : opts.pass === 2 ? 0.12 : 0.2,
        max_tokens: 120,
        messages: [
          {
            role: "system",
            content:
              "Shorten film audio description to fit a strict dialogue silence gap at 1.0x speed. " +
              "Keep the exact same language and script. Keep only the core visual action and mood—cut adjectives, filler, and secondary clauses. " +
              "Never use ellipses (...), dashes, or extra commas that add pauses. " +
              "Output only the single short spoken line with no quotes, tags, markdown, or explanation.",
          },
          {
            role: "user",
            content:
              `Language: ${opts.languageCode}\n` +
              `Silence gap: ${(opts.gapMs / 1000).toFixed(2)}s\n` +
              `Strict budget: AT MOST ${opts.targetWords} words AND ${opts.targetChars} chars ` +
              `(current: ${currentWords} words, ${opts.innerText.length} chars)\n` +
              (opts.pass > 1 && overMs > 0
                ? `Previous attempt took ${(opts.currentMeasuredMs / 1000).toFixed(2)}s (+${(overMs / 1000).toFixed(2)}s over). Cut ruthlessly—do NOT repeat the full sentence.\n`
                : "") +
              (opts.pass >= 3
                ? "Compress to one ultra-short headline phrase (4-6 words if needed) with zero filler words.\n"
                : "") +
              `Line: ${opts.innerText}`,
          },
        ],
      }),
      signal: controller.signal,
    });
    const latencyMs = Date.now() - startedAt;
    const rawBody = await res.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      throw new Error(`Sarvam chat HTTP ${res.status} (non-JSON).`);
    }
    if (!res.ok) {
      const detail =
        typeof parsed.error === "object" && parsed.error !== null && "message" in parsed.error
          ? String((parsed.error as { message?: unknown }).message)
          : typeof parsed.message === "string"
            ? parsed.message
            : rawBody.slice(0, 160);
      throw new Error(`Sarvam chat HTTP ${res.status}: ${detail}`);
    }
    const first = (Array.isArray(parsed.choices) ? parsed.choices : [])[0] as
      | { message?: { content?: unknown } }
      | undefined;
    const cleaned = stripReasoningAndQuotes(
      typeof first?.message?.content === "string" ? first.message.content : ""
    );
    if (!cleaned) throw new Error("Chat model returned an empty rewrite.");
    return { text: cleaned, latencyMs };
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(request: NextRequest) {
  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "API key is not configured." }, { status: 503 });
  }
  let body: { text?: unknown; speaker?: unknown; languageCode?: unknown; gapMs?: unknown; currentDurationMs?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const originalParts = splitOuterTag(typeof body.text === "string" ? body.text : "");
  if (!originalParts.inner) {
    return NextResponse.json({ error: "No spoken text to auto-fit." }, { status: 400 });
  }

  const speaker = typeof body.speaker === "string" && body.speaker.trim() ? body.speaker.trim() : "ratan_hi_latenight_warm";
  const languageCode = typeof body.languageCode === "string" && body.languageCode.trim() ? body.languageCode.trim() : "hi-IN";
  const gapMs = Math.min(30000, Math.max(1500, Number(body.gapMs) || 6000));
  const initialDurationMs = Math.max(0, Number(body.currentDurationMs) || 0);
  const chatModel = process.env.SARVAM_CHAT_MODEL || "sarvam-105b-conversations";
  const prosodyOverheadMs = getProsodyOverheadMs(originalParts.openTag);

  const startedAt = Date.now();
  const passes: AutoFitPass[] = [];
  let currentInner = originalParts.inner;
  let currentMeasuredMs = initialDurationMs;
  let bestInner = originalParts.inner;
  let spikeRetriesTriggered = 0;
  let savedWithoutRewrite = false;
  let maxSavedMs = 0;
  const anomalies: { stage: string; originalMs: number; retryMs: number; effectiveCps: number }[] = [];

  let best: {
    text: string;
    audioBuffer: Buffer;
    wav: ReturnType<typeof inspectWavBuffer>;
    fit: ReturnType<typeof evaluateWindowFit>;
    requestId: string | null;
    warnings: string[];
  } | null = null;

  try {
    // Stage 0: Catch stochastic tail spikes (e.g. 9440ms outlier) before slashing copy
    if (initialDurationMs > gapMs) {
      const initialAnomaly = assessDurationAnomaly({
        charCount: originalParts.inner.length,
        openTag: originalParts.openTag,
        durationMs: initialDurationMs,
        gapMs,
      });
      if (initialAnomaly.isTailSpike) {
        const wrappedOrig = rewrapOuterTag(originalParts, originalParts.inner);
        const origLint = lintExpressiveBeat(wrappedOrig);
        const safeOrig = origLint.valid ? origLint.sanitized : wrappedOrig;
        const retrySynth = await synthesizeExpressiveBeat({
          apiKey,
          text: safeOrig,
          languageCode,
          speaker,
          pace: 1.0,
        });
        spikeRetriesTriggered++;
        const retryWav = inspectWavBuffer(retrySynth.audioBuffer);
        const retryFit = evaluateWindowFit(retryWav.durationMs, gapMs);
        const savedMs = Math.max(0, initialDurationMs - retryWav.durationMs);
        if (savedMs > maxSavedMs) maxSavedMs = savedMs;
        anomalies.push({
          stage: "initial-guard",
          originalMs: initialDurationMs,
          retryMs: retryWav.durationMs,
          effectiveCps: initialAnomaly.effectiveCps,
        });

        if (retryWav.durationMs < initialDurationMs) {
          currentMeasuredMs = retryWav.durationMs;
          best = {
            text: safeOrig,
            audioBuffer: retrySynth.audioBuffer,
            wav: retryWav,
            fit: retryFit,
            requestId: retrySynth.requestId ?? null,
            warnings: Array.isArray(retrySynth.warnings) ? retrySynth.warnings : [],
          };
          passes.push({
            pass: 1,
            text: safeOrig,
            chars: originalParts.inner.length,
            targetChars: originalParts.inner.length,
            durationMs: retryWav.durationMs,
            deltaMs: retryFit.marginMs,
            fits: retryFit.fits,
            llmLatencyMs: 0,
            ttsLatencyMs: retrySynth.latencyMs,
            requestId: retrySynth.requestId ?? null,
          });
          if (retryFit.fits) {
            savedWithoutRewrite = true;
            const totalLatencyMs = Date.now() - startedAt;
            return NextResponse.json({
              finalText: best.text,
              audioBase64: best.audioBuffer.toString("base64"),
              bytes: best.audioBuffer.length,
              wav: best.wav,
              fit: best.fit,
              latencyMs: totalLatencyMs,
              requestId: best.requestId,
              warnings: best.warnings,
              spikeGuard: {
                retriesTriggered: spikeRetriesTriggered,
                savedWithoutRewrite,
                maxSavedMs,
                anomalies,
                jitterRisk: classifyJitterRisk(best.wav.durationMs, gapMs),
              },
              trace: {
                beforeMs: initialDurationMs,
                afterMs: best.wav.durationMs,
                converged: true,
                passes,
                totalLatencyMs,
              },
            });
          }
        }
      }
    }

    for (let pass = 1; pass <= MAX_PASSES; pass++) {
      if (pass > 1 && Date.now() - startedAt > TIME_BUDGET_MS) break;

      const headroom = HEADROOM_BY_PASS[pass - 1] ?? 0.5;
      const usableGapMs = Math.max(1100, gapMs - prosodyOverheadMs);
      const usableCurrentMs =
        currentMeasuredMs > 0 ? Math.max(700, currentMeasuredMs - prosodyOverheadMs) : 0;

      const baseChars = computeTargetChars(currentInner.length, usableGapMs, usableCurrentMs, headroom);
      const targetChars =
        pass > 1
          ? Math.max(14, Math.min(baseChars, Math.floor(currentInner.length * 0.74)))
          : baseChars;

      const currentWords = countWords(currentInner);
      const scaledWords =
        usableCurrentMs > usableGapMs
          ? Math.floor((currentWords / usableCurrentMs) * usableGapMs * headroom)
          : Math.floor(currentWords * headroom);
      const targetWords =
        pass > 1
          ? Math.max(3, Math.min(scaledWords, Math.floor(currentWords * 0.75)))
          : Math.max(4, scaledWords);

      try {
        const rewrite = await rewriteLine({
          apiKey,
          model: chatModel,
          languageCode,
          innerText: currentInner,
          targetChars,
          targetWords,
          gapMs,
          currentMeasuredMs,
          pass,
        });

        const cleanedInner = pass >= 2 ? stripPauses(rewrite.text) : rewrite.text;
        const wrapped = rewrapOuterTag(originalParts, cleanedInner);
        const lint = lintExpressiveBeat(wrapped);
        const safeText = lint.valid ? lint.sanitized : wrapped;
        let synth = await synthesizeExpressiveBeat({
          apiKey,
          text: safeText,
          languageCode,
          speaker,
          pace: 1.0,
        });

        let wav = inspectWavBuffer(synth.audioBuffer);
        let fit = evaluateWindowFit(wav.durationMs, gapMs);

        if (
          !fit.fits &&
          spikeRetriesTriggered < MAX_SPIKE_RETRIES &&
          Date.now() - startedAt < TIME_BUDGET_MS - 8_000
        ) {
          const anomaly = assessDurationAnomaly({
            charCount: cleanedInner.length,
            openTag: originalParts.openTag,
            durationMs: wav.durationMs,
            gapMs,
          });
          if (anomaly.isTailSpike) {
            const retrySynth = await synthesizeExpressiveBeat({
              apiKey,
              text: safeText,
              languageCode,
              speaker,
              pace: 1.0,
            });
            spikeRetriesTriggered++;
            const retryWav = inspectWavBuffer(retrySynth.audioBuffer);
            const retryFit = evaluateWindowFit(retryWav.durationMs, gapMs);
            anomalies.push({
              stage: `pass-${pass}`,
              originalMs: wav.durationMs,
              retryMs: retryWav.durationMs,
              effectiveCps: anomaly.effectiveCps,
            });
            if (retryWav.durationMs < wav.durationMs) {
              const savedMs = wav.durationMs - retryWav.durationMs;
              if (savedMs > maxSavedMs) maxSavedMs = savedMs;
              synth = retrySynth;
              wav = retryWav;
              fit = retryFit;
            }
          }
        }

        passes.push({
          pass: passes.length + 1,
          text: safeText,
          chars: cleanedInner.length,
          targetChars,
          durationMs: wav.durationMs,
          deltaMs: fit.marginMs,
          fits: fit.fits,
          llmLatencyMs: rewrite.latencyMs,
          ttsLatencyMs: synth.latencyMs,
          requestId: synth.requestId ?? null,
        });

        if (!best || wav.durationMs < best.wav.durationMs) {
          best = {
            text: safeText,
            audioBuffer: synth.audioBuffer,
            wav,
            fit,
            requestId: synth.requestId ?? null,
            warnings: Array.isArray(synth.warnings) ? synth.warnings : [],
          };
          bestInner = cleanedInner;
        }
        if (fit.fits) break;
        currentInner = bestInner;
        currentMeasuredMs = best.wav.durationMs;
      } catch (err) {
        if (best) break;
        throw err;
      }
    }

    if (!best) return NextResponse.json({ error: "Auto-fit failed." }, { status: 502 });
    const totalLatencyMs = Date.now() - startedAt;
    return NextResponse.json({
      finalText: best.text,
      audioBase64: best.audioBuffer.toString("base64"),
      bytes: best.audioBuffer.length,
      wav: best.wav,
      fit: best.fit,
      latencyMs: totalLatencyMs,
      requestId: best.requestId,
      warnings: best.warnings,
      spikeGuard: {
        retriesTriggered: spikeRetriesTriggered,
        savedWithoutRewrite,
        maxSavedMs,
        anomalies,
        jitterRisk: classifyJitterRisk(best.wav.durationMs, gapMs),
      },
      trace: {
        beforeMs: initialDurationMs,
        afterMs: best.wav.durationMs,
        converged: best.fit.fits,
        passes,
        totalLatencyMs,
      },
    });
  } catch (err) {
    return NextResponse.json({ error: sanitizeErrorMessage(err, "Auto-fit failed.") }, { status: 502 });
  }
}
