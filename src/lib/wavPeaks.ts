import type { ClientLintState, WavHeaderInfo } from "@/types/studio";

const ALLOWED_EMOTIONS = new Set(["whisper", "sad", "fear", "happy", "angry", "surprise", "calm", "excited"]);
const ALLOWED_CUES = new Set(["SIGH", "LAUGH", "GASP", "YAWN", "COUGH", "CHUCKLE"]);

export function formatTimecode(ms: number): string {
  const clamped = Math.max(0, ms);
  const totalSec = Math.floor(clamped / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const remMs = Math.floor(clamped % 1000);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(remMs).padStart(3, "0")}`;
}

export function stripMarkup(text: string): string {
  return text.replace(/<\/?[a-z]+>/gi, "").replace(/\[[A-Z_]+\]/g, "").replace(/\s+/g, " ").trim();
}

export function extractCuePrefix(text: string): string {
  if (/<whisper>/i.test(text)) return "[whispered]";
  if (/<fear>/i.test(text)) return "[tense]";
  if (/<sad>/i.test(text)) return "[softly]";
  if (/<happy>/i.test(text)) return "[warmly]";
  if (/\[SIGH\]/.test(text)) return "[sighs]";
  if (/\[LAUGH\]/.test(text)) return "[laughs lightly]";
  return "[audio description]";
}

export function lintBeatClient(rawText: string): ClientLintState {
  const issues: string[] = [];
  const charCount = rawText.length;
  if (charCount > 500) issues.push(`Exceeds 500-char ceiling (${charCount}/500)`);
  if (/[*_`#]{2,}/.test(rawText)) issues.push("Remove stray Markdown formatting");
  if (/\[\/[A-Z]+\]/.test(rawText)) issues.push("Sound cues like [LAUGH] must not use closing tags");

  const tagMatches = rawText.matchAll(/<\/?([a-z]+)>/gi);
  for (const m of tagMatches) {
    if (!ALLOWED_EMOTIONS.has(m[1].toLowerCase())) {
      issues.push(`Unsupported tag <${m[1]}>`);
    }
  }
  const cueMatches = rawText.matchAll(/\[([A-Z_]+)\]/g);
  for (const m of cueMatches) {
    if (!ALLOWED_CUES.has(m[1])) {
      issues.push(`Unsupported sound cue [${m[1]}]`);
    }
  }

  const spoken = stripMarkup(rawText);
  if (!spoken) issues.push("Add spoken text inside the cue");

  // MIB-2026 §3.2(vi): avoid all-uppercase/all-lowercase Latin captions
  const latinLetters = spoken.replace(/[^A-Za-z]/g, "");
  const isMixedCase =
    latinLetters.length < 4 ||
    (latinLetters !== latinLetters.toUpperCase() && latinLetters !== latinLetters.toLowerCase());

  const hasNonSpeechCue = /<(whisper|fear|sad|happy|calm|angry|excited|surprise)>/i.test(rawText) || /\[[A-Z]+\]/.test(rawText);

  return {
    valid: issues.length === 0,
    charCount,
    issues,
    hasNonSpeechCue,
    isMixedCase,
  };
}

export function parseWavHeader(buffer: ArrayBuffer): WavHeaderInfo | null {
  if (buffer.byteLength < 44) return null;
  const view = new DataView(buffer);
  const riff = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  const wave = String.fromCharCode(view.getUint8(8), view.getUint8(9), view.getUint8(10), view.getUint8(11));
  if (riff !== "RIFF" || wave !== "WAVE") return null;

  let offset = 12;
  let sampleRate = 22050;
  let bitsPerSample = 16;
  let channels = 1;
  let byteRate = 0;
  let dataBytes = 0;

  while (offset + 8 <= buffer.byteLength) {
    const id = String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3)
    );
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (id === "fmt " && body + 16 <= buffer.byteLength) {
      channels = view.getUint16(body + 2, true);
      sampleRate = view.getUint32(body + 4, true);
      byteRate = view.getUint32(body + 8, true);
      bitsPerSample = view.getUint16(body + 14, true);
    } else if (id === "data") {
      dataBytes = Math.min(size, Math.max(0, buffer.byteLength - body));
      break;
    }
    // RIFF chunks are word-aligned (odd sizes include 1 pad byte)
    offset = body + size + (size % 2);
  }

  const effectiveRate = byteRate || sampleRate * channels * (bitsPerSample / 8);
  const durationMs = effectiveRate > 0 ? Math.round((dataBytes / effectiveRate) * 1000) : 0;

  return { durationMs, sampleRate, bitsPerSample, channels, byteSize: buffer.byteLength };
}

export function extractPeaks(audioBuffer: AudioBuffer, bars: number): number[] {
  const data = audioBuffer.getChannelData(0);
  const step = Math.max(1, Math.floor(data.length / bars));
  const raw: number[] = [];
  let max = 0.001;

  for (let i = 0; i < bars; i++) {
    let peak = 0;
    const start = i * step;
    const end = Math.min(data.length, start + step);
    for (let j = start; j < end; j++) {
      const v = Math.abs(data[j]);
      if (v > peak) peak = v;
    }
    raw.push(peak);
    if (peak > max) max = peak;
  }

  return raw.map((v) => Math.max(0.05, v / max));
}

export function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}
