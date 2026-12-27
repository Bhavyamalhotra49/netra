
function sanitizeTtsError(status, latencyMs, rawText) {
  if (status === 429 || /rate[_\s-]?limit|too many/i.test(rawText)) {
    return "Rate limit reached (" + latencyMs + "ms) — retrying shortly.";
  }
  return "TTS service HTTP " + status + " (" + latencyMs + "ms).";
}
const TTS_ENDPOINT = "https://api.sarvam.ai/text-to-speech";
const DEFAULT_TIMEOUT_MS = 90_000;

export async function synthesizeExpressiveBeat({
  apiKey,
  model = process.env.SARVAM_BETA_TTS_MODEL || "bulbul:v4-flash",
  text,
  languageCode,
  speaker,
  pace = 1.0,
  pitch = 0.0,
  loudness = 1.0,
  sampleRate = 22050,
  codec = "wav",
  timeoutMs = DEFAULT_TIMEOUT_MS,
}) {
  if (!apiKey) throw new Error("Missing SARVAM_API_KEY");
  if (!speaker) throw new Error("Explicit speaker ID is required");

  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(TTS_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": apiKey,
      },
      body: JSON.stringify({
        text,
        language_code: languageCode,
        model,
        speaker,
        pace,
        pitch,
        loudness,
        speech_sample_rate: sampleRate,
        output_audio_codec: codec,
      }),
      signal: controller.signal,
    });

    const latencyMs = Date.now() - startedAt;
    const payload = await response.json();

    if (!response.ok) {
      throw new Error(sanitizeTtsError(response.status, latencyMs, String(rawText || "")));
    }

    const base64Audio = payload.audios?.[0];
    if (!base64Audio) {
      throw new Error("Sarvam TTS returned 200 OK without audio payload");
    }

    return {
      audioBuffer: Buffer.from(base64Audio, "base64"),
      latencyMs,
      requestId: payload.request_id ?? null,
      warnings: payload.warnings ?? [],
    };
  } finally {
    clearTimeout(timer);
  }
}
