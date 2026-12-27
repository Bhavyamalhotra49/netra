export type ViewMode = "master" | "blindfold" | "sdh" | "theater";

export interface CueScene {
  id: string;
  index: string;
  title: string;
  slugline: string;
  timeOfDay: string;
  languageCode: "hi-IN" | "en-IN";
  defaultSpeaker: string;
  gapMs: number;
  adText: string;
  tightAdText: string;
  actorName: string;
  actorCaption: string;
  ambienceLabel: string;
  hasLocalAudio: boolean;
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

export interface ClientLintState {
  valid: boolean;
  charCount: number;
  issues: string[];
  hasNonSpeechCue: boolean;
  isMixedCase: boolean;
}
