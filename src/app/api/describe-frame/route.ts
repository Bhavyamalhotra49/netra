import { NextRequest, NextResponse } from "next/server";
import { lintExpressiveBeat } from "../../../compiler/preflightLinter.mjs";
import { stripReasoningAndQuotes } from "@/lib/sarvam/markup";
import { sanitizeErrorMessage } from "@/lib/sarvam/safeError";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function callVisionModel(opts: {
  apiKey: string;
  model: string;
  imageDataUrl: string;
  languageCode: "hi-IN" | "en-IN";
  gapMs: number;
  tone: string;
}): Promise<{ text: string; latencyMs: number }> {
  const startedAt = Date.now();
  const maxWords = Math.max(7, Math.min(24, Math.round((opts.gapMs / 1000) * 2.6)));
  const langLabel = opts.languageCode === "hi-IN" ? "formal cinematic Hindi (Devanagari script)" : "concise Indian English";

  const payload: Record<string, unknown> = {
    model: opts.model,
    temperature: 0.35,
    max_tokens: 180,
    messages: [
      {
        role: "system",
        content:
          "You are a professional Indian film Audio Description (MIB-2026) writer for blind and low-vision viewers. " +
          "Describe ONLY what is visually happening in the frame objectively, in present tense, without spoilers or meta commentary. " +
          "Return ONLY the single spoken description line — no quotes, no prefixes, no markdown.",
      },
      {
        role: "user",
        content: [
          {
            type: "text",
            text: `Write one audio description beat in ${langLabel} that fits inside a ${(opts.gapMs / 1000).toFixed(1)}s silence gap (max ${maxWords} words).`,
          },
          {
            type: "image_url",
            image_url: { url: opts.imageDataUrl },
          },
        ],
      },
    ],
  };

  if (opts.model === "qwen38-27b") {
    payload.reasoning_effort = "none";
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);
  try {
    const res = await fetch("https://api.sarvam.ai/v2/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": opts.apiKey,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Vision HTTP ${res.status}`);
    }
    const parsed = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const raw = stripReasoningAndQuotes(parsed.choices?.[0]?.message?.content ?? "");
    const singleLine = raw.replace(/\s+/g, " ").trim();
    if (!singleLine) throw new Error("Empty visual description returned.");
    return { text: singleLine, latencyMs: Date.now() - startedAt };
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(request: NextRequest) {
  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "API key is not configured." }, { status: 503 });
  }

  let body: { imageDataUrl?: unknown; languageCode?: unknown; gapMs?: unknown; tone?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const imageDataUrl = typeof body.imageDataUrl === "string" ? body.imageDataUrl.trim() : "";
  if (!/^data:image\/(jpeg|jpg|png|webp);base64,[a-z0-9+/=]+$/i.test(imageDataUrl)) {
    return NextResponse.json({ error: "Provide a valid inline base64 frame image." }, { status: 400 });
  }
  if (imageDataUrl.length > 750_000) {
    return NextResponse.json({ error: "Frame image too large — compress under 500 KB." }, { status: 413 });
  }

  const languageCode: "hi-IN" | "en-IN" = body.languageCode === "en-IN" ? "en-IN" : "hi-IN";
  const gapMs = Math.min(15000, Math.max(2000, Number(body.gapMs) || 4500));
  const tone = typeof body.tone === "string" && /^(whisper|sad|fear|happy)$/.test(body.tone) ? body.tone : "whisper";

  const models = Array.from(
    new Set([process.env.SARVAM_VISION_MODEL, "gemma4", "qwen38-27b"].filter(Boolean) as string[])
  );

  let lastErr: unknown;
  for (const model of models) {
    try {
      const result = await callVisionModel({ apiKey, model, imageDataUrl, languageCode, gapMs, tone });
      const wrapped = `<${tone}>${result.text.replace(/<\/?[a-z]+>/gi, "").trim()}</${tone}>`;
      const lint = lintExpressiveBeat(wrapped);
      return NextResponse.json({
        adText: lint.valid ? lint.sanitized : wrapped,
        latencyMs: result.latencyMs,
      });
    } catch (err) {
      lastErr = err;
    }
  }

  return NextResponse.json(
    { error: sanitizeErrorMessage(lastErr, "Could not describe video frame — enable vision model on your API key.") },
    { status: 502 }
  );
}
