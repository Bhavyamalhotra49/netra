export type ViewMode = "master" | "blindfold" | "sdh" | "theater";
export type FrameRate = 24 | 25 | 23.976;
export type TranslationRegister = "formal" | "modern-colloquial";

export interface CueScene {
  id: string;
  index: string;
  title: string;
  slugline: string;
  timeOfDay: string;
  languageCode: "hi-IN" | "en-IN";
  defaultSpeaker: string;
  gapMs: number;
  startMs?: number;
  isSongLock?: boolean;
  adText: string;
  tightAdText: string;
  actorName: string;
  actorCaption: string;
  ambienceLabel: string;
  hasLocalAudio: boolean;
}

export type ReelCueStatus = "idle" | "compiling" | "locked" | "overrun" | "song-protected" | "error";

export interface ReelCueState {
  status: ReelCueStatus;
  text: string;
  durationMs: number;
  deltaMs: number;
  passes?: number;
  audioBase64?: string;
  error?: string;
}

export interface DiagnosticProbeRow {
  id: string;
  label: string;
  tag: string;
  status: "pass" | "blocked-preflight" | "error";
  durationMs: number;
  stretchPct: number | null;
  latencyMs: number;
  warnings: string[];
  note: string;
}

export interface SpeakerPreset {
  id: string;
  label: string;
  languageCode: "hi-IN" | "en-IN";
  tone: string;
}

export interface WavHeaderInfo {
  durationMs: number;
  sampleRate: number;
  bitsPerSample: number;
  channels: number;
  byteSize: number;
}

export interface SynthesisTelemetry {
  latencyMs: number | null;
  requestId: string | null;
  warnings: string[];
  source: "cache" | "live" | "none";
}

export interface SaarasCheck {
  percent: number;
  matched: number;
  total: number;
  heard: string;
  latencyMs: number;
  requestId: string | null;
}

export interface AutoFitPass {
  pass: number;
  text: string;
  chars: number;
  targetChars: number;
  durationMs: number;
  deltaMs: number;
  fits: boolean;
  llmLatencyMs: number;
  ttsLatencyMs: number;
  requestId: string | null;
}

export interface AutoFitTrace {
  beforeMs: number;
  afterMs: number;
  converged: boolean;
  passes: AutoFitPass[];
  totalLatencyMs: number;
}

export interface DubMatrixRow {
  languageCode: string;
  label: string;
  speaker: string;
  text: string;
  durationMs: number;
  deltaMs: number;
  fits: boolean;
  latencyMs: number;
  requestId: string | null;
  audioBase64: string;
  expansionPct?: number | null;
  lockedTerms?: number;
  autoFitted?: boolean;
  error?: string;
}

export interface ClientLintState {
  valid: boolean;
  charCount: number;
  issues: string[];
  hasNonSpeechCue: boolean;
  isMixedCase: boolean;
}
