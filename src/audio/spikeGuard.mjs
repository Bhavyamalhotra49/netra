const HEAVY_PROSODY_TAG_RE = /^<(whisper|fear|sad|cry|slow)>$/i;

export function getProsodyOverheadMs(openTag = "") {
  return HEAVY_PROSODY_TAG_RE.test(String(openTag).trim()) ? 550 : 150;
}

/**
 * Flags implausible TTS duration tail spikes (e.g., 9440ms on a 79-char Hindi <whisper>
 * line that normally renders in 5280-6560ms) so autofit re-synthesizes once before
 * blaming and over-compressing the script.
 *
 * Across all 11 live Pan-India benchmark rows (pace=1.0), effective speaking rates
 * ranged 11.3 - 16.7 chars/sec after prosody overhead; the 9440ms outlier hit 8.89 cps.
 */
export function assessDurationAnomaly({
  charCount,
  openTag = "",
  durationMs,
  gapMs,
  minCps = 9.8,
}) {
  const chars = Math.max(0, Number(charCount) || 0);
  const measured = Math.max(0, Number(durationMs) || 0);
  const targetGap = Math.max(0, Number(gapMs) || 0);
  const overheadMs = getProsodyOverheadMs(openTag);
  const effectiveSec = Math.max(0.5, (measured - overheadMs) / 1000);
  const effectiveCps = Number((chars / effectiveSec).toFixed(2));
  const isTailSpike = chars >= 24 && measured > targetGap && effectiveCps < minCps;

  return {
    isTailSpike,
    effectiveCps,
    overheadMs,
    thresholdCps: minCps,
  };
}

export function classifyJitterRisk(durationMs, gapMs) {
  const marginMs = Math.round((Number(gapMs) || 0) - (Number(durationMs) || 0));
  if (marginMs < 0) return { tier: "overflow", marginMs };
  if (marginMs < 250) return { tier: "high", marginMs };
  if (marginMs < 600) return { tier: "medium", marginMs };
  return { tier: "low", marginMs };
}
