const ALLOWED_EMOTIONS = new Set([
  "happy", "sad", "angry", "fear", "confused", "lust", "whisper", "shout",
]);
const ALLOWED_SOUNDS = new Set(["LAUGH", "CRY", "SIGH", "COUGH"]);
const MAX_BEAT_CHARS = 500;

/**
 * Deterministic pre-flight validator for expressive Indic speech beats.
 * Enforces character ceilings, strict tag allowlists, and strips stray markup.
 */
export function lintExpressiveBeat(rawText) {
  const issues = [];
  let text = String(rawText ?? "").trim();

  if (!text) {
    return { valid: false, sanitized: "", charCount: 0, issues: ["Empty beat text"] };
  }

  // Strip accidental Markdown emphasis that TTS would speak verbatim
  text = text.replace(/\*\*|__|`/g, "");

  // Reject closed sound tags like [/LAUGH]
  if (/\[\/[A-Z]+\]/.test(text)) {
    issues.push("Sound tags must never be closed (e.g., use [LAUGH], not [/LAUGH])");
  }

  // Validate [SOUND] tags
  for (const match of text.matchAll(/\[([A-Za-z0-9_]+)\]/g)) {
    if (!ALLOWED_SOUNDS.has(match[1])) {
      issues.push(`Unsupported sound tag: [${match[1]}]`);
    }
  }

  // Validate <emotion> and </emotion> tags
  for (const match of text.matchAll(/<\/?([A-Za-z0-9_]+)>/g)) {
    if (!ALLOWED_EMOTIONS.has(match[1])) {
      issues.push(`Unsupported markup or emotion tag: <${match[1]}>`);
    }
  }

  if (text.length > MAX_BEAT_CHARS) {
    issues.push(`Beat exceeds ${MAX_BEAT_CHARS}-char hard limit (${text.length} chars)`);
  }

  const spokenWords = text.replace(/<\/?[a-z]+>/gi, "").replace(/\[[A-Z]+\]/g, "").trim();
  if (!spokenWords) {
    issues.push("Beat contains only tags with no spoken text");
  }

  return {
    valid: issues.length === 0,
    sanitized: text,
    charCount: text.length,
    issues,
  };
}
