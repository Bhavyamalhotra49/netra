import { NextRequest, NextResponse } from "next/server";
import { lintExpressiveBeat } from "../../../compiler/preflightLinter.mjs";
import { VALID_LANG_SET, rewrapOuterTag, splitOuterTag } from "@/lib/sarvam/markup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "SARVAM_API_KEY is not configured on this server." },
      { status: 503 }
    );
  }

  let body: {
    text?: unknown;
    sourceLanguageCode?: unknown;
    targetLanguageCode?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const rawText = typeof body.text === "string" ? body.text : "";
  const sourceLanguageCode = typeof body.sourceLanguageCode === "string" ? body.sourceLanguageCode : "";
  const targetLanguageCode = typeof body.targetLanguageCode === "string" ? body.targetLanguageCode : "";

  if (!VALID_LANG_SET.has(sourceLanguageCode) || !VALID_LANG_SET.has(targetLanguageCode)) {
    return NextResponse.json({ error: "Unsupported language code." }, { status: 400 });
  }
  if (sourceLanguageCode === targetLanguageCode) {
    return NextResponse.json({ error: "Choose a different target language." }, { status: 400 });
  }

  const parts = splitOuterTag(rawText);
  if (!parts.inner) {
    return NextResponse.json({ error: "No spoken text to translate." }, { status: 400 });
  }

  const model = process.env.SARVAM_TRANSLATE_MODEL || "mayura:v1";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  const startedAt = Date.now();

  try {
    const res = await fetch("https://api.sarvam.ai/translate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": apiKey,
      },
      body: JSON.stringify({
        input: parts.inner,
        source_language_code: sourceLanguageCode,
        target_language_code: targetLanguageCode,
        mode: "modern-colloquial",
        model,
        enable_preprocessing: true,
      }),
      signal: controller.signal,
    });

    const latencyMs = Date.now() - startedAt;
    const rawBody = await res.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      return NextResponse.json(
        { error: `Sarvam translate returned HTTP ${res.status} (non-JSON).` },
        { status: 502 }
      );
    }

    if (!res.ok) {
      const detail =
        typeof parsed.error === "object" && parsed.error !== null && "message" in parsed.error
          ? String((parsed.error as { message?: unknown }).message)
          : typeof parsed.message === "string"
            ? parsed.message
            : rawBody.slice(0, 180);
      return NextResponse.json(
        { error: `Sarvam translate HTTP ${res.status}: ${detail}` },
        { status: 502 }
      );
    }

    const translatedInner = typeof parsed.translated_text === "string" ? parsed.translated_text.trim() : "";
    if (!translatedInner) {
      return NextResponse.json({ error: "Translate API returned empty text." }, { status: 502 });
    }

    const wrapped = rewrapOuterTag(parts, translatedInner);
    const lint = lintExpressiveBeat(wrapped);
    const requestId =
      typeof parsed.request_id === "string"
        ? parsed.request_id
        : res.headers.get("x-request-id") ?? null;

    return NextResponse.json({
      translatedText: lint.valid ? lint.sanitized : wrapped,
      sourceLanguageCode,
      targetLanguageCode,
      latencyMs,
      requestId,
      lint,
    });
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return NextResponse.json(
      { error: isAbort ? "Translate request timed out after 30s." : err instanceof Error ? err.message : "Translate failed." },
      { status: 502 }
    );
  } finally {
    clearTimeout(timer);
  }
}
