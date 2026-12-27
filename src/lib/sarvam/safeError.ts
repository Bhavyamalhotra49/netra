export function sanitizeErrorMessage(input: unknown, fallback = "Request failed — please retry."): string {
  const raw = input instanceof Error ? input.message : String(input ?? "");
  if (!raw.trim()) return fallback;

  if (/429|rate[_\s-]?limit|too many/i.test(raw)) {
    return "API busy (rate limit) — retry in a few seconds.";
  }
  if (/401|403|unauthori|invalid.*key/i.test(raw)) {
    return "API authentication failed — check SARVAM_API_KEY.";
  }
  if (/abort|timed out|timeout/i.test(raw)) {
    return "Request timed out — please retry.";
  }

  const cleaned = raw
    .replace(/\{[\s\S]*\}/g, "")
    .replace(/model\s*=\s*['"][^'"]+['"]/gi, "TTS model")
    .replace(/\b(bulbul|saaras|mayura|sarvam)[a-z0-9:._-]*/gi, "Sarvam engine")
    .replace(/\s+/g, " ")
    .replace(/[:\-–\s]+$/, "")
    .trim();

  return cleaned ? cleaned.slice(0, 120) : fallback;
}
