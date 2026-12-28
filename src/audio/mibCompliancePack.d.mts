export interface MibCueInput {
  id?: string;
  title?: string;
  languageCode?: string;
  gapMs: number;
  durationMs: number;
  adText: string;
  pace?: number;
  ambienceLabel?: string;
  actorName?: string;
  actorCaption?: string;
  dialogueMs?: number;
  requestId?: string | null;
}

export function formatVttTime(ms: number): string;
export function formatSmpteTimecode(ms: number, fps?: number): string;
export function stripMarkupForCaption(raw?: string): string;
export function estimateFilmEconomics(opts: {
  cueChars: number;
  languageCount?: number;
  featureCueMultiplier?: number;
  retryFactor?: number;
}): {
  rateBasis: string;
  languageCount: number;
  singleBeatInr: number;
  featureCharsPerLang: number;
  featureBaseOneLangInr: number;
  featureAllLangsInr: number;
  featureWithRetriesAllLangsInr: number;
  manualAllLangsInr: number;
  savingsPct: number;
};
export function generateMibSdhVtt(cues: MibCueInput[]): string;
export function buildMibConformanceReport(opts: {
  title?: string;
  cutVersion?: string;
  fps?: number;
  cbfcTrimAppliedMs?: number;
  languagesTested?: number;
  cues: MibCueInput[];
}): Record<string, unknown>;
