# NETRA

**Air-gapped Indic Audio Description & MIB-2026 / CBFC Compliance Mastering Console** — built on a zero-FFmpeg binary RIFF/WAV timing engine and 7 Sarvam AI capabilities.

> Live demo (zero login, bundled Varanasi cinema clip): **https://netra-cyan.vercel.app/**
> Sarvam Content Studio engineering brief: [`docs/SARVAM_STUDIO_BRIEF.md`](docs/SARVAM_STUDIO_BRIEF.md)

---

## The Real Problem in Indian Cinema (2026)

Since **March 15, 2026** (CBFC mandate & Advisory M/23/2026) and **February 6, 2026** (MIB OTT Accessibility Guidelines), Indian films and OTT releases face mandatory **Audio Description `(AD)`**, **Closed Captions with non-speech cues `(CC/SDH)`**, and **Clause 5.1 Accessibility Conformance Reports** — while studios refuse to upload unreleased theatrical prints to cloud servers.

Naive TTS pipelines fail film mastering for two measured reasons:

- **Same script length, 1.52 s apart:** `bn-IN` (85 chars) took **`6480 ms`**; `te-IN` (85 chars) took **`8000 ms`** at `1.0x`.
- **Identical call, 4.16 s variance:** Across `n=10` identical Hindi `<whisper>` requests (`pace=1.0`, `6000 ms` gap), durations spanned **`5280–9440 ms`** (`+84.4%` tail spike vs `5120 ms` neutral control; **`6/10` breached the gap**).

`NETRA` keeps video **100% local in browser memory**, reads exact millisecond duration from **raw RIFF/WAV headers**, catches stochastic tail spikes before slashing copy (`spikeGuard.mjs`), shortens overflowing beats at **`1.00×` speed**, compiles **all 11 Indian languages** without `429` storms, and exports **MIB-2026 Dual-Mandate packs** (`(AD)` + Clause 3.2 SDH `.vtt` + W3C IMSC1 TTML + Clause 5.1 ACR `.json` + `48 kHz -9 dB` auto-ducked WAV).

---

## How NETRA Uses Sarvam AI (7 Capabilities, 13 API Routes)

| Sarvam Capability | Exact API Routes | Production Role |
| :--- | :--- | :--- |
| **Bulbul** (`SARVAM_BETA_TTS_MODEL`) | `/api/synthesize`, `/api/autofit`, `/api/dub-matrix`, `/api/probe`, `/api/jitter-probe` | Renders expressive narration (`<whisper>`, `<fear>`, `<sad>`, `[SIGH]`) at `1.00×` across 11 Indian languages with 2-worker `429`-backoff batching |
| **Sarvam 105B** (`sarvam-105b-conversations`) | `/api/tighten`, `/api/autofit`, `/api/draft-reel` | 4-pass word+char budget compression, ellipsis stripping, no-regression tracking, and gap-aware batch reel drafting |
| **Mayura / Sarvam Translate** (`mayura:v1`, formal & colloquial) | `/api/translate`, `/api/dub-matrix` | Translates across all 11 Indian languages while locking proper nouns (glossary protection) and preserving speech markup |
| **Saaras** (`saaras:v4`, word timestamps) | `/api/analyze-clip` | Detects actor silence gaps from uploaded ≤30s stems and runs round-trip word-recall QA on `<whisper>` audio |
| **Token Factory** (`gemma4` / `qwen38-27b` vision via `/v2/chat/completions`) | `/api/describe-frame` | Zero-video-upload visual audio description drafting from a single compressed browser frame (`hi-IN` / `en-IN`) |

| **Text Language ID** (`/text-lid`) | `/api/script-guard` | Detects language & script (`Latn` vs native Indic) pre-synthesis to stop track/script mismatches |
| **Transliterate** (`/transliterate`) | `/api/script-guard` | Hinglish-to-Broadcast Script Firewall: converts romanized Indic drafts into native script while preserving `<whisper>`/`<fear>` tags |

Utility routes: `/api/demo-wav` and `/api/health`.

---

## Architecture (Zero-Upload Video + Deterministic Timing Loop)

```text
Browser Workstation (Unreleased .mp4 never leaves your laptop)
 ├── Local .mp4 / Bundled Varanasi clip + SMPTE (24 / 25 / 23.976 fps)
 ├── Single-frame canvas grab ──────────────────▶ /api/describe-frame (Vision)
 ├── Extracted <=30s actor stem ────────────────▶ /api/analyze-clip (Saaras v4 gaps)
 ├── Glossary lock + Preflight linter ──────────▶ /api/translate (Mayura, 11 langs)
 ├── Progressive 2-at-a-time matrix (no 429) ───▶ /api/dub-matrix (11/11 live)
 └── Deterministic Timing Compiler (raw RIFF/WAV header clock)
       ├── Stage 0: Tail-Spike Guard (< 9.8 cps) ▶ 1× re-synth before cutting copy
       ├── Fits gapMs? ──────────────────────────▶ PASS + Jitter Risk Tier
       └── Overflows gapMs? ─────────────────────▶ /api/autofit (up to 4 passes, 1.00×)
                                                     │
CBFC / MIB-2026 Broadcast Outputs (zero-FFmpeg) ◀────┘
 ├── 48 kHz -9 dB auto-ducked WAV bounce (broadcastCore.mjs)
 ├── MIB Clause 3.2 SDH/CC .vtt + W3C IMSC1 TTML + .srt (mibCompliancePack.mjs, ttmlExport.mjs)
 ├── MIB Clause 5.1 Accessibility Conformance Report .acr.json + INR unit economics
 └── Interactive CBFC censor-cut re-conform (cbfcConform.mjs)
```

