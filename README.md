# netra

Silence-locked Indic audio description mastering console and zero-FFmpeg WAV timing engine, built for India's MIB-2026 OTT and cinema accessibility workflows.

Live demo: https://netra-cyan.vercel.app/

## Why it exists

Expressive Indian speech synthesis doesn't follow fixed characters-per-second math. In our own measurement, adding `<whisper>` stretched an English line by `+1120 ms` (`+26.4%`) and `<sad>` / `[SIGH]` stretched Hindi by `+560 ms` (`+12.5%`). When narration has to sit inside a 4-second or 6-second silence gap between actors, naive timing guesses cause the narrator to talk over dialogue.

`netra` reads exact millisecond length directly from the RIFF/WAV header, flags collisions against the actor track, tightens the wording at natural `1.00x` speed instead of rushing playback, translates across 11 Indian languages while preserving markup, and checks word clarity round-trip through speech recognition.

## What's wired

- **Mastering console (`src/components/`)**: 2.39:1 monitor with 4 view modes (`Master`, `Blindfold`, `SDH Mute`, `Theater`), click-to-seek dual-track Web Audio timeline (`A2 · AD` vs `A1 · DIAL`), and 3 preloaded two-voice scenes under `public/demo/`.
- **Zero-FFmpeg WAV clock (`src/audio/wavClock.mjs`, `src/lib/wavPeaks.ts`)**: Walks RIFF/WAV `fmt ` and `data` subchunks (handles metadata chunks, odd-byte padding, and truncated buffers) to compute exact ms duration.
- **Preflight linter (`src/compiler/preflightLinter.mjs`)**: Strips stray Markdown, checks inline tags, blocks closed sound cues like `[/LAUGH]`, and enforces the 500-char ceiling before hitting the API.
- **Four Sarvam AI API routes (`src/app/api/`)**:
  - `POST /api/synthesize` — Sarvam's latest TTS model (env-configured) with 90s timeout, logging latency, `request_id`, and `warnings`.
  - `POST /api/tighten` — Sarvam 105B copy-tightening sized to the measured overrun, preserving outer emotion tags and sound cues.
  - `POST /api/translate` — Mayura (`mayura:v1`, `modern-colloquial`) across 11 Indian languages (`hi-IN`, `en-IN`, `bn-IN`, `ta-IN`, `te-IN`, `mr-IN`, `kn-IN`, `ml-IN`, `gu-IN`, `pa-IN`, `od-IN`) without mangling speech markup.
  - `POST /api/analyze-clip` — Saaras v4 (`saaras:v4`, `timestamp_granularity="word"`) for two jobs: uploading your own <=30s scene clip to auto-detect silence gaps, and round-trip checking how many words of a synthesized `<whisper>` clip remain intelligible.
- **Sidecar exports (`src/lib/export.ts`)**: Client-side `.srt`, `.vtt`, and MIB-2026 `.receipt.json` downloads.

## Expressive tag duration audit

Captured via `npm run audit` (`n=1` per cell at `pace=1.0`; raw logs in `benchmarks/PRELAUNCH_TTS_AUDIT.md` and `benchmarks/audit-results.json`):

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

## Local setup

Requires Node 20+.

```bash
npm install
cp .env.example .env.local
# set SARVAM_API_KEY in .env.local
npm run dev
```

Scripts:

```bash
npm test          # unit tests (WAV clock, preflight linter, Saaras gap finder)
npm run typecheck # TypeScript strict check
npm run build     # Next.js production build
npm run stems     # generate static demo stems in public/demo/
npm run audit     # run the expressive tag duration audit
```

## Env vars

- `SARVAM_API_KEY` (required for live synthesis, tightening, translation, and Saaras clip analysis)
- `SARVAM_BETA_TTS_MODEL` (optional override for Sarvam's latest TTS model)
- `SARVAM_CHAT_MODEL` (optional; defaults to `sarvam-105b-conversations`)
- `SARVAM_TRANSLATE_MODEL` (optional; defaults to `mayura:v1`)
- `SARVAM_STT_MODEL` (optional; defaults to `saaras:v4`)

Preloaded audio stems in `public/demo/` play with zero API calls. Synthesized audio is AI-generated and is not stored on the server.

## License

MIT. Independent project built for the Sarvam Year-End Hackathon, not affiliated with Sarvam AI.
