export function findSilenceGaps(words = [], clipDurationMs = 0, minGapMs = 1200) {
  const valid = (Array.isArray(words) ? words : [])
    .filter((w) => w && Number.isFinite(Number(w.start)) && Number.isFinite(Number(w.end)))
    .map((w) => ({
      text: String(w.text ?? "").trim(),
      startMs: Math.max(0, Math.round(Number(w.start) * 1000)),
      endMs: Math.max(0, Math.round(Number(w.end) * 1000)),
    }))
    .sort((a, b) => a.startMs - b.startMs);

  if (valid.length === 0) {
    const fallback = clipDurationMs > 0 ? clipDurationMs : 4000;
    return {
      openingGapMs: fallback,
      actorStartMs: fallback,
      recommendedGapMs: Math.min(12000, Math.max(2000, fallback)),
      gaps: [{ startMs: 0, endMs: fallback, durationMs: fallback, kind: "opening" }],
    };
  }

  const gaps = [];
  const openingGapMs = valid[0].startMs;
  if (openingGapMs >= minGapMs) {
    gaps.push({ startMs: 0, endMs: openingGapMs, durationMs: openingGapMs, kind: "opening" });
  }

  for (let i = 0; i < valid.length - 1; i++) {
    const dur = valid[i + 1].startMs - valid[i].endMs;
    if (dur >= minGapMs) {
      gaps.push({
        startMs: valid[i].endMs,
        endMs: valid[i + 1].startMs,
        durationMs: dur,
        kind: "pause",
      });
    }
  }

  const lastEnd = valid[valid.length - 1].endMs;
  if (clipDurationMs > lastEnd + minGapMs) {
    gaps.push({
      startMs: lastEnd,
      endMs: clipDurationMs,
      durationMs: clipDurationMs - lastEnd,
      kind: "trailing",
    });
  }

  const longest = gaps.reduce((best, g) => (!best || g.durationMs > best.durationMs ? g : best), null);
  const rawTarget = openingGapMs >= 1500 ? openingGapMs : longest ? longest.durationMs : 3000;
  const recommendedGapMs = Math.min(12000, Math.max(2000, Math.round(rawTarget / 250) * 250));

  return {
    openingGapMs,
    actorStartMs: openingGapMs,
    recommendedGapMs,
    gaps,
  };
}

function tokenize(text) {
  return String(text ?? "")
    .replace(/<\/?[a-z]+>/gi, " ")
    .replace(/\[[A-Z_]+\]/g, " ")
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
}

export function scoreTranscriptRecall(expectedText, heardText) {
  const expected = tokenize(expectedText);
  const heardSet = new Set(tokenize(heardText));
  if (expected.length === 0) {
    return { percent: 0, matched: 0, total: 0, missed: [] };
  }
  const missed = [];
  let matched = 0;
  for (const tok of expected) {
    if (heardSet.has(tok)) matched++;
    else missed.push(tok);
  }
  return {
    percent: Math.round((matched / expected.length) * 100),
    matched,
    total: expected.length,
    missed: missed.slice(0, 8),
  };
}