---

## Working Indian Languages (11/11 Live Verified)

Hindi (`hi-IN`), English (`en-IN`), Bengali (`bn-IN`), Tamil (`ta-IN`), Telugu (`te-IN`), Marathi (`mr-IN`), Kannada (`kn-IN`), Malayalam (`ml-IN`), Gujarati (`gu-IN`), Punjabi (`pa-IN`), and Odia (`od-IN`) — all verified end-to-end across translation and `22050 Hz` Bulbul synthesis.

## Reproducible Benchmarks (`node scripts/sarvam-bench.mjs`)

Full report: [`docs/benchmarks/BENCHMARKS.md`](docs/benchmarks/BENCHMARKS.md) · Raw JSON: [`docs/benchmarks/latest.json`](docs/benchmarks/latest.json) · Historical tag audit: [`benchmarks/PRELAUNCH_TTS_AUDIT.md`](benchmarks/PRELAUNCH_TTS_AUDIT.md).

### 1. Run-to-run `<whisper>` duration variance (`6000 ms` gap, `pace=1.0`)

| Batch | Neutral Control | Min | Max | Mean | Spread | Gap Breaches (`>6000 ms`) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| Batch A (`n=5`) | — | 5280 ms | 6240 ms | 5936 ms | 960 ms | 2 / 5 |
| Batch B (`n=5`) | 5120 ms | 5920 ms | **9440 ms** | 6848 ms | **3520 ms** | 4 / 5 |
| **Combined (`n=10`)** | **5120 ms** | **5280 ms** | **9440 ms** | **6392 ms** | **4160 ms** | **6 / 10** |

### 2. Live 11-language translate + TTS matrix (**11/11 passing**, `22050 Hz`)

| Language | Chars | WAV Duration | vs `hi-IN` | Status |
| :--- | ---: | ---: | ---: | :--- |
| `hi-IN` | 79 | 6320 ms | baseline | PASS |
| `en-IN` | 83 | 6160 ms | -2.5% | PASS |
| `bn-IN` | 85 | 6480 ms | +2.5% | PASS |
| `ta-IN` | 97 | 7600 ms | +20.3% | PASS |
| `te-IN` | 85 | **8000 ms** | +26.6% | PASS |
| `mr-IN` | 76 | 6960 ms | +10.1% | PASS |
| `kn-IN` | 92 | 7280 ms | +15.2% | PASS |
| `ml-IN` | 96 | 7280 ms | +15.2% | PASS |
| `gu-IN` | 86 | **8160 ms** | +29.1% | PASS |
| `pa-IN` | 90 | 7280 ms | +15.2% | PASS |
| `od-IN` | 77 | 7040 ms | +11.4% | PASS |

---

## Standalone Framework-Free Core (`src/audio/` & `src/compiler/`)

- `src/audio/wavClock.mjs` — Binary RIFF/WAV `fmt ` and `data` chunk duration engine (zero FFmpeg)
- `src/audio/spikeGuard.mjs` — Stochastic tail-spike guard (`< 9.8 chars/sec` floor) & jitter-risk classifier
- `src/audio/mibCompliancePack.mjs` — MIB-2026 Clause 3.2 SDH `.vtt`, Clause 5.1 ACR manifest, SMPTE timecodes & Bulbul V4 Flash rupee economics
- `src/audio/broadcastCore.mjs` — Glossary lock/restore & `48 kHz -9 dB` auto-ducking mix engine
- `src/audio/cbfcConform.mjs` — Re-conforms cues against last-minute CBFC censor cuts
- `src/audio/gapFinder.mjs` — Silence-gap detection from word timestamps + transcript recall scoring
- `src/audio/srtGapExtractor.mjs` — Extracts inter-dialogue silence windows from `.srt` files
- `src/audio/ttmlExport.mjs` — W3C IMSC1 TTML broadcast sidecar exporter
- `src/compiler/preflightLinter.mjs` — Expressive markup & length validator

---

## Local Setup

Requires **Node 20+**. Preloaded demo stems in `public/demo/` play with **zero API calls**.

```bash
git clone [https://github.com/Bhavyamalhotra49/sarvam-indic-core.git](https://github.com/Bhavyamalhotra49/sarvam-indic-core.git)
cd sarvam-indic-core
npm install
cp .env.example .env.local
# Add SARVAM_API_KEY in .env.local
npm run dev
```

Open `http://localhost:3000` (click **1 → 2 → 3** on the Varanasi demo, or `/studio?tab=dubs` for all 11 Indian languages).

### Scripts

```bash
npm test                         # Unit tests (WAV clock, linter, gap finder, spike guard, MIB pack)
npm run typecheck                # Strict TypeScript verification
npm run build                    # Next.js production build
node scripts/sarvam-bench.mjs    # Re-run live variance + 11-language benchmark
node scripts/render-bench-md.mjs # Regenerate docs/benchmarks/BENCHMARKS.md
npm run stems                    # Regenerate static demo stems under public/demo/
```

### Environment Variables

- `SARVAM_API_KEY` (required for live API routes)
- `SARVAM_BETA_TTS_MODEL` (optional TTS model override)
- `SARVAM_CHAT_MODEL` (optional; defaults to `sarvam-105b-conversations`)
- `SARVAM_TRANSLATE_MODEL` (optional; defaults to `mayura:v1`)
- `SARVAM_STT_MODEL` (optional; defaults to `saaras:v4`)
- `SARVAM_VISION_MODEL` (optional override for `/api/describe-frame`)

## License

MIT. Independent project built for the Sarvam Year-End Hackathon, not affiliated with Sarvam AI.
