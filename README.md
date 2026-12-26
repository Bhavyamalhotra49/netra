# sarvam-indic-core

Small zero-dependency Node.js helper for checking Indic TTS audio length against a target time window without FFmpeg.

Reads the RIFF/WAV header directly, checks expressive markup before sending a request, and logs `request_id` and `warnings` from Sarvam's TTS API.

## Files

- `src/audio/wavClock.mjs`: parses RIFF/WAV `fmt` and `data` chunks (handles odd-byte padding) to get duration in ms, then checks whether it fits inside a target window.
- `src/compiler/preflightLinter.mjs`: strips stray Markdown, checks allowed inline tags, blocks closed sound tags like `[/LAUGH]`, and enforces the 500-char limit.
- `src/sarvam/ttsClient.mjs`: stateless `POST https://api.sarvam.ai/text-to-speech` wrapper with a 90s `AbortController` timeout.
- `src/sarvamClient.mjs`: earlier v2 client, to be merged into `src/sarvam/`.
- `scripts/verify-checkpoint2.mjs`: runs one live Hindi request and checks measured duration against a 6000 ms budget.
- `tests/core.test.mjs`: unit tests using `node:test`.

## Usage

Requires Node 20+.

```bash
npm test
```

For the live check:

```bash
cp .env.example .env.local
# add SARVAM_API_KEY in .env.local
npm run verify
```

Sample output from a local run (audio saved to gitignored `out/`):

```text
Engine : Sarvam's latest TTS model (env-configured)
Lint   : PASS (98/500 chars)
Window : 6000 ms target budget

HTTP Status : 200 OK (1262 ms)
Request ID  : 20261226_ec91b06c-••••
Warnings    : []
PCM Format  : 22050 Hz · 16-bit · 1ch
WAV Clock   : 8400 ms / 6000 ms (OVERFLOW · Auto-pace 1.35x)
Saved Audio : out/checkpoint2-hi.wav (370484 bytes)
```

## Env vars

- `SARVAM_API_KEY` (required): sent as the `api-subscription-key` header.
- `SARVAM_BETA_TTS_MODEL` (optional): model override set in `.env.local`.

`.env.local` and generated audio (`out/`, `*.wav`, `*.mp3`) are gitignored. If you play synthesized output to users where it could sound like a real speaker, disclose that it is AI-generated.

## Notes

Independent project built for the Sarvam Year-End Hackathon, not affiliated with Sarvam AI. MIT licensed.
