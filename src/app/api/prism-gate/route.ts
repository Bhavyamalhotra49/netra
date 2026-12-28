import { NextRequest, NextResponse } from "next/server";
import { splitOuterTag } from "@/lib/sarvam/markup";
import { sanitizeErrorMessage } from "@/lib/sarvam/safeError";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface PrismResponse {
  answers?: {
    objective_ad?: { noul?: number };
    tone_fit?: { choice?: string; confidence?: number; probabilities?: Record<string, number> };
    readiness?: { score?: number; confidence?: number; probabilities?: Record<string, number> };
  };
  usage?: { input_tokens?: number; output_tokens?: number };
}

export async function POST(request: NextRequest) {
  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "API key is not configured." }, { status: 503 });

  let body: { text?: unknown; languageCode?: unknown; sceneContext?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }); }

  const rawText = typeof body.text === "string" ? body.text : "";
  const parts = splitOuterTag(rawText);
  if (!parts.inner) return NextResponse.json({ error: "Enter narration text first." }, { status: 400 });

  const languageCode = typeof body.languageCode === "string" && body.languageCode.trim() ? body.languageCode.trim() : "hi-IN";
  const currentTag = parts.openTag.replace(/[<>]/g, "").toLowerCase() || "neutral";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  const startedAt = Date.now();

  try {
    const res = await fetch("https://api.sarvam.ai/v2/systemone", {
      method: "POST",
      headers: { "Content-Type": "application/json", "api-subscription-key": apiKey },
      body: JSON.stringify({
        model: "sarvam-prism",
        state: {
          languageCode,
          currentProsodyTag: currentTag,
          adLine: parts.inner,
          sceneContext: typeof body.sceneContext === "string" ? body.sceneContext : "Indian feature film audio description beat",
        },
        questions: {
          objective_ad: {
            type: "noul",
            instructions: "Does this film Audio Description follow MIB-2026 objectivity rules (describes only visible action/setting without spoilers, mind-reading, or personal opinion)?",
          },
          tone_fit: {
            type: "choice",
            instructions: "Which expressive vocal tag best fits this audio description beat?",
            criteria: {
              whisper: "Quiet suspense, midnight, stealth, or tense corridor",
              sad: "Grief, loss, or somber reflection",
              fear: "Immediate danger or panic",
              neutral: "Matter-of-fact transition or everyday action",
            },
          },
          readiness: {
            type: "score",
            instructions: "Rate broadcast readiness for Indian OTT/DCP audio description.",
            criteria: ["reject", "director_review", "minor_polish", "broadcast_ready"],
          },
        },
      }),
      signal: controller.signal,
    });

    const raw = await res.text();
    let parsed: PrismResponse = {};
    try { parsed = JSON.parse(raw) as PrismResponse; } catch { throw new Error(`Prism HTTP ${res.status} (non-JSON)`); }
    if (!res.ok) throw new Error(`Prism HTTP ${res.status}: ${raw.slice(0, 140)}`);

    const objectiveProb = Number(parsed.answers?.objective_ad?.noul ?? 0);
    const recommendedTone = String(parsed.answers?.tone_fit?.choice ?? "neutral");
    const toneConfidence = Number(parsed.answers?.tone_fit?.confidence ?? 0);
    const toneProb = Number(parsed.answers?.tone_fit?.probabilities?.[recommendedTone] ?? toneConfidence);
    const readinessScore = Number(parsed.answers?.readiness?.score ?? 0);
    const autoApprove = objectiveProb >= 0.85 && readinessScore >= 2.2;

    return NextResponse.json({
      decision: autoApprove ? "AUTO_APPROVE" : "DIRECTOR_REVIEW",
      objectiveProb: Number(objectiveProb.toFixed(4)),
      recommendedTone,
      toneProb: Number(toneProb.toFixed(4)),
      readinessScore: Number(readinessScore.toFixed(2)),
      currentTag,
      tagMatches: currentTag === recommendedTone,
      inputTokens: parsed.usage?.input_tokens ?? 0,
      outputTokens: parsed.usage?.output_tokens ?? 0,
      latencyMs: Date.now() - startedAt,
    });
  } catch (err) {
    return NextResponse.json({ error: sanitizeErrorMessage(err, "Prism editorial check failed.") }, { status: 502 });
  } finally {
    clearTimeout(timer);
  }
}
