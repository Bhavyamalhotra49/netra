# sarvam-indic-core — Engineering & Embargo Guardrails

## 1. STRICT EMBARGO LOCK (NON-NEGOTIABLE)
- NEVER write the unreleased TTS model's literal ID or preview URL in any source file, test, README, UI string, or git commit.
- Always load it from `process.env.SARVAM_BETA_TTS_MODEL` (fallback: `"bulbul:v4-flash"`).
- Refer to it publicly strictly as `"Sarvam's latest TTS model"`.
- Never commit `.env.local` or print `SARVAM_API_KEY`.

## 2. VERIFIED SARVAM REST ENDPOINTS (`api-subscription-key`)
- TTS: `POST https://api.sarvam.ai/text-to-speech` (`language_code`, `model`, `speaker`, `text`, `output_audio_codec`, timeout `90_000` ms)
- STT (`saaras:v4`): `POST https://api.sarvam.ai/speech-to-text` (`timestamp_granularity="word"`, `keyterms`)
- LLM: `POST https://api.sarvam.ai/v2/chat/completions` (`sarvam-105b`, `sarvam-105b-conversations`)
- Decisions (`sarvam-prism`): `POST https://api.sarvam.ai/v2/systemone`
- Translation (`mayura:v1`): `POST https://api.sarvam.ai/translate`
- Document AI Extract: `POST https://api.sarvam.ai/doc-ai/v1/job/extract`
- Dictate: `POST https://api.sarvam.ai/v2/dictate/clip`
