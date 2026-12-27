import { NextRequest, NextResponse } from "next/server";
import { lintExpressiveBeat } from "../../../compiler/preflightLinter.mjs";
import { stripReasoningAndQuotes } from "@/lib/sarvam/markup";
import { sanitizeErrorMessage } from "@/lib/sarvam/safeError";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface GapInput {
  id: string;
  gapMs: number;
  prevDialogue?: string;
  nextDialogue?: string;
}

export async function POST(request: NextRequest) {
  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "API key is not configured." }, { status: 503 });
  }

  let body: { languageCode?: unknown; gaps?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const languageCode = body.languageCode === "en-IN" ? "en-IN" : "hi-IN";
  const gaps = (Array.isArray(body.gaps) ? body.gaps : []).slice(0, 8) as GapInput[];
  if (!gaps.length) {
    return NextResponse.json({ error: "No silence gaps provided." }, { status: 400 });
  }

  const model = process.env.SARVAM_CHAT_MODEL || "sarvam-105b-conversations";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);

  try {
    const res = await fetch("https://api.sarvam.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": apiKey,
      },
      body: JSON.stringify({
        model,
        temperature: 0.3,
        max_tokens: 500,
        messages: [
          {
            role: "system",
            content:
              "You write concise MIB-2026 film audio descriptions for silence gaps between dialogue. " +
              "Return ONLY a JSON array of objects with { id, adText }. Each adText must be <= 180 chars, " +
              "use the requested language, and wrap in <whisper>...</whisper> when appropriate.",
          },
          {
            role: "user",
            content: JSON.stringify({ languageCode, gaps }),
          },
        ],
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`Draft service HTTP ${res.status}`);
    }

    const parsed = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const rawContent = stripReasoningAndQuotes(parsed.choices?.[0]?.message?.content ?? "");
    const jsonMatch = rawContent.match(/\[[\s\S]*\]/);
    const drafts = jsonMatch ? (JSON.parse(jsonMatch[0]) as { id?: string; adText?: string }[]) : [];

    const map = new Map<string, string>();
    for (const d of drafts) {
      if (!d?.id || !d?.adText) continue;
      const lint = lintExpressiveBeat(d.adText);
      map.set(d.id, lint.valid ? lint.sanitized : d.adText);
    }

    return NextResponse.json({
      drafts: gaps.map((g) => ({
        id: g.id,
        adText: map.get(g.id) ?? null,
      })),
    });
  } catch (err) {
    return NextResponse.json(
      { error: sanitizeErrorMessage(err, "Reel draft failed.") },
      { status: 502 }
    );
  } finally {
    clearTimeout(timer);
  }
}
