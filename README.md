# sarvam-indic-core

**Deterministic timing, pre-flight Indic script hygiene, and binary PCM verification for expressive speech pipelines.**

Built in zero-dependency Node.js ES modules for serverless environments where FFmpeg binaries and naive character-count timing guesses break down.

![Runtime](https://img.shields.io/badge/Node.js-ESM%20%7C%200%20Deps-111318?style=flat-square)
![Tests](https://img.shields.io/badge/node%3Atest-3%20passing-1f6f54?style=flat-square)
![Build](https://img.shields.io/badge/Sarvam-Year--End%20Hackathon-b5832b?style=flat-square)

---

## Why This Exists

Expressive Indian speech synthesis behaves differently from real-time conversational streaming:

1. **Duration cannot be guessed from text length.** Regional Indic scripts expand unpredictably, and expressive prosody shifts real playback duration substantially.
2. **Speech quality fails before the network call.** Stray Markdown, unsupported markup, closed sound tags, or over-length payloads trigger malformed reads or HTTP `400` rejections.
3. **High-craft synthesis needs explicit resilience.** Requests benefit from generous timeouts (`90s`), per-beat isolation, and structured logging of `request_id` and quality-check `warnings`.

`sarvam-indic-core` enforces deterministic guardrails in plain JavaScript before and after every call to **Sarvam's latest TTS model**.

---

## Architecture

```text
  Raw Expressive Beat (Indic text + inline cues)
          │
          ▼
  ┌──────────────────────────────┐
  │ src/compiler/                │  Strips stray Markdown, validates
  │ preflightLinter.mjs          │  tag allowlists, enforces 500-char cap
  └──────────────┬───────────────┘
                 │  sanitized beat
                 ▼
  ┌──────────────────────────────┐
  │ src/sarvam/                  │  Stateless REST client (90s AbortController)
  │ ttsClient.mjs                │  Logs latency, request_id & warnings
  └──────────────┬───────────────┘
                 │  base64 PCM / WAV buffer
                 ▼
  ┌──────────────────────────────┐
  │ src/audio/                   │  Parses RIFF/WAV fmt + data subchunks
  │ wavClock.mjs                 │  Exact ms duration & window-fit check (0 FFmpeg)
  └──────────────┬───────────────┘
                 │
                 ▼
  Window Fit Verdict + Pace Recommendation + Telemetry Log
```

---

## Repository Structure

```text
sarvam-indic-core/
├── src/
│   ├── audio/
│   │   └── wavClock.mjs            # Binary RIFF/WAV parser & window-fit evaluator
│   ├── compiler/
│   │   └── preflightLinter.mjs     # Tag allowlist, Markdown stripper & 500-char gate
│   ├── sarvam/
│   │   └── ttsClient.mjs           # Stateless async TTS REST client (90s timeout)
│   └── sarvamClient.mjs            # Earlier v2 API client (scheduled for consolidation)
├── scripts/
│   └── verify-checkpoint2.mjs      # End-to-end live synthesis + WAV clock verifier
├── tests/
│   └── core.test.mjs               # Deterministic unit tests (built-in node:test)
├── .env.example                    # Environment variable template (no secrets)
├── AGENTS.md                       # Engineering & secret-hygiene rules
└── README.md
```

---

## Core Modules

| Module | Exports | Responsibility |
| :--- | :--- | :--- |
| `src/audio/wavClock.mjs` | `inspectWavBuffer(buffer)`<br>`evaluateWindowFit(durationMs, windowMs)` | Validates `RIFF`/`WAVE` headers, scans subchunks (handling odd-byte padding), computes `(dataBytes / byteRate) * 1000`, and flags window overflow with a capped pace recommendation (`<= 1.35x`). |
| `src/compiler/preflightLinter.mjs` | `lintExpressiveBeat(rawText)` | Strips stray Markdown (`**`, `__`, `` ` ``), enforces the 12-tag expressive allowlist, rejects closed sound tags (e.g. `[/LAUGH]`), verifies spoken content exists, and enforces the 500-character limit. |
| `src/sarvam/ttsClient.mjs` | `synthesizeExpressiveBeat(opts)` | Sends stateless `POST https://api.sarvam.ai/text-to-speech` requests with explicit `speaker`, `AbortController` timeout (`90_000 ms`), and structured telemetry (`latencyMs`, `requestId`, `warnings`). |

---

## Quickstart

Requires **Node.js 20+** (tested on `v24.22.2`) and zero `npm install` steps.

### 1. Run deterministic unit tests

```bash
git clone [https://github.com/Bhavyamalhotra49/sarvam-indic-core.git](https://github.com/Bhavyamalhotra49/sarvam-indic-core.git)
cd sarvam-indic-core
node --test
```

Expected output:

```text
✔ inspectWavBuffer computes exact millisecond duration from RIFF PCM header
✔ evaluateWindowFit flags overflow and computes safe pace adjustment
✔ lintExpressiveBeat approves valid tags and rejects closed sound tags or over-length text
ℹ pass 3 | fail 0
```

### 2. Configure environment variables

Copy `.env.example` to `.env.local` (gitignored):

```bash
cp .env.example .env.local
```

| Variable | Required | Description |
| :--- | :---: | :--- |
| `SARVAM_API_KEY` | Yes | Your Sarvam API subscription key (sent via `api-subscription-key`). |
| `SARVAM_BETA_TTS_MODEL` | No | Optional private override for Sarvam's latest TTS model; defaults to `bulbul:v4-flash`. |

### 3. Run the live verification script

```bash
node scripts/verify-checkpoint2.mjs
```

---

## Sample Live Verification Output

Captured from an end-to-end live run (generated `.wav` written locally to gitignored `out/`):

```text
================================================================
  sarvam-indic-core · Deterministic Indic Audio Clock Verifier
================================================================
Engine : Sarvam's latest TTS model (env-configured)
Lint   : PASS (98/500 chars · native Indic script verified)
Window : 6000 ms target budget

--- Telemetry & Broadcast Physics ---
HTTP Status : 200 OK (1262 ms)
Request ID  : 20261226_ec91b06c-••••
Warnings    : []
PCM Format  : 22050 Hz · 16-bit · 1ch
WAV Clock   : 8400 ms / 6000 ms (OVERFLOW · Auto-pace 1.35x)
Saved Audio : out/checkpoint2-hi.wav (370484 bytes)
```

---

## Security & Hygiene

- `.env.local`, generated audio (`out/`, `*.wav`, `*.mp3`), and local runtime artifacts are excluded via `.gitignore`.
- No API keys or unreleased model identifiers are hardcoded in tracked files.
- Listeners should be informed that synthesized speech outputs are AI-generated wherever they could be mistaken for a human speaker.

---

## Roadmap

- Consolidate `src/sarvamClient.mjs` and `src/sarvam/ttsClient.mjs` into a unified, typed client layer.
- Expand deterministic unit tests covering malformed chunk boundaries, Indic script hygiene, and grapheme-accurate timing checks.
- Add copy-tightening before pace adjustment when expressive beats overflow tight time budgets.
- Run and publish an empirical multi-language tag audit logging latency, `warnings`, and duration variance across Indian languages.

---

## Credits

Built by [Bhavya Malhotra](https://github.com/Bhavyamalhotra49) during the Sarvam Year-End Hackathon.

Powered by Sarvam AI. This is an independent developer project and is not an official Sarvam AI product.
