import { extractCuePrefix, stripMarkup } from "@/lib/wavPeaks";
import type { ClientLintState, CueScene, SynthesisTelemetry, WavHeaderInfo } from "@/types/studio";

function pad(n: number, len = 2): string {
  return String(Math.floor(Math.max(0, n))).padStart(len, "0");
}

function fmtSubTime(ms: number, sep: "," | "."): string {
  const safe = Math.max(0, Math.round(ms));
  const hrs = Math.floor(safe / 3_600_000);
  const mins = Math.floor((safe % 3_600_000) / 60_000);
  const secs = Math.floor((safe % 60_000) / 1000);
  const rem = safe % 1000;
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}${sep}${pad(rem, 3)}`;
}

interface ExportInput {
  scene: CueScene;
  adText: string;
  languageCode: string;
  speaker: string;
  pace: number;
  gapMs: number;
  wavInfo: WavHeaderInfo | null;
  actorDurationMs: number;
  lint: ClientLintState;
  telemetry: SynthesisTelemetry;
}

export function buildSrt(input: ExportInput): string {
  const adEnd = input.wavInfo?.durationMs || input.gapMs;
  const actorEnd = input.gapMs + (input.actorDurationMs || 2200);
  const cuePrefix = extractCuePrefix(input.adText);
  const cleanAd = stripMarkup(input.adText) || "(empty cue)";

  const lines = [
    "1",
    `${fmtSubTime(0, ",")} --> ${fmtSubTime(adEnd, ",")}`,
    `<i>${cuePrefix}</i> ${cleanAd}`,
    "",
    "2",
    `${fmtSubTime(input.gapMs, ",")} --> ${fmtSubTime(actorEnd, ",")}`,
    `<i>[${input.scene.actorName}]</i> ${input.scene.actorCaption}`,
    "",
  ];
  return lines.join("\n");
}

export function buildVtt(input: ExportInput): string {
  const adEnd = input.wavInfo?.durationMs || input.gapMs;
  const actorEnd = input.gapMs + (input.actorDurationMs || 2200);
  const cuePrefix = extractCuePrefix(input.adText);
  const cleanAd = stripMarkup(input.adText) || "(empty cue)";

  const header = [
    "WEBVTT",
    `NOTE scene=${input.scene.id} lang=${input.languageCode} gap_ms=${input.gapMs} ad_ms=${adEnd}`,
    "",
  ];
  const body = [
    `00:00:00.000 --> ${fmtSubTime(adEnd, ".")}`,
    `<i>${cuePrefix}</i> ${cleanAd}`,
    "",
    `${fmtSubTime(input.gapMs, ".")} --> ${fmtSubTime(actorEnd, ".")}`,
    `<i>[${input.scene.actorName}]</i> ${input.scene.actorCaption}`,
    "",
  ];
  return [...header, ...body].join("\n");
}

export function buildComplianceReceipt(input: ExportInput): string {
  const measuredMs = input.wavInfo?.durationMs ?? null;
  const deltaMs = measuredMs !== null ? input.gapMs - measuredMs : null;
  const status = measuredMs === null ? "PENDING_AUDIO" : deltaMs !== null && deltaMs >= 0 ? "PASS" : "COLLISION";

  return JSON.stringify(
    {
      schema: "netra.mib2026.receipt.v1",
      generatedAt: new Date().toISOString(),
      reference: "MIB Accessibility Guidelines (06 Feb 2026) · CBFC Cinema Mandate",
      scene: {
        id: input.scene.id,
        slugline: input.scene.slugline,
        languageCode: input.languageCode,
        speaker: input.speaker,
        pace: input.pace,
      },
      timing: {
        gapBudgetMs: input.gapMs,
        adMeasuredMs: measuredMs,
        deltaMs,
        actorDurationMs: input.actorDurationMs || null,
        status,
        method: "riff-wav-header",
      },
      pcm: input.wavInfo
        ? {
            sampleRateHz: input.wavInfo.sampleRate,
            bitsPerSample: input.wavInfo.bitsPerSample,
            channels: input.wavInfo.channels,
            bytes: input.wavInfo.byteSize,
          }
        : null,
      checks: {
        gapFit: status === "PASS" ? true : status === "COLLISION" ? false : null,
        nonSpeechCuePresent: input.lint.hasNonSpeechCue,
        mixedCaseCaption: input.lint.isMixedCase,
        preflightValid: input.lint.valid,
        issues: input.lint.issues,
      },
      synthesis: {
        provider: "Sarvam AI (latest TTS model, env-configured)",
        source: input.telemetry.source,
        latencyMs: input.telemetry.latencyMs,
        requestId: input.telemetry.requestId,
        warnings: input.telemetry.warnings,
      },
      disclosure: "Audio description stem is AI-generated.",
    },
    null,
    2
  );
}

export function downloadTextFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildReelSrt(
  cues: { startMs: number; durationMs: number; text: string }[]
): string {
  const fmt = (ms: number) => {
    const clamped = Math.max(0, Math.round(ms));
    const h = Math.floor(clamped / 3600000);
    const m = Math.floor((clamped % 3600000) / 60000);
    const s = Math.floor((clamped % 60000) / 1000);
    const rem = clamped % 1000;
    return [h, m, s].map((v) => String(v).padStart(2, "0")).join(":") + "," + String(rem).padStart(3, "0");
  };
  return cues
    .map((c, idx) => {
      const clean = c.text.replace(/<\/?[a-z]+>/gi, "").replace(/\s+/g, " ").trim();
      return (idx + 1) + "\n" + fmt(c.startMs) + " --> " + fmt(c.startMs + Math.max(500, c.durationMs)) + "\n" + clean + "\n";
    })
    .join("\n");
}
