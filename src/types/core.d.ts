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
    deltaMs: number;
    overflowMs: number;
    recommendedPace: number;
  }

  export function inspectWavBuffer(buffer: Buffer | Uint8Array): WavMetadata;
  export function evaluateWindowFit(durationMs: number, windowMs: number): WindowFitResult;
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
