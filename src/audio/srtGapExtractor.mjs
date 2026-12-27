function parseTimestampMs(raw) {
  const clean = String(raw || "").trim().replace(",", ".");
  const parts = clean.split(":").map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return null;
  if (parts.length === 3) {
    return Math.round((parts[0] * 3600 + parts[1] * 60 + parts[2]) * 1000);
  }
  if (parts.length === 2) {
    return Math.round((parts[0] * 60 + parts[1]) * 1000);
  }
  return null;
}

export function parseSubtitleCues(rawText) {
  const blocks = String(rawText || "")
    .replace(/\r\n/g, "\n")
    .replace(/^WEBVTT[^\n]*\n+/i, "")
    .trim()
    .split(/\n{2,}/);

  const cues = [];
  for (const block of blocks) {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    const timeIdx = lines.findIndex((l) => l.includes("-->"));
    if (timeIdx === -1) continue;

    const [startRaw, endRaw] = lines[timeIdx].split("-->").map((s) => s.trim().split(/\s+/)[0]);
    const startMs = parseTimestampMs(startRaw);
    const endMs = parseTimestampMs(endRaw);
    if (startMs === null || endMs === null || endMs <= startMs) continue;

    const text = lines.slice(timeIdx + 1).join(" ").replace(/<[^>]+>/g, "").trim();
    cues.push({ startMs, endMs, text });
  }

  return cues.sort((a, b) => a.startMs - b.startMs);
}

export function extractSilenceWindows(rawText, minGapMs = 2000, guardMs = 250) {
  const cues = parseSubtitleCues(rawText);
  const windows = [];

  if (cues.length === 0) return { cues, windows };

  // Opening silence before first spoken line
  if (cues[0].startMs >= minGapMs) {
    const usableMs = Math.max(1000, cues[0].startMs - guardMs);
    windows.push({
      index: 1,
      startMs: 0,
      endMs: cues[0].startMs,
      rawGapMs: cues[0].startMs,
      usableGapMs: usableMs,
      prevDialogue: "",
      nextDialogue: cues[0].text,
    });
  }

  // Silence gaps between consecutive actor lines
  for (let i = 0; i < cues.length - 1; i++) {
    const rawGapMs = cues[i + 1].startMs - cues[i].endMs;
    if (rawGapMs >= minGapMs) {
      const usableMs = Math.max(1000, rawGapMs - guardMs * 2);
      windows.push({
        index: windows.length + 1,
        startMs: cues[i].endMs + guardMs,
        endMs: cues[i + 1].startMs - guardMs,
        rawGapMs,
        usableGapMs: usableMs,
        prevDialogue: cues[i].text,
        nextDialogue: cues[i + 1].text,
      });
    }
  }

  return { cues, windows };
}
