import type { ViewMode } from "@/types/studio";

function softLimit(sample: number): number {
  const abs = Math.abs(sample);
  if (abs <= 0.94) return sample;
  const limited = 0.94 + 0.06 * Math.tanh((abs - 0.94) / 0.06);
  return sample < 0 ? -limited : limited;
}

export function measureAudioLoudness(samples: Float32Array): {
  peakDbfs: number;
  approxLufs: number;
} {
  let peak = 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = Math.abs(samples[i]);
    if (v > peak) peak = v;
    sumSq += samples[i] * samples[i];
  }
  const rms = Math.sqrt(sumSq / Math.max(1, samples.length));
  const peakDbfs = peak > 1e-6 ? Number((20 * Math.log10(peak)).toFixed(1)) : -60;
  const approxLufs = rms > 1e-6 ? Number((20 * Math.log10(rms) - 0.691).toFixed(1)) : -60;
  return { peakDbfs, approxLufs };
}

function encodeMonoWav(buffer: AudioBuffer): Blob {
  const sampleRate = buffer.sampleRate;
  const samples = buffer.getChannelData(0);
  const dataBytes = samples.length * 2;
  const out = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(out);
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, softLimit(samples[i])));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }
  return new Blob([out], { type: "audio/wav" });
}

export async function renderMixdownWav(opts: {
  adBuffer: AudioBuffer | null;
  actorBuffer: AudioBuffer | null;
  actorOffsetMs: number;
  mode: ViewMode;
  autoDuck?: boolean;
  targetSampleRate?: number;
}): Promise<{
  blob: Blob;
  durationMs: number;
  sampleRate: number;
  peakDbfs: number;
  approxLufs: number;
}> {
  const {
    adBuffer,
    actorBuffer,
    actorOffsetMs,
    mode,
    autoDuck = true,
    targetSampleRate = 48000,
  } = opts;
  if (!adBuffer && !actorBuffer) {
    throw new Error("Load or synthesize at least one audio track first.");
  }

  const totalSec =
    Math.max(
      adBuffer ? adBuffer.duration : 0,
      actorBuffer ? actorOffsetMs / 1000 + actorBuffer.duration : 0,
      0.5
    ) + 0.12;

  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;

  const offline = new OfflineCtx(1, Math.ceil(totalSec * targetSampleRate), targetSampleRate);

  if (adBuffer) {
    const src = offline.createBufferSource();
    src.buffer = adBuffer;
    const gain = offline.createGain();
    gain.gain.value = 0.96;
    src.connect(gain).connect(offline.destination);
    src.start(0);
  }

  if (actorBuffer) {
    const src = offline.createBufferSource();
    src.buffer = actorBuffer;
    const gain = offline.createGain();
    const baseGain = mode === "theater" ? 0.54 : 0.94;
    const duckGain = baseGain * 0.355; // -9 dB broadcast AD ducking curve
    const actorStartSec = Math.max(0, actorOffsetMs / 1000);

    if (autoDuck && adBuffer && actorStartSec < adBuffer.duration) {
      const releaseStart = Math.max(actorStartSec, adBuffer.duration);
      gain.gain.setValueAtTime(duckGain, 0);
      gain.gain.setValueAtTime(duckGain, releaseStart);
      gain.gain.linearRampToValueAtTime(baseGain, releaseStart + 0.16);
    } else {
      gain.gain.value = baseGain;
    }

    src.connect(gain).connect(offline.destination);
    src.start(actorStartSec);
  }

  const rendered = await offline.startRendering();
  const loudness = measureAudioLoudness(rendered.getChannelData(0));
  return {
    blob: encodeMonoWav(rendered),
    durationMs: Math.round(rendered.duration * 1000),
    sampleRate: rendered.sampleRate,
    peakDbfs: loudness.peakDbfs,
    approxLufs: loudness.approxLufs,
  };
}

// Air-gapped local extraction: decodes MP4/WebM audio 100% in browser -> 16kHz mono WAV (0 video bytes uploaded)
export async function extractAudioWavFromMedia(
  file: File,
  ctx: AudioContext,
  maxSeconds = 30
): Promise<{
  wavBlob: Blob;
  audioBuffer: AudioBuffer;
  durationMs: number;
  trimmedTo30s: boolean;
}> {
  const ab = await file.arrayBuffer();
  const decoded = await ctx.decodeAudioData(ab.slice(0));
  const fullDurationMs = Math.round(decoded.duration * 1000);
  const trimmedTo30s = decoded.duration > maxSeconds;
  const renderSec = Math.min(decoded.duration, maxSeconds);
  const targetRate = 16000;

  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;

  const offline = new OfflineCtx(1, Math.max(1, Math.ceil(renderSec * targetRate)), targetRate);
  const src = offline.createBufferSource();
  src.buffer = decoded;
  src.connect(offline.destination);
  src.start(0, 0, renderSec);

  const mono16k = await offline.startRendering();
  return {
    wavBlob: encodeMonoWav(mono16k),
    audioBuffer: decoded,
    durationMs: fullDurationMs,
    trimmedTo30s,
  };
}

export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
