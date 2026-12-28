import { NextRequest, NextResponse } from "next/server";
import { protectGlossary, restoreGlossary } from "../../../audio/broadcastCore.mjs";
import { evaluateWindowFit, inspectWavBuffer } from "../../../audio/wavClock.mjs";
import { lintExpressiveBeat } from "../../../compiler/preflightLinter.mjs";
import { synthesizeExpressiveBeat } from "../../../sarvam/ttsClient.mjs";
import { INDIC_LANGUAGES, VALID_LANG_SET, rewrapOuterTag, splitOuterTag } from "@/lib/sarvam/markup";
import { sanitizeErrorMessage } from "@/lib/sarvam/safeError";
import type { DubMatrixRow } from "@/types/studio";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const DEFAULT_TARGETS = INDIC_LANGUAGES.map((l) => l.code);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function translateInner(opts: {
  apiKey: string;
  model: string;
  mode: "formal" | "modern-colloquial";
  input: string;
  sourceLang: string;
  targetLang: string;
}): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetch("https://api.sarvam.ai/translate", {
      method: "POST",
      headers: { "Content-Type": "application/json", "api-subscription-key": opts.apiKey },
      body: JSON.stringify({
        input: opts.input,
        source_language_code: opts.sourceLang,
        target_language_code: opts.targetLang,
        model: opts.model,
        mode: opts.mode,
      }),
      signal: controller.signal,
    });
    const parsed = JSON.parse(await res.text()) as Record<string, unknown>;
    if (!res.ok) throw new Error(`Translation HTTP ${res.status}`);
    const out = typeof parsed.translated_text === "string" ? parsed.translated_text.trim() : "";
    if (!out) throw new Error("Empty translation response.");
    return out;
  } finally {
    clearTimeout(timer);
  }
}

async function synthesizeWithRetry(input: {
  apiKey: string;
  text: string;
  languageCode: string;
  speaker: string;
  pace: number;
}) {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await synthesizeExpressiveBeat(input);
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (/429|rate/i.test(msg) && attempt < 2) {
        await sleep(1100 * (attempt + 1));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

export async function POST(request: NextRequest) {
  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "API key is not configured." }, { status: 503 });
  }

  let body: {
    text?: unknown;
    sourceLanguageCode?: unknown;
    gapMs?: unknown;
    targets?: unknown;
    register?: unknown;
    glossary?: unknown;
    baselineMs?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parts = splitOuterTag(typeof body.text === "string" ? body.text.trim() : "");
  if (!parts.inner) {
    return NextResponse.json({ error: "Provide beat script text first." }, { status: 400 });
  }

  const sourceLang = typeof body.sourceLanguageCode === "string" ? body.sourceLanguageCode : "hi-IN";
  const gapMs = Math.min(30000, Math.max(1500, Number(body.gapMs) || 6000));
  const register = body.register === "modern-colloquial" ? "modern-colloquial" : "formal";
  const glossaryInput = Array.isArray(body.glossary)
    ? body.glossary.map(String)
    : typeof body.glossary === "string"
      ? body.glossary
      : "";
  const rawTargets =
    Array.isArray(body.targets) && body.targets.length > 0 ? body.targets.map(String) : DEFAULT_TARGETS;
  const targets = Array.from(new Set(rawTargets.filter((code) => VALID_LANG_SET.has(code)))).slice(0, 11);
  if (targets.length === 0) {
    return NextResponse.json({ error: "No valid target languages provided." }, { status: 400 });
  }

  const translateModel = process.env.SARVAM_TRANSLATE_MODEL || "mayura:v1";
  const { protectedText, map } = protectGlossary(parts.inner, glossaryInput);
  const startedAt = Date.now();
  const results: DubMatrixRow[] = new Array(targets.length);
  let cursor = 0;

  async function worker() {
    while (cursor < targets.length) {
      const idx = cursor++;
      const lang = targets[idx];
      const label = INDIC_LANGUAGES.find((l) => l.code === lang)?.label ?? lang;
      const speaker = lang === "en-IN" ? "simran_en_customer" : "ratan_hi_latenight_warm";
      const t0 = Date.now();

      try {
        const innerTranslated =
          lang === sourceLang
            ? parts.inner
            : restoreGlossary(
                await translateInner({
                  apiKey: apiKey!,
                  model: translateModel,
                  mode: register,
                  input: protectedText,
                  sourceLang,
                  targetLang: lang,
                }),
                map
              );

        const wrapped = rewrapOuterTag(parts, innerTranslated);
        const lint = lintExpressiveBeat(wrapped);
        const safeText = lint.valid ? lint.sanitized : wrapped;

        const synth = await synthesizeWithRetry({
          apiKey: apiKey!,
          text: safeText,
          languageCode: lang,
          speaker,
          pace: 1.0,
        });

        const wav = inspectWavBuffer(synth.audioBuffer);
        const fit = evaluateWindowFit(wav.durationMs, gapMs);

        results[idx] = {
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
          lockedTerms: lang === sourceLang ? 0 : map.length,
        };
      } catch (err) {
        results[idx] = {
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
          error: sanitizeErrorMessage(err),
        };
      }
    }
  }

  await Promise.all([worker(), worker()]);

  const providedBaseline = Number(body.baselineMs) > 0 ? Number(body.baselineMs) : 0;
  const baseline =
    results.find((r) => r.languageCode === sourceLang && r.durationMs > 0)?.durationMs ?? providedBaseline;
  for (const row of results) {
    if (baseline > 0 && row.durationMs > 0) {
      row.expansionPct = Number((((row.durationMs - baseline) / baseline) * 100).toFixed(1));
    } else {
      row.expansionPct = null;
    }
  }

  return NextResponse.json({
    gapMs,
    sourceLanguageCode: sourceLang,
    register,
    lockedTerms: map.length,
    totalLatencyMs: Date.now() - startedAt,
    rows: results,
  });
}
