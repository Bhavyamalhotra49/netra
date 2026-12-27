declare module "../audio/wavClock.mjs" {
  export interface WavMetadata {
    durationMs: number;
    sampleRate: number;
    bitsPerSample: number;
    channels: number;
    dataBytes: number;
    byteRate: number;
  }

  export interface WindowFitResult {
    fits: boolean;
    durationMs: number;
    windowMs: number;
    marginMs: number;
    recommendedPace: number;
  }

  export function inspectWavBuffer(buffer: Buffer | Uint8Array): WavMetadata;
  export function evaluateWindowFit(durationMs: number, windowMs: number): WindowFitResult;
}

declare module "../audio/gapFinder.mjs" {
  export interface WordTiming {
    text: string;
    start: number;
    end: number;
  }
  export interface SilenceGap {
    startMs: number;
    endMs: number;
    durationMs: number;
    kind: "opening" | "pause" | "trailing";
  }
  export interface GapAnalysis {
    openingGapMs: number;
    actorStartMs: number;
    recommendedGapMs: number;
    gaps: SilenceGap[];
  }
  export interface RecallScore {
    percent: number;
    matched: number;
    total: number;
    missed: string[];
  }
  export function findSilenceGaps(words?: WordTiming[], clipDurationMs?: number, minGapMs?: number): GapAnalysis;
  export function scoreTranscriptRecall(expectedText: string, heardText: string): RecallScore;
}

declare module "../audio/srtGapExtractor.mjs" {
  export interface SubtitleCue {
    startMs: number;
    endMs: number;
    text: string;
  }
  export interface SilenceWindow {
    index: number;
    startMs: number;
    endMs: number;
    rawGapMs: number;
    usableGapMs: number;
    prevDialogue: string;
    nextDialogue: string;
  }
  export function parseSubtitleCues(rawText: string): SubtitleCue[];
  export function extractSilenceWindows(
    rawText: string,
    minGapMs?: number,
    guardMs?: number
  ): { cues: SubtitleCue[]; windows: SilenceWindow[] };
}

declare module "../compiler/preflightLinter.mjs" {
  export interface LintResult {
    valid: boolean;
    sanitized: string;
    issues: string[];
    charCount?: number;
  }
  export function lintExpressiveBeat(rawText: string): LintResult;
}

declare module "../sarvam/ttsClient.mjs" {
  export interface SynthesizeInput {
    apiKey: string | undefined;
    text: string;
    languageCode: string;
    speaker: string;
    pace?: number;
  }
  export interface SynthesizeOutput {
    audioBuffer: Buffer;
    latencyMs: number;
    requestId: string | null;
    warnings: string[];
  }
  export function synthesizeExpressiveBeat(input: SynthesizeInput): Promise<SynthesizeOutput>;
}

declare module "../audio/broadcastCore.mjs" {
  export interface GlossaryEntry { token: string; term: string; }
  export function parseGlossaryTerms(raw: string | string[]): string[];
  export function protectGlossary(text: string, terms: string | string[]): { protectedText: string; map: GlossaryEntry[] };
  export function restoreGlossary(text: string, map: GlossaryEntry[]): string;
  export function formatSmpte(ms: number, fps?: 24 | 25 | 23.976): string;
}
declare module "@/audio/broadcastCore.mjs" {
  export interface GlossaryEntry { token: string; term: string; }
  export function parseGlossaryTerms(raw: string | string[]): string[];
  export function protectGlossary(text: string, terms: string | string[]): { protectedText: string; map: GlossaryEntry[] };
  export function restoreGlossary(text: string, map: GlossaryEntry[]): string;
  export function formatSmpte(ms: number, fps?: 24 | 25 | 23.976): string;
}

declare module "@/audio/cbfcConform.mjs" {
  export function applyCbfcCutToGap(currentGapMs: number, trimMs?: number, minGapMs?: number): {
    previousGapMs: number;
    nextGapMs: number;
    actualTrimMs: number;
  };
  export function rippleReelAfterCut<T extends { startMs?: number; gapMs: number }>(
    cues: T[],
    cutAtMs: number,
    cutDurationMs: number
  ): { updated: T[]; affectedCount: number };
}

declare module "@/audio/ttmlExport.mjs" {
  export function buildImscTtml(opts: {
    cues: { startMs: number; durationMs: number; text: string; isSongLock?: boolean }[];
    languageCode?: string;
    fps?: 24 | 25 | 23.976;
    title?: string;
  }): string;
}
