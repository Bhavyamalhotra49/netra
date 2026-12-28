import { NextRequest, NextResponse } from "next/server";
import { findSilenceGaps, scoreTranscriptRecall } from "../../../audio/gapFinder.mjs";
import { sanitizeErrorMessage } from "@/lib/sarvam/safeError";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 4 * 1024 * 1024;

export async function POST(request: NextRequest) {
  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "API key is not configured on this server." }, { status: 503 });
  }

  let incoming: FormData;
  try {
    incoming = await request.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart/form-data upload." }, { status: 400 });
  }

  const file = incoming.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "Attach a non-empty audio file." }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "Audio clip must be under 4 MB (max 30s WAV/MP3)." }, { status: 413 });
  }

  const languageCode = incoming.get("languageCode");
  const expectedText = incoming.get("expectedText");
  const clipDurationMs = Number(incoming.get("clipDurationMs")) || 0;
  const model = process.env.SARVAM_STT_MODEL || "saaras:v4";

  const outbound = new FormData();
  const mime = file.type || "audio/wav";
  const bytes = await file.arrayBuffer();
  outbound.append("file", new Blob([bytes], { type: mime }), file.name || "clip.wav");
  outbound.append("model", model);
  outbound.append("mode", "transcribe");
  outbound.append("timestamp_granularity", "word");
  if (typeof languageCode === "string" && languageCode && languageCode !== "auto") {
    outbound.append("language_code", languageCode);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45_000);
  const startedAt = Date.now();

  try {
    const res = await fetch("https://api.sarvam.ai/speech-to-text", {
      method: "POST",
      headers: { "api-subscription-key": apiKey },
      body: outbound,
      signal: controller.signal,
    });

    const latencyMs = Date.now() - startedAt;
    const raw = await res.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: `Speech analysis returned HTTP ${res.status} (non-JSON).` }, { status: 502 });
    }

    if (!res.ok) {
      const detail =
        typeof parsed.error === "object" && parsed.error !== null && "message" in parsed.error
          ? String((parsed.error as { message?: unknown }).message)
          : typeof parsed.message === "string"
            ? parsed.message
            : raw.slice(0, 180);
      return NextResponse.json(
        { error: sanitizeErrorMessage(`Speech analysis HTTP ${res.status}: ${detail}`, "Speech analysis failed.") },
        { status: 502 }
      );
    }

    const transcript = typeof parsed.transcript === "string" ? parsed.transcript.trim() : "";
    const detectedLang = typeof parsed.language_code === "string" ? parsed.language_code : null;
    const words = Array.isArray(parsed.words) ? parsed.words : [];
    const requestId =
      typeof parsed.request_id === "string"
        ? parsed.request_id
        : res.headers.get("x-request-id") ?? null;

    const analysis = findSilenceGaps(words, clipDurationMs);
    const recall =
      typeof expectedText === "string" && expectedText.trim()
        ? scoreTranscriptRecall(expectedText, transcript)
        : null;

    return NextResponse.json({
      transcript,
      languageCode: detectedLang,
      words,
      analysis,
      recall,
      latencyMs,
      requestId,
    });
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return NextResponse.json(
      {
        error: isAbort
          ? "Speech analysis timed out after 45s."
          : sanitizeErrorMessage(err, "Speech analysis failed."),
      },
      { status: 502 }
    );
  } finally {
    clearTimeout(timer);
  }
}
