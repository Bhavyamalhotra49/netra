import { NextRequest, NextResponse } from "next/server";
import { lintExpressiveBeat } from "../../../compiler/preflightLinter.mjs";
import {
  computeTargetChars,
  rewrapOuterTag,
  splitOuterTag,
  stripReasoningAndQuotes,
} from "@/lib/sarvam/markup";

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
    gapMs?: unknown;
    measuredMs?: unknown;
    languageCode?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const rawText = typeof body.text === "string" ? body.text : "";
  const parts = splitOuterTag(rawText);
  if (!parts.inner) {
    return NextResponse.json({ error: "No spoken text to tighten." }, { status: 400 });
  }

  const gapMs = Math.min(30000, Math.max(1000, Number(body.gapMs) || 6000));
  const measuredMs = Math.max(0, Number(body.measuredMs) || 0);
  const languageCode = typeof body.languageCode === "string" ? body.languageCode : "hi-IN";
  const targetChars = computeTargetChars(parts.inner.length, gapMs, measuredMs);
  const model = process.env.SARVAM_CHAT_MODEL || "sarvam-105b-conversations";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  const startedAt = Date.now();

  try {
    const res = await fetch("https://api.sarvam.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": apiKey,
      },
      body: JSON.stringify({
        model,
        temperature: 0.25,
        max_tokens: 180,
        messages: [
          {
            role: "system",
            content:
              "You tighten film audio description lines so they fit inside a short dialogue silence gap at natural 1.0x speaking speed. " +
              "Keep the exact same language and script. Preserve the key visual action and mood. Cut filler words and long pauses. " +
              "Output only the single tightened spoken line with no quotes, tags, markdown, or explanation.",
          },
          {
            role: "user",
            content:
              `Language: ${languageCode}\n` +
              `Max length: ${targetChars} characters (currently ${parts.inner.length})\n` +
              `Original: ${parts.inner}`,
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
      return NextResponse.json(
        { error: `Sarvam chat returned HTTP ${res.status} (non-JSON).` },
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
        { error: `Sarvam chat HTTP ${res.status}: ${detail}` },
        { status: 502 }
      );
    }

    const choices = Array.isArray(parsed.choices) ? parsed.choices : [];
    const first = choices[0] as { message?: { content?: unknown } } | undefined;
    const rawContent = typeof first?.message?.content === "string" ? first.message.content : "";
    const cleanedInner = stripReasoningAndQuotes(rawContent);
    if (!cleanedInner) {
      return NextResponse.json({ error: "Chat model returned an empty rewrite." }, { status: 502 });
    }

    const wrapped = rewrapOuterTag(parts, cleanedInner);
    const lint = lintExpressiveBeat(wrapped);
    const requestId =
      typeof parsed.request_id === "string"
        ? parsed.request_id
        : typeof parsed.id === "string"
          ? parsed.id
          : res.headers.get("x-request-id") ?? null;

    return NextResponse.json({
      tightenedText: lint.valid ? lint.sanitized : wrapped,
      originalChars: parts.inner.length,
      newChars: cleanedInner.length,
      targetChars,
      latencyMs,
      requestId,
      lint,
    });
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return NextResponse.json(
      { error: isAbort ? "Tighten request timed out after 30s." : err instanceof Error ? err.message : "Tighten failed." },
      { status: 502 }
    );
  } finally {
    clearTimeout(timer);
  }
}
