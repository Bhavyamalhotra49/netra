import { NextRequest, NextResponse } from "next/server";
import { INDIC_LANGUAGES, rewrapOuterTag, splitOuterTag } from "@/lib/sarvam/markup";
import { sanitizeErrorMessage } from "@/lib/sarvam/safeError";
import { lintExpressiveBeat } from "../../../compiler/preflightLinter.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SUPPORTED = new Set<string>(INDIC_LANGUAGES.map((l) => l.code));

async function postSarvam(url: string, apiKey: string, payload: Record<string, unknown>, timeoutMs: number) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const t0 = Date.now();
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "api-subscription-key": apiKey },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const raw = await res.text();
    let parsed: Record<string, unknown> = {};
    try { parsed = JSON.parse(raw) as Record<string, unknown>; } catch { throw new Error(`HTTP ${res.status} (non-JSON)`); }
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${raw.slice(0, 140)}`);
    return { parsed, latencyMs: Date.now() - t0 };
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(request: NextRequest) {
  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "API key is not configured." }, { status: 503 });

  let body: { text?: unknown; expectedLanguageCode?: unknown; forceTransliterate?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }); }

  const rawText = typeof body.text === "string" ? body.text : "";
  const parts = splitOuterTag(rawText);
  if (!parts.inner) return NextResponse.json({ error: "Enter narration text first." }, { status: 400 });

  const expectedLang = typeof body.expectedLanguageCode === "string" && SUPPORTED.has(body.expectedLanguageCode)
    ? body.expectedLanguageCode
    : "hi-IN";

  try {
    const lid = await postSarvam("https://api.sarvam.ai/text-lid", apiKey, { input: parts.inner }, 15_000);
    const detectedLang = typeof lid.parsed.language_code === "string" ? lid.parsed.language_code : null;
    const scriptCode = typeof lid.parsed.script_code === "string" ? lid.parsed.script_code : null;
    const lidRequestId = typeof lid.parsed.request_id === "string" ? lid.parsed.request_id : null;
    const isLatin = scriptCode === "Latn" || /^[A-Za-z0-9\s.,!?;:'"()\-…]+$/.test(parts.inner);

    const shouldTransliterate =
      isLatin && (Boolean(body.forceTransliterate) || expectedLang !== "en-IN" || (Boolean(detectedLang) && detectedLang !== "en-IN" && SUPPORTED.has(String(detectedLang))));

    if (shouldTransliterate) {
      const targetLang = detectedLang && detectedLang !== "en-IN" && SUPPORTED.has(detectedLang)
        ? detectedLang
        : expectedLang !== "en-IN" ? expectedLang : "hi-IN";

      const tr = await postSarvam(
        "https://api.sarvam.ai/transliterate",
        apiKey,
        { input: parts.inner, source_language_code: "en-IN", target_language_code: targetLang },
        18_000
      );
      const out = typeof tr.parsed.transliterated_text === "string" ? tr.parsed.transliterated_text.trim() : "";
      if (!out) throw new Error("Empty transliteration returned.");
      const wrapped = rewrapOuterTag(parts, out);
      const lint = lintExpressiveBeat(wrapped);
      return NextResponse.json({
        action: "transliterated",
        detectedLanguageCode: detectedLang,
        detectedScriptCode: scriptCode,
        targetLanguageCode: targetLang,
        fixedText: lint.valid ? lint.sanitized : wrapped,
        lidRequestId,
        transliterateRequestId: typeof tr.parsed.request_id === "string" ? tr.parsed.request_id : null,
        latencyMs: lid.latencyMs + tr.latencyMs,
      });
    }

    if (detectedLang && SUPPORTED.has(detectedLang) && detectedLang !== expectedLang) {
      return NextResponse.json({
        action: "language-mismatch",
        detectedLanguageCode: detectedLang,
        detectedScriptCode: scriptCode,
        targetLanguageCode: detectedLang,
        fixedText: rawText,
        lidRequestId,
        latencyMs: lid.latencyMs,
      });
    }

    return NextResponse.json({
      action: "clean",
      detectedLanguageCode: detectedLang ?? expectedLang,
      detectedScriptCode: scriptCode,
      targetLanguageCode: expectedLang,
      fixedText: rawText,
      lidRequestId,
      latencyMs: lid.latencyMs,
    });
  } catch (err) {
    return NextResponse.json({ error: sanitizeErrorMessage(err, "Script firewall check failed.") }, { status: 502 });
  }
}
