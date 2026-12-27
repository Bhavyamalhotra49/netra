import { NextRequest, NextResponse } from "next/server";
import { evaluateWindowFit, inspectWavBuffer } from "../../../audio/wavClock.mjs";
import { lintExpressiveBeat } from "../../../compiler/preflightLinter.mjs";
import { synthesizeExpressiveBeat } from "../../../sarvam/ttsClient.mjs";
import { INDIC_LANGUAGES, rewrapOuterTag, splitOuterTag } from "@/lib/sarvam/markup";
import type { DubMatrixRow } from "@/types/studio";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const DEFAULT_TARGETS = ["hi-IN", "ta-IN", "te-IN", "bn-IN", "mr-IN", "en-IN"];

async function translateInner(opts: {
  apiKey: string;
  model: string;
  input: string;
  sourceLang: string;
  targetLang: string;
}): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetch("https://api.sarvam.ai/translate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": opts.apiKey,
      },
      body: JSON.stringify({
        input: opts.input,
        source_language_code: opts.sourceLang,
        target_language_code: opts.targetLang,
        model: opts.model,
        mode: "modern-colloquial",
      }),
      signal: controller.signal,
    });
    const raw = await res.text();
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!res.ok) {
      throw new Error(typeof parsed.message === "string" ? parsed.message : `Translate HTTP ${res.status}`);
    }
    const out = typeof parsed.translated_text === "string" ? parsed.translated_text.trim() : "";
    if (!out) throw new Error("Empty translation");
    return out;
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(request: NextRequest) {
  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "SARVAM_API_KEY is not configured." }, { status: 503 });
  }

  let body: { text?: unknown; sourceLanguageCode?: unknown; gapMs?: unknown; targets?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const rawText = typeof body.text === "string" ? body.text.trim() : "";
  const parts = splitOuterTag(rawText);
  if (!parts.inner) {
    return NextResponse.json({ error: "Provide beat script text first." }, { status: 400 });
  }

  const sourceLang = typeof body.sourceLanguageCode === "string" ? body.sourceLanguageCode : "hi-IN";
  const gapMs = Math.min(30000, Math.max(1500, Number(body.gapMs) || 6000));
  const targets = (
    Array.isArray(body.targets) && body.targets.length > 0
      ? body.targets.map(String)
      : DEFAULT_TARGETS
  ).slice(0, 6);

  const translateModel = process.env.SARVAM_TRANSLATE_MODEL || "mayura:v1";
  const startedAt = Date.now();

  const rows: DubMatrixRow[] = await Promise.all(
    targets.map(async (lang): Promise<DubMatrixRow> => {
      const label = INDIC_LANGUAGES.find((l) => l.code === lang)?.label ?? lang;
      const speaker = lang === "en-IN" ? "simran_en_customer" : "ratan_hi_latenight_warm";
      const t0 = Date.now();

      try {
        const innerTranslated =
          lang === sourceLang
            ? parts.inner
            : await translateInner({
                apiKey,
                model: translateModel,
                input: parts.inner,
                sourceLang,
                targetLang: lang,
              });

        const wrapped = rewrapOuterTag(parts, innerTranslated);
        const lint = lintExpressiveBeat(wrapped);
        const safeText = lint.valid ? lint.sanitized : wrapped;

        const synth = await synthesizeExpressiveBeat({
          apiKey,
          text: safeText,
          languageCode: lang,
          speaker,
          pace: 1.0,
        });

        const wav = inspectWavBuffer(synth.audioBuffer);
        const fit = evaluateWindowFit(wav.durationMs, gapMs);

        return {
          languageCode: lang,
          label,
          speaker,
          text: safeText,
          durationMs: wav.durationMs,
          deltaMs: fit.marginMs,
          fits: fit.fits,
          latencyMs: Date.now() - t0,
          requestId: synth.requestId ?? null,
          audioBase64: synth.audioBuffer.toString("base64"),
        };
      } catch (err) {
        return {
          languageCode: lang,
          label,
          speaker,
          text: "",
          durationMs: 0,
          deltaMs: 0,
          fits: false,
          latencyMs: Date.now() - t0,
          requestId: null,
          audioBase64: "",
          error: err instanceof Error ? err.message : "Failed",
        };
      }
    })
  );

  return NextResponse.json({
    gapMs,
    sourceLanguageCode: sourceLang,
    totalLatencyMs: Date.now() - startedAt,
    rows,
  });
}
