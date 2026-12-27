export type IndicLangCode =
  | "hi-IN" | "en-IN" | "bn-IN" | "gu-IN" | "kn-IN"
  | "ml-IN" | "mr-IN" | "od-IN" | "pa-IN" | "ta-IN" | "te-IN";

export const INDIC_LANGUAGES: { code: IndicLangCode; label: string }[] = [
  { code: "hi-IN", label: "Hindi (hi-IN)" },
  { code: "en-IN", label: "English (en-IN)" },
  { code: "bn-IN", label: "Bengali (bn-IN)" },
  { code: "ta-IN", label: "Tamil (ta-IN)" },
  { code: "te-IN", label: "Telugu (te-IN)" },
  { code: "mr-IN", label: "Marathi (mr-IN)" },
  { code: "kn-IN", label: "Kannada (kn-IN)" },
  { code: "ml-IN", label: "Malayalam (ml-IN)" },
  { code: "gu-IN", label: "Gujarati (gu-IN)" },
  { code: "pa-IN", label: "Punjabi (pa-IN)" },
  { code: "od-IN", label: "Odia (od-IN)" },
];

export const VALID_LANG_SET = new Set<string>(INDIC_LANGUAGES.map((l) => l.code));

export interface MarkupParts {
  openTag: string;
  closeTag: string;
  soundCues: string[];
  inner: string;
}

const OUTER_TAG_RE = /^<([a-z]+)>([\s\S]*?)<\/\1>$/i;
const SOUND_CUE_RE = new RegExp("\\[(SIGH|LAUGH|GASP|YAWN|COUGH|CHUCKLE)\\]", "g");

export function splitOuterTag(raw: string): MarkupParts {
  const trimmed = raw.trim();
  const match = trimmed.match(OUTER_TAG_RE);
  let openTag = "";
  let closeTag = "";
  let body = trimmed;

  if (match) {
    openTag = `<${match[1].toLowerCase()}>`;
    closeTag = `</${match[1].toLowerCase()}>`;
    body = match[2];
  }

  const soundCues: string[] = [];
  const inner = body
    .replace(SOUND_CUE_RE, (token) => {
      soundCues.push(token);
      return " ";
    })
    .replace(/\s+/g, " ")
    .trim();

  return { openTag, closeTag, soundCues, inner };
}

export function rewrapOuterTag(parts: MarkupParts, newInner: string): string {
  const cleaned = newInner.replace(/\s+/g, " ").trim();
  const withCues = parts.soundCues.length ? `${cleaned} ${parts.soundCues.join(" ")}` : cleaned;
  return `${parts.openTag}${withCues}${parts.closeTag}`;
}

export function stripReasoningAndQuotes(raw: string): string {
  return raw
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/\x60{3}[\s\S]*?\x60{3}/g, "")
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
    .replace(/\r?\n+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function computeTargetChars(
  innerLength: number,
  gapMs: number,
  measuredMs: number,
  headroom = 0.88
): number {
  if (measuredMs > gapMs && gapMs > 0) {
    return Math.max(16, Math.floor((innerLength / measuredMs) * gapMs * headroom));
  }
  return Math.max(16, Math.floor(innerLength * 0.72));
}
