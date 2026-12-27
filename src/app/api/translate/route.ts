import { NextRequest, NextResponse } from "next/server";
import { protectGlossary, restoreGlossary } from "../../../audio/broadcastCore.mjs";
import { rewrapOuterTag, splitOuterTag, VALID_LANG_SET } from "@/lib/sarvam/markup";
import { sanitizeErrorMessage } from "@/lib/sarvam/safeError";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "API key is not configured." }, { status: 503 });
  }

  let body: {
    text?: unknown;
    sourceLanguageCode?: unknown;
    targetLanguageCode?: unknown;
    register?: unknown;
    glossary?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parts = splitOuterTag(typeof body.text === "string" ? body.text.trim() : "");
  if (!parts.inner) {
    return NextResponse.json({ error: "No spoken text to translate." }, { status: 400 });
  }

  const sourceLang = typeof body.sourceLanguageCode === "string" ? body.sourceLanguageCode : "hi-IN";
  const targetLang = typeof body.targetLanguageCode === "string" ? body.targetLanguageCode : "en-IN";
  if (!VALID_LANG_SET.has(sourceLang) || !VALID_LANG_SET.has(targetLang)) {
    return NextResponse.json({ error: "Unsupported language code." }, { status: 400 });
  }

  const mode = body.register === "modern-colloquial" ? "modern-colloquial" : "formal";
  const glossaryTerms = Array.isArray(body.glossary)
    ? body.glossary.map(String)
    : typeof body.glossary === "string"
      ? body.glossary
      : "";

  const { protectedText, map } = protectGlossary(parts.inner, glossaryTerms);
  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);

  try {
    const res = await fetch("https://api.sarvam.ai/translate", {
      method: "POST",
      headers: { "Content-Type": "application/json", "api-subscription-key": apiKey },
      body: JSON.stringify({
        input: protectedText,
        source_language_code: sourceLang,
        target_language_code: targetLang,
        model: process.env.SARVAM_TRANSLATE_MODEL || "mayura:v1",
        mode,
      }),
      signal: controller.signal,
    });
    const latencyMs = Date.now() - startedAt;
    const parsed = JSON.parse(await res.text()) as Record<string, unknown>;
    if (!res.ok) throw new Error(`Translation HTTP ${res.status}`);

    const rawTranslated = typeof parsed.translated_text === "string" ? parsed.translated_text.trim() : "";
    if (!rawTranslated) throw new Error("Empty translation returned.");

    const restored = restoreGlossary(rawTranslated, map);
    return NextResponse.json({
      translatedText: rewrapOuterTag(parts, restored),
      sourceLanguageCode: sourceLang,
      targetLanguageCode: targetLang,
      register: mode,
      lockedTerms: map.length,
      latencyMs,
      requestId: typeof parsed.request_id === "string" ? parsed.request_id : null,
    });
  } catch (err) {
    return NextResponse.json(
      { error: sanitizeErrorMessage(err, "Translation failed.") },
      { status: 502 }
    );
  } finally {
    clearTimeout(timer);
  }
}
