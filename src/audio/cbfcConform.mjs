export function applyCbfcCutToGap(currentGapMs, trimMs = 1500, minGapMs = 2000) {
  const nextGap = Math.max(minGapMs, Math.round((Number(currentGapMs) || 6000) - Math.max(0, Number(trimMs) || 0)));
  return {
    previousGapMs: Number(currentGapMs) || 6000,
    nextGapMs: nextGap,
    actualTrimMs: Math.max(0, (Number(currentGapMs) || 6000) - nextGap),
  };
}

export function rippleReelAfterCut(cues, cutAtMs, cutDurationMs) {
  const cut = Math.max(0, Number(cutDurationMs) || 0);
  const at = Math.max(0, Number(cutAtMs) || 0);
  let affectedCount = 0;

  const updated = (Array.isArray(cues) ? cues : []).map((cue) => {
    const start = Number(cue.startMs) || 0;
    const end = start + (Number(cue.gapMs) || 0);

    // Cut lands inside this cue's silence window -> shrinks available gap
    if (at >= start && at < end) {
      const nextGap = Math.max(2000, (Number(cue.gapMs) || 0) - cut);
      affectedCount++;
      return { ...cue, gapMs: nextGap };
    }
    // Cut lands before this cue -> ripples downstream SMPTE start time earlier
    if (at < start) {
      affectedCount++;
      return { ...cue, startMs: Math.max(0, start - cut) };
    }
    return cue;
  });

  return { updated, affectedCount };
}
