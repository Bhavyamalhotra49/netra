# sarvam-indic-core (NETRA AD Console)

Browser-based audio description mastering console and zero-FFmpeg WAV duration engine built for India's MIB-2026 OTT and cinema accessibility workflows.

Expressive Indian speech synthesis doesn't follow fixed characters-per-second math—tags like `<whisper>` or `<sad>` stretch playback duration and cause narration to talk over actor dialogue. This project measures exact millisecond duration directly from the RIFF/WAV PCM header, catches collisions against the silence gap, tightens copy at natural `1.00x` pace, translates across 11 Indian languages while preserving markup, and exports `.srt`, `.vtt`, and compliance `.json` sidecars.

## What's Working

- **Dual-track mastering console (`src/components/`)**: 2.39:1 preview monitor with four monitoring modes (`Master`, `Blindfold`, `SDH Mute`, `Theater`), click-to-seek dual-track PCM timeline (`A2 · AD` vs protected `A1 · DIAL`), and 3 preloaded two-voice scenes under `public/demo/`.
- **Zero-FFmpeg WAV clock (`src/audio/wavClock.mjs`)**: Parses RIFF/WAV `fmt` and `data` subchunks (handling odd-byte padding) to get exact millisecond duration and compute gap delta.
- **Preflight linter (`src/compiler/preflightLinter.mjs`)**: Strips stray Markdown, validates inline emotion tags and sound cues, blocks malformed closing tags like `[/LAUGH]`, and enforces the 500-character cap before hitting the API.
- **Stateless Sarvam API routes (`src/app/api/`)**:
  - `POST /api/synthesize` — Sarvam's latest TTS model (env-configured) with 90s timeout, logging `latencyMs`, `request_id`, and `warnings`.
  - `POST /api/tighten` — Sarvam 105B copy-tightening to fit a dialogue silence gap without rushing pace.
  - `POST /api/translate` — Mayura v1 (`modern-colloquial`) across 11 Indian languages (`hi-IN`, `en-IN`, `bn-IN`, `ta-IN`, `te-IN`, `mr-IN`, `kn-IN`, `ml-IN`, `gu-IN`, `pa-IN`, `od-IN`) without breaking `<whisper>` / `[SIGH]` markup.
- **Sidecar exports (`src/lib/export.ts`)**: Client-side `.srt`, `.vtt`, and MIB-2026 compliance `.receipt.json` downloads.

## Expressive Tag Duration Audit

Measured via `npm run audit` (`n=1` per cell, `pace=1.0`, full logs in `benchmarks/PRELAUNCH_TTS_AUDIT.md` and `benchmarks/audit-results.json`):

| Case | Lang | Tag | WAV Duration | vs Neutral | Latency | Warnings |
| :--- | :--- | :--- | ---: | ---: | ---: | :--- |
| `hi-neutral` | hi-IN | `neutral` | 4480 ms | baseline | 756 ms | `[]` |
| `hi-whisper` | hi-IN | `<whisper>` | 4880 ms | +400 ms (+8.9%) | 745 ms | `[]` |
| `hi-sad` | hi-IN | `<sad>` | 5040 ms | +560 ms (+12.5%) | 694 ms | `[]` |
| `hi-fear` | hi-IN | `<fear>` | 4720 ms | +240 ms (+5.4%) | 715 ms | `[]` |
| `hi-sigh` | hi-IN | `[SIGH]` | 5040 ms | +560 ms (+12.5%) | 840 ms | `[]` |
| `en-neutral` | en-IN | `neutral` | 4240 ms | baseline | 594 ms | `[]` |
| `en-whisper` | en-IN | `<whisper>` | 5360 ms | +1120 ms (+26.4%) | 759 ms | `[]` |
| `neg-closed-cue` | hi-IN | `[/LAUGH]` | blocked locally | — | 0 ms | rejected pre-flight |

## Local Setup

Requires Node 20+.

```bash
npm install
cp .env.example .env.local
# add SARVAM_API_KEY in .env.local
npm run dev
```

Useful commands:

```bash
npm test          # unit tests for WAV header parsing, window fit, and linter
npm run typecheck # TypeScript check
npm run build     # production Next.js build
npm run stems     # regenerate static demo stems into public/demo/
npm run audit     # run the expressive tag duration audit
```

## Environment Variables

- `SARVAM_API_KEY` (required for live synthesis, tightening, and translation)
- `SARVAM_BETA_TTS_MODEL` (optional private model override for Sarvam's latest TTS model)
- `SARVAM_CHAT_MODEL` (optional; defaults to `sarvam-105b-conversations`)
- `SARVAM_TRANSLATE_MODEL` (optional; defaults to `mayura:v1`)

Preloaded audio stems in `public/demo/` play with zero API calls. Synthesized audio is AI-generated and is not stored on the server.

## License

MIT. Independent project built for the Sarvam Year-End Hackathon, not affiliated with Sarvam AI.
