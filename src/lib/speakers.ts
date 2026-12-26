import type { SpeakerPreset } from "@/types/studio";

// Only verified live-tested or documented bulbul:v4-flash persona IDs.
// Regional 10-language roster expands when translation routes wire in.
export const VERIFIED_SPEAKERS: SpeakerPreset[] = [
  { id: "ratan_hi_latenight_warm", label: "ratan_hi_latenight_warm", languageCode: "hi-IN", tone: "warm, restrained" },
  { id: "simran_hi_latenight", label: "simran_hi_latenight", languageCode: "hi-IN", tone: "soft narrative" },
  { id: "ritu_hi_conversation", label: "ritu_hi_conversation", languageCode: "hi-IN", tone: "direct, sharp" },
  { id: "ishita_hi_devotional", label: "ishita_hi_devotional", languageCode: "hi-IN", tone: "calm cadence" },
  { id: "aparna_hi_customer", label: "aparna_hi_customer", languageCode: "hi-IN", tone: "clear neutral" },
  { id: "simran_en_customer", label: "simran_en_customer", languageCode: "en-IN", tone: "Indian English" },
  { id: "shubh_en_recovery", label: "shubh_en_recovery", languageCode: "en-IN", tone: "measured English" },
];

export const INLINE_TAGS = [
  { label: "<whisper>", kind: "wrap" as const, value: "whisper" },
  { label: "<sad>", kind: "wrap" as const, value: "sad" },
  { label: "<fear>", kind: "wrap" as const, value: "fear" },
  { label: "<happy>", kind: "wrap" as const, value: "happy" },
  { label: "[SIGH]", kind: "insert" as const, value: " [SIGH]" },
  { label: "[LAUGH]", kind: "insert" as const, value: " [LAUGH]" },
];
