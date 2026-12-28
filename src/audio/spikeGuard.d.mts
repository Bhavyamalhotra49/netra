export interface DurationAnomalyInput {
  charCount: number;
  openTag?: string;
  durationMs: number;
  gapMs: number;
  minCps?: number;
}

export interface DurationAnomalyResult {
  isTailSpike: boolean;
  effectiveCps: number;
  overheadMs: number;
  thresholdCps: number;
}

export interface JitterRiskResult {
  tier: "overflow" | "high" | "medium" | "low";
  marginMs: number;
}

export function getProsodyOverheadMs(openTag?: string): number;
export function assessDurationAnomaly(input: DurationAnomalyInput): DurationAnomalyResult;
export function classifyJitterRisk(durationMs: number, gapMs: number): JitterRiskResult;
