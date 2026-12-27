import type { ViewMode } from "@/types/studio";

function softLimit(sample: number): number {
  const abs = Math.abs(sample);
  if (abs <= 0.94) return sample;
  const limited = 0.94 + 0.06 * Math.tanh((abs - 0.94) / 0.06);
  return sample < 0 ? -limited : limited;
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
}): Promise<{ blob: Blob; durationMs: number; sampleRate: number }> {
  const { adBuffer, actorBuffer, actorOffsetMs, mode } = opts;
  if (!adBuffer && !actorBuffer) {
    throw new Error("Load or synthesize at least one audio track first.");
  }

  const sampleRate = adBuffer?.sampleRate ?? actorBuffer?.sampleRate ?? 22050;
  const totalSec = Math.max(
    adBuffer ? adBuffer.duration : 0,
    actorBuffer ? actorOffsetMs / 1000 + actorBuffer.duration : 0,
    0.5
  ) + 0.12;

  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;

  const offline = new OfflineCtx(1, Math.ceil(totalSec * sampleRate), sampleRate);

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
    gain.gain.value = mode === "theater" ? 0.54 : 0.94;
    src.connect(gain).connect(offline.destination);
    src.start(Math.max(0, actorOffsetMs / 1000));
  }

  const rendered = await offline.startRendering();
  return {
    blob: encodeMonoWav(rendered),
    durationMs: Math.round(rendered.duration * 1000),
    sampleRate: rendered.sampleRate,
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
