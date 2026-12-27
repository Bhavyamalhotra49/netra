import { sanitizeErrorMessage } from "@/lib/sarvam/safeError";
import { NextRequest, NextResponse } from "next/server";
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

async function rewriteLine(opts: {
  apiKey: string;
  model: string;
  languageCode: string;
  innerText: string;
  targetChars: number;
  strictAttempt: boolean;
}): Promise<{ text: string; latencyMs: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);
  const startedAt = Date.now();
  try {
    const res = await fetch("https://api.sarvam.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": opts.apiKey,
      },
      body: JSON.stringify({
        model: opts.model,
        temperature: opts.strictAttempt ? 0.15 : 0.25,
        max_tokens: 160,
        messages: [
          {
            role: "system",
            content:
              "Tighten film audio description so it fits inside a short dialogue silence gap at 1.0x speed. " +
              "Keep exact same language and script. Preserve core visual beat and tone; remove filler. " +
              "Output only the single spoken sentence with no quotes, XML tags, markdown, or notes.",
          },
          {
            role: "user",
            content:
              `Language: ${opts.languageCode}\nStrict max length: ${opts.targetChars} chars (current: ${opts.innerText.length})\n` +
              (opts.strictAttempt ? "Previous attempt still ran over time. Be noticeably shorter.\n" : "") +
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
    return NextResponse.json({ error: "SARVAM_API_KEY is not configured." }, { status: 503 });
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

  const startedAt = Date.now();
  const passes: AutoFitPass[] = [];
  let currentInner = originalParts.inner;
  let currentMeasuredMs = initialDurationMs;
  let best: {
    text: string;
    audioBuffer: Buffer;
    wav: ReturnType<typeof inspectWavBuffer>;
    fit: ReturnType<typeof evaluateWindowFit>;
    requestId: string | null;
    warnings: string[];
  } | null = null;

  try {
    for (let pass = 1; pass <= 2; pass++) {
      const targetChars = computeTargetChars(currentInner.length, gapMs, currentMeasuredMs, pass === 1 ? 0.88 : 0.82);
      const rewrite = await rewriteLine({
        apiKey,
        model: chatModel,
        languageCode,
        innerText: currentInner,
        targetChars,
        strictAttempt: pass > 1,
      });

      const wrapped = rewrapOuterTag(originalParts, rewrite.text);
      const lint = lintExpressiveBeat(wrapped);
      const safeText = lint.valid ? lint.sanitized : wrapped;
      const synth = await synthesizeExpressiveBeat({
        apiKey,
        text: safeText,
        languageCode,
        speaker,
        pace: 1.0,
      });

      const wav = inspectWavBuffer(synth.audioBuffer);
      const fit = evaluateWindowFit(wav.durationMs, gapMs);
      passes.push({
        pass,
        text: safeText,
        chars: rewrite.text.length,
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
      }
      if (fit.fits) break;
      currentInner = rewrite.text;
      currentMeasuredMs = wav.durationMs;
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
