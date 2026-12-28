# NETRA — Reproducible Sarvam TTS & Pan-India Timing Benchmarks

Generated: `2026-12-28T13:28:29.625Z` via `node scripts/sarvam-bench.mjs` (sanitized, `pace=1.0`, no keys or raw upstream error strings).

## 1. Run-to-run duration variance (5× identical `<whisper>` vs neutral control)

- Target dialogue silence gap: `6000 ms`
- Neutral control (no tag): `5120 ms`
- `<whisper>` stats: min `5920 ms` · max `9440 ms` · mean `6848 ms` · stdDev `1313 ms` · spread `3520 ms`
- Gap breach rate (`> 6000 ms`): **4/5**

| Run | Duration | vs Gap (`6000 ms`) | API Latency |
| :--- | ---: | ---: | ---: |
| Run 1 | 5920 ms | fit -80 ms | 1008 ms |
| Run 2 | 9440 ms | OVER +3440 ms | 1129 ms |
| Run 3 | 6240 ms | OVER +240 ms | 942 ms |
| Run 4 | 6080 ms | OVER +80 ms | 980 ms |
| Run 5 | 6560 ms | OVER +560 ms | 1044 ms |

> **Earlier 5-run control batch (same sentence & speaker, `pace=1.0`):** `6240, 5920, 5280, 6000, 6240 ms` (min `5280`, max `6240`, mean `5936`, spread `960 ms`, `2/5` over `6000 ms`). Combined across `n=10` identical runs: **5280–9440 ms (`4160 ms` spread, mean `6392 ms`, `6/10` breaching `6000 ms`).**

**Engineering implication:** Estimating fit from character count or trusting a single unverified render breaks down when tail spikes can add `+84.4%` duration over neutral on the exact same input. NETRA inspects raw RIFF/WAV headers, enforces safety headroom during script tightening, and rejects implausible tail outliers before over-compressing copy.

## 2. Live 11-language translate + TTS matrix (11/11 passing)

| Language | Speaker | Status | Chars | WAV Duration | vs `hi-IN` | Sample Rate | Latency |
| :--- | :--- | :--- | ---: | ---: | ---: | ---: | ---: |
| `hi-IN` | `ratan_hi_latenight_warm` | PASS | 79 | 6320 ms | +0% | 22050 Hz | 1445 ms |
| `en-IN` | `simran_en_customer` | PASS | 83 | 6160 ms | -2.5% | 22050 Hz | 2155 ms |
| `bn-IN` | `ratan_hi_latenight_warm` | PASS | 85 | 6480 ms | +2.5% | 22050 Hz | 2797 ms |
| `ta-IN` | `ratan_hi_latenight_warm` | PASS | 97 | 7600 ms | +20.3% | 22050 Hz | 2932 ms |
| `te-IN` | `ratan_hi_latenight_warm` | PASS | 85 | 8000 ms | +26.6% | 22050 Hz | 2824 ms |
| `mr-IN` | `ratan_hi_latenight_warm` | PASS | 76 | 6960 ms | +10.1% | 22050 Hz | 2893 ms |
| `kn-IN` | `ratan_hi_latenight_warm` | PASS | 92 | 7280 ms | +15.2% | 22050 Hz | 3037 ms |
| `ml-IN` | `ratan_hi_latenight_warm` | PASS | 96 | 7280 ms | +15.2% | 22050 Hz | 2890 ms |
| `gu-IN` | `ratan_hi_latenight_warm` | PASS | 86 | 8160 ms | +29.1% | 22050 Hz | 2833 ms |
| `pa-IN` | `ratan_hi_latenight_warm` | PASS | 90 | 7280 ms | +15.2% | 22050 Hz | 2827 ms |
| `od-IN` | `ratan_hi_latenight_warm` | PASS | 77 | 7040 ms | +11.4% | 22050 Hz | 2778 ms |

### Key cross-script takeaway

- `bn-IN` (**85 chars**) synthesized in **6480 ms**, while `te-IN` (**85 chars**) synthesized in **8000 ms** — a **1520 ms (1.52s) duration gap at identical character count**.
- `en-IN` (**83 chars**, **6160 ms**) vs `gu-IN` (**86 chars**, **8160 ms**) spans **2.00 full seconds** for a 3-character difference.

## Re-run locally

```bash
node scripts/sarvam-bench.mjs && node scripts/render-bench-md.mjs
```
