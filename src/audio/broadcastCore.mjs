export function parseGlossaryTerms(raw) {
  if (Array.isArray(raw)) {
    return Array.from(
      new Set(raw.map((s) => String(s || "").trim()).filter((s) => s.length >= 2))
    ).slice(0, 24);
  }
  return Array.from(
    new Set(
      String(raw || "")
        .split(/[,;\n]+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 2)
    )
  ).slice(0, 24);
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function protectGlossary(text, terms) {
  const cleanTerms = parseGlossaryTerms(terms).sort((a, b) => b.length - a.length);
  let protectedText = String(text || "");
  const map = [];

  for (const term of cleanTerms) {
    const re = new RegExp(escapeRegExp(term), "gi");
    if (re.test(protectedText)) {
      const token = `QZX${map.length}Q`;
      protectedText = protectedText.replace(re, token);
      map.push({ token, term });
    }
  }

  return { protectedText, map };
}

export function restoreGlossary(text, map) {
  let out = String(text || "");
  for (const entry of map || []) {
    const spaced = entry.token.split("").join("\\s*");
    const re = new RegExp(spaced, "gi");
    out = out.replace(re, entry.term);
  }
  return out;
}

export function formatSmpte(ms, fps = 24) {
  const clamped = Math.max(0, Number(ms) || 0);
  const nominalFps = fps === 25 ? 25 : 24;
  const totalSeconds = Math.floor(clamped / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const remMs = clamped % 1000;
  const frames = Math.min(nominalFps - 1, Math.floor((remMs / 1000) * nominalFps));
  return [hours, minutes, seconds, frames].map((n) => String(n).padStart(2, "0")).join(":");
}
