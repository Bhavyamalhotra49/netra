import { NextRequest, NextResponse } from "next/server";
import { evaluateWindowFit, inspectWavBuffer } from "../../../audio/wavClock.mjs";
import { lintExpressiveBeat } from "../../../compiler/preflightLinter.mjs";
import { synthesizeExpressiveBeat } from "../../../sarvam/ttsClient.mjs";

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
    speaker?: unknown;
    languageCode?: unknown;
    pace?: unknown;
    windowMs?: unknown;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const rawText = typeof body.text === "string" ? body.text : "";
  const lint = lintExpressiveBeat(rawText);
  if (!lint.valid) {
    return NextResponse.json(
      { error: lint.issues.join(" · "), issues: lint.issues },
      { status: 400 }
    );
  }

  const speaker = typeof body.speaker === "string" && body.speaker.trim()
    ? body.speaker.trim()
    : "ratan_hi_latenight_warm";
  const languageCode = typeof body.languageCode === "string" && body.languageCode.trim()
    ? body.languageCode.trim()
    : "hi-IN";
  const pace = Math.min(2.0, Math.max(0.5, Number(body.pace) || 1.0));
  const windowMs = Math.min(30000, Math.max(1000, Number(body.windowMs) || 6000));

  try {
    const result = await synthesizeExpressiveBeat({
      apiKey,
      text: lint.sanitized,
      languageCode,
      speaker,
      pace,
    });

    const wav = inspectWavBuffer(result.audioBuffer);
    const fit = evaluateWindowFit(wav.durationMs, windowMs);

    return NextResponse.json({
      audioBase64: result.audioBuffer.toString("base64"),
      bytes: result.audioBuffer.length,
      wav,
      fit,
      latencyMs: result.latencyMs,
      requestId: result.requestId ?? null,
      warnings: Array.isArray(result.warnings) ? result.warnings : [],
      languageCode,
      speaker,
      pace,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Synthesis failed.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
