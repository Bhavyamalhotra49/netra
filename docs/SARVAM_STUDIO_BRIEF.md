# NETRA × Sarvam Content Studio — The Missing MIB-2026 & CBFC Compliance Layer

## Why This Matters Right Now (India, Late 2026)

Sarvam Content Studio already offers **AI Film Dubbing** (`₹40/min`, 12 Indian languages) with cloned actor voices, lip sync, and SRT subtitles. Every Indian producer who buys Film Dubbing immediately hits a mandatory legal gate before theatrical or OTT release:

1. **CBFC Theatrical Mandate (In Force Since March 15, 2026; Advisory M/23/2026):** Every CBFC-certified feature film—including teasers and trailers—must deliver **Audio Description (AD)** and **Closed/Open Captions (CC/OC)** inside its Digital Cinema Package (DCP).
2. **MIB OTT Accessibility Guidelines (Published February 6, 2026):** Mandates `(AD)` + `(CC)/(OC)/(ISL)` badges, **Clause 3.2 non-speech sound descriptions** inside captions, no 10-minute exemption for episodic shows (Clause 6.2), and **Clause 5.1 quarterly Accessibility Conformance Reports (ACRs)**.

## Three Production Gaps NETRA Closes for Sarvam Studio

| Enterprise Friction Today | How NETRA Solves It |
| :--- | :--- |
| **Pre-release piracy fear:** Bollywood/Tollywood/Kollywood studios refuse to upload unreleased theatrical MP4/MOV masters to cloud web workspaces | **Air-gapped browser mastering:** Video never leaves the workstation; only short text cues, compressed single frames, or ≤30s actor stems cross the wire |
| **Manual line-overrun rework:** Editors must manually shorten and regenerate dubbed/AD lines when translations or CBFC censor cuts break timing | **Zero-FFmpeg WAV Clock + Tail-Spike Guard + 4-Pass `1.00×` Auto-Fit + CBFC Cut Re-Conform** |
| **Missing legal deliverables:** Dubbing exports audio + dialogue SRT, not MIB/CBFC compliance packs | **Dual-Mandate Generator (`mibCompliancePack.mjs`):** W3C IMSC1 TTML, Clause 3.2 SDH `.vtt` (with `[ambient sound cues]`), Clause 5.1 ACR `.json`, SMPTE 24/25/23.976 cue sheet, and `48 kHz -9 dB` auto-ducked WAV |

## Unit Economics (Bulbul V4 Flash Published Pricing)

- Published Bulbul V4 Flash rate: **₹20 per 10,000 characters**
- Typical 120-minute Indian feature film AD (~180 cues, ~18,000 chars): **₹36 / language** → **₹396 across 11 Indian languages** (under ₹800 even with auto-fit retries)
- Traditional manual studio AD mastering across 11 languages: **₹5.5L+** and days of booth re-booking after every CBFC censor cut

## Empirical Speech-Systems Findings for Sarvam's Model Team

Reproducible via `node scripts/sarvam-bench.mjs` (`docs/benchmarks/BENCHMARKS.md`):

1. **Stochastic `<whisper>` tail spikes (`n=10` identical Hindi runs, `pace=1.0`, `6000 ms` gap):** Neutral control `5120 ms`; `<whisper>` spanned **`5280–9440 ms` (`4160 ms` spread, mean `6392 ms`, `6/10` breaching `6000 ms`)**, including a single **`9440 ms` (`+84.4%`)** outlier. NETRA's `spikeGuard.mjs` flags effective speaking rates `< 9.8 chars/sec` (zero false positives across all 11 normal language rows, which ran `11.3–16.7 chars/sec`) and triggers one re-synthesis guard before slashing copy.
2. **Identical character count, `1.52 s` duration spread (`11/11` live passing):** `bn-IN` (85 chars) rendered in **`6480 ms`** vs `te-IN` (85 chars) in **`8000 ms`**; `en-IN` (83 chars, `6160 ms`) vs `gu-IN` (86 chars, `8160 ms`) spanned **`2.00 s`**.
3. **API Wishlist for Broadcast & OTT Partners:** (a) return `duration_ms` in TTS JSON, (b) optional `48 kHz` WAV delivery, (c) duration-bounded/seeded prosody decoding, and (d) structured `retry_after_ms` on `429`.
