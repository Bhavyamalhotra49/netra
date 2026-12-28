<div align="center">

<img src="docs/assets/netra-hero.svg" alt="NETRA — Silence-Locked Indic Audio Description Mastering Console" width="100%" />

<br /><br />

[![Live Studio](https://img.shields.io/badge/Live_Studio-netra--cyan.vercel.app-10B981?style=for-the-badge&logo=vercel&logoColor=white)](https://netra-cyan.vercel.app/)
[![Sarvam APIs](https://img.shields.io/badge/Sarvam_AI-6_Products_·_8_APIs_·_14_Routes-F59E0B?style=for-the-badge)](#how-netra-uses-sarvam-ai)
[![Indic Languages](https://img.shields.io/badge/Indian_Languages-11%2F11_Verified_Live-38BDF8?style=for-the-badge)](#empirical-benchmarks)
[![Zero FFmpeg](https://img.shields.io/badge/Audio_Engine-Zero--FFmpeg_RIFF%2FWAV-6366F1?style=for-the-badge)](#architecture)
[![License: MIT](https://img.shields.io/badge/License-MIT-334155?style=for-the-badge)](LICENSE)

<p>
  <a href="https://netra-cyan.vercel.app/"><strong>Launch Live Studio</strong></a> ·
  <a href="https://netra-cyan.vercel.app/studio?tab=dubs"><strong>11-Language Matrix</strong></a> ·
  <a href="#empirical-benchmarks"><strong>Benchmarks</strong></a> ·
  <a href="docs/SARVAM_STUDIO_BRIEF.md"><strong>Sarvam Studio Brief</strong></a> ·
  <a href="#quick-start"><strong>Quick Start</strong></a>
</p>

</div>

---

> [!IMPORTANT]
> **Why This Matters in India Right Now:** Under India's **CBFC Accessibility Mandate** (in force since March 15, 2026; Advisory `M/23/2026`) and **MIB OTT Accessibility Guidelines** (Feb 6, 2026), theatrical releases and OTT titles require **Audio Description `(AD)`**, **Closed Captions with non-speech cues `(CC/SDH)`**, and **Clause 5.1 Accessibility Conformance Reports**. Studios refuse to upload unreleased theatrical masters to cloud servers — and speeding up expressive TTS destroys acting quality.

**NETRA** is an **air-gapped browser mastering console** and **deterministic speech-timing engine** built on top of Sarvam AI. Unreleased `.mp4` prints never leave the editor's workstation; exact millisecond lengths are read directly from binary RIFF/WAV headers; stochastic TTS tail spikes are intercepted before cutting script copy; and overflowing beats are rewritten to fit silence gaps at a locked **`1.00×`** natural speaking pace.

---

## Core Capabilities

<table>
  <tr>
    <td width="50%" valign="top">
      <strong>1. Air-Gapped Cinema Mastering</strong><br />
      Local <code>.mp4</code> / <code>.webm</code> playback with SMPTE (<code>24 / 25 / 23.976 fps</code>), Blindfold QA mode, single-frame Vision AD drafting (zero video upload), and zero-FFmpeg <code>48 kHz -9 dB</code> auto-ducked WAV bounce.
    </td>
    <td width="50%" valign="top">
      <strong>2. Deterministic WAV Clock + Tail-Spike Guard</strong><br />
      Walks raw RIFF/WAV <code>fmt</code> and <code>data</code> subchunks for exact ms timing. Flags stochastic duration outliers (<code>&lt; 9.8 chars/s</code>) and re-synthesizes once before slashing copy, then converges in up to 4 passes at <code>1.00×</code>.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <strong>3. Hinglish-to-Broadcast Script Firewall</strong><br />
      Chains Sarvam <strong>Text LID</strong> + <strong>Transliterate</strong> pre-synthesis to catch track mismatches and auto-convert romanized Indic drafts (e.g., Hinglish) into native script while preserving <code>&lt;whisper&gt;</code> / <code>&lt;fear&gt;</code> tags.
    </td>
    <td width="50%" valign="top">
      <strong>4. MIB-2026 / CBFC Dual-Mandate Pack</strong><br />
      One-click export of <strong>Clause 3.2 SDH <code>.vtt</code></strong> (ambient sound cues + speaker IDs), <strong>Clause 5.1 <code>.acr.json</code></strong> conformance report, W3C IMSC1 <code>.ttml</code>, interactive CBFC censor-cut re-conform, and Bulbul V4 Flash unit economics.
    </td>
  </tr>
</table>

---

## Architecture

```mermaid
flowchart LR
    subgraph Local["Browser Workstation (Unreleased Video Never Leaves Laptop)"]
        V["Local .mp4 / Bundled Varanasi Clip<br/>SMPTE 24 / 25 / 23.976"]
        F["Single Frame Grab"]
        A["Extracted <=30s Actor Stem"]
        E["Script Editor + Glossary Lock<br/>+ Preflight Linter"]
    end

    subgraph Sarvam["Sarvam AI Orchestration (6 Products · 8 APIs · 14 Routes)"]
        VIS["Token Factory Vision<br/>/api/describe-frame"]
        PRISM["Sarvam Prism (0-out tokens)<br/>/api/prism-gate"]
        STT["Saaras v4 STT<br/>/api/analyze-clip"]
        FW["Text LID + Transliterate<br/>/api/script-guard"]
        TR["Mayura Translate (11 Langs)<br/>/api/translate · /api/dub-matrix"]
        LOOP["Bulbul TTS + Sarvam 105B<br/>/api/autofit · /api/jitter-probe"]
    end

    subgraph Engine["Deterministic Timing & Broadcast Core (Zero-FFmpeg ESM)"]
        WAV["Binary RIFF/WAV Clock<br/>wavClock.mjs"]
        SG["Tail-Spike Guard (&lt;9.8 ch/s)<br/>spikeGuard.mjs"]
        OUT["48 kHz -9 dB WAV · W3C TTML<br/>MIB Clause 3.2 SDH · Clause 5.1 ACR<br/>CBFC Cut Re-Conform"]
    end

    V --> F --> VIS --> E
    V --> A --> STT --> E
    E --> FW --> PRISM --> TR --> LOOP --> WAV --> SG
    SG -- "Tail spike" --> LOOP
    SG -- "Fits gap @ 1.00x" --> OUT
```

---

## How NETRA Uses Sarvam AI

| Sarvam Product | API Route(s) | Load-Bearing Role |
| :--- | :--- | :--- |
| **Bulbul** (`SARVAM_BETA_TTS_MODEL`) | `/api/synthesize`, `/api/autofit`, `/api/dub-matrix`, `/api/probe`, `/api/jitter-probe` | Expressive narration (`<whisper>`, `<fear>`, `<sad>`, `[SIGH]`) at `1.00×` across 11 languages with 2-worker `429`-backoff batching |
| **Sarvam 105B** (`sarvam-105b-conversations`) | `/api/tighten`, `/api/autofit`, `/api/draft-reel` | 4-pass word+char budget tightening, ellipsis removal, no-regression tracking, and gap-aware batch reel drafting |
| **Mayura / Sarvam Translate** (`mayura:v1`) | `/api/translate`, `/api/dub-matrix`, `/api/script-guard` | 11-language translation with proper-noun glossary lock, plus **Text Language ID** (`/text-lid`) & **Transliterate** (`/transliterate`) Script Firewall |
| **Saaras** (`saaras:v4`, word timestamps) | `/api/analyze-clip` | Detects actor silence gaps from uploaded `<=30s` audio stems and scores round-trip word recall on `<whisper>` audio |
| **Token Factory** (`gemma4` / `qwen38-27b`) | `/api/describe-frame` | Zero-video-upload visual audio description drafting from a single compressed browser frame via `/v2/chat/completions` |
| **Sarvam Prism** (`sarvam-prism` via `/v2/systemone`) | `/api/prism-gate` | Calibrated `0-output-token` MIB-2026 objectivity (`noul`), prosody-tag (`choice`), and broadcast-readiness (`score`) approval gate (`AUTO-APPROVE DCP` vs human director escalation) |

**Working Indian Languages (11/11 Live Verified):** Hindi (`hi-IN`), English (`en-IN`), Bengali (`bn-IN`), Tamil (`ta-IN`), Telugu (`te-IN`), Marathi (`mr-IN`), Kannada (`kn-IN`), Malayalam (`ml-IN`), Gujarati (`gu-IN`), Punjabi (`pa-IN`), and Odia (`od-IN`).

---

## Empirical Benchmarks

> [!TIP]
> Re-run the entire live variance and 11-language benchmark suite locally with `node scripts/sarvam-bench.mjs`. Full sanitized JSON and report live in [`docs/benchmarks/BENCHMARKS.md`](docs/benchmarks/BENCHMARKS.md) and [`docs/benchmarks/latest.json`](docs/benchmarks/latest.json).

<div align="center">
  <img src="docs/assets/netra-benchmarks.svg" alt="Stochastic TTS Variance (n=10) and 11-Language Cross-Script Timing Spread" width="100%" />
</div>

- **Stochastic tail spikes break naive pipelines:** Across `n=10` identical Hindi `<whisper>` requests (`pace=1.0`, `6000 ms` gap), durations spanned **`5280–9440 ms`** (`+84.4%` peak vs `5120 ms` neutral control, **`6/10` breaching the gap**). NETRA's `spikeGuard.mjs` catches `< 9.8 chars/s` outliers (zero false positives across all 11 normal language baselines at `11.3–16.7 chars/s`) and re-synthesizes before slashing copy.
- **Character count fails across Indic scripts:** `bn-IN` (**85 chars**) took **`6480 ms`** while `te-IN` (**85 chars**) took **`8000 ms`** — a **`1.52 s` gap at identical length**.
- **Feature-film unit economics:** At published Bulbul V4 Flash pricing (`₹20 / 10k chars`), a 120-minute Indian feature's AD (~18,000 chars/language) costs **`₹36 / language`** (**`₹396` across all 11 languages**) vs **`₹5.5L+`** manual booth mastering. Read the full commercial & API proposal in [`docs/SARVAM_STUDIO_BRIEF.md`](docs/SARVAM_STUDIO_BRIEF.md).

<details>
<summary><strong>View full n=10 variance & 11-language benchmark tables</strong></summary>

#### Run-to-run `<whisper>` duration variance (`6000 ms` gap, `pace=1.0`)

| Batch | Neutral Control | Min | Max | Mean | Spread | Breaches (`>6000 ms`) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| Batch A (`n=5`) | — | 5280 ms | 6240 ms | 5936 ms | 960 ms | 2 / 5 |
| Batch B (`n=5`) | 5120 ms | 5920 ms | **9440 ms** | 6848 ms | **3520 ms** | 4 / 5 |
| **Combined (`n=10`)** | **5120 ms** | **5280 ms** | **9440 ms** | **6392 ms** | **4160 ms** | **6 / 10** |

#### Live 11-language translate + TTS matrix (`11/11 PASS`, `22050 Hz`)

| Language | Chars | WAV Duration | vs `hi-IN` | Status |
| :--- | ---: | ---: | ---: | :--- |
| `en-IN` | 83 | 6160 ms | -2.5% | PASS |
| `hi-IN` | 79 | 6320 ms | baseline | PASS |
| `bn-IN` | 85 | 6480 ms | +2.5% | PASS |
| `mr-IN` | 76 | 6960 ms | +10.1% | PASS |
| `od-IN` | 77 | 7040 ms | +11.4% | PASS |
| `kn-IN` | 92 | 7280 ms | +15.2% | PASS |
| `ml-IN` | 96 | 7280 ms | +15.2% | PASS |
| `pa-IN` | 90 | 7280 ms | +15.2% | PASS |
| `ta-IN` | 97 | 7600 ms | +20.3% | PASS |
| `te-IN` | 85 | **8000 ms** | +26.6% | PASS |
| `gu-IN` | 86 | **8160 ms** | +29.1% | PASS |

</details>

<details>
<summary><strong>Standalone zero-FFmpeg ESM core modules (src/audio/ & src/compiler/)</strong></summary>

| Module | Responsibility |
| :--- | :--- |
| `src/audio/wavClock.mjs` | Binary RIFF/WAV `fmt ` and `data` subchunk millisecond duration parser |
| `src/audio/spikeGuard.mjs` | Stochastic tail-spike detector (`< 9.8 chars/s` floor) & jitter-risk classifier |
| `src/audio/mibCompliancePack.mjs` | MIB-2026 Clause 3.2 SDH `.vtt`, Clause 5.1 `.acr.json`, SMPTE timecodes & INR economics |
| `src/audio/broadcastCore.mjs` | Glossary lock/restore & `48 kHz -9 dB` auto-ducking helpers |
| `src/audio/cbfcConform.mjs` | Re-conforms cues against last-minute CBFC censor cuts |
| `src/audio/gapFinder.mjs` | Silence-gap extraction from Saaras word timestamps + recall scoring |
| `src/audio/srtGapExtractor.mjs` | Inter-dialogue silence window extractor for `.srt` reels |
| `src/audio/ttmlExport.mjs` | W3C IMSC1 TTML broadcast sidecar generator |
| `src/compiler/preflightLinter.mjs` | Pre-API markup, tag syntax, and length validator |

</details>

---

## Quick Start

Requires **Node.js 20+**. Preloaded demo stems under `public/demo/` play with **zero API calls**.

```bash
git clone [https://github.com/Bhavyamalhotra49/sarvam-indic-core.git](https://github.com/Bhavyamalhotra49/sarvam-indic-core.git)
cd sarvam-indic-core
npm install
cp .env.example .env.local
# Add SARVAM_API_KEY in .env.local
npm run dev
```

Open `http://localhost:3000`:
1. Click **1 → 2 → 3** on the bundled Varanasi cinema clip to hear the dialogue collision snap to a `1.00×` fit.
2. Open `/studio`, type Hinglish (`Andhere galiyare mein kadam rukte hain`), and click **Fix Hinglish → hi-IN**.
3. Open **Diagnostics** → **Run 4× Live Variance Probe** to audition live stochastic takes against the actor wall.
4. Open **Languages** → **All 11** to compile the full Pan-India dub matrix, then **Export → MIB-2026 Dual Pack**.

<details>
<summary><strong>Scripts & Environment Variables</strong></summary>

```bash
npm test                         # Unit tests (WAV clock, linter, gap finder, spike guard, MIB pack)
npm run typecheck                # Strict TypeScript verification
npm run build                    # Production Next.js build
node scripts/sarvam-bench.mjs    # Re-run live variance + 11-language benchmark
node scripts/render-bench-md.mjs # Regenerate docs/benchmarks/BENCHMARKS.md
node scripts/gen-readme-assets.mjs # Regenerate SVG hero & benchmark charts
```

| Variable | Required | Default / Notes |
| :--- | :--- | :--- |
| `SARVAM_API_KEY` | For live routes | Enables TTS, Chat, Translate, Saaras, Vision, LID & Transliterate |
| `SARVAM_BETA_TTS_MODEL` | Optional | Override Bulbul TTS model |
| `SARVAM_CHAT_MODEL` | Optional | `sarvam-105b-conversations` |
| `SARVAM_TRANSLATE_MODEL` | Optional | `mayura:v1` |
| `SARVAM_STT_MODEL` | Optional | `saaras:v4` |
| `SARVAM_VISION_MODEL` | Optional | Override Token Factory vision model |

</details>

---

<div align="center">
  <sub>MIT License · Independent engineering submission built for the Sarvam Year-End Hackathon · Not affiliated with Sarvam AI</sub>
</div>
