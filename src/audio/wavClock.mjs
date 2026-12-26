/**
 * Deterministic binary RIFF/WAV header & duration analyzer.
 * Parses PCM metadata directly from raw buffers with zero FFmpeg dependency.
 */
export function inspectWavBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 44) {
    throw new Error("Invalid WAV buffer: fewer than 44 bytes");
  }
  if (buffer.toString("ascii", 0, 4) !== "RIFF" || buffer.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error("Invalid WAV buffer: missing RIFF/WAVE signature");
  }

  let offset = 12;
  let channels = 0;
  let sampleRate = 0;
  let byteRate = 0;
  let bitsPerSample = 0;
  let dataBytes = 0;

  while (offset + 8 <= buffer.length) {
    const chunkId = buffer.toString("ascii", offset, offset + 4);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    const bodyStart = offset + 8;

    if (chunkId === "fmt " && bodyStart + 16 <= buffer.length) {
      channels = buffer.readUInt16LE(bodyStart + 2);
      sampleRate = buffer.readUInt32LE(bodyStart + 4);
      byteRate = buffer.readUInt32LE(bodyStart + 8);
      bitsPerSample = buffer.readUInt16LE(bodyStart + 14);
    } else if (chunkId === "data") {
      dataBytes = chunkSize;
      break;
    }

    offset = bodyStart + chunkSize + (chunkSize % 2);
  }

  if (!byteRate || !dataBytes) {
    throw new Error("Malformed WAV: missing fmt byteRate or data subchunk");
  }

  return {
    channels,
    sampleRate,
    byteRate,
    bitsPerSample,
    dataBytes,
    durationMs: Math.round((dataBytes / byteRate) * 1000),
  };
}

export function evaluateWindowFit(durationMs, windowMs) {
  const deltaMs = windowMs - durationMs;
  return {
    fits: deltaMs >= 0,
    durationMs,
    windowMs,
    marginMs: deltaMs,
    recommendedPace: deltaMs >= 0 ? 1.0 : Number(Math.min(1.35, durationMs / windowMs).toFixed(2)),
  };
}
