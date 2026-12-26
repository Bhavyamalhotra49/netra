# Expressive TTS Tag & Duration Audit

Run: `2026-12-26T18:28:40.662Z` · Node `v24.22.2` · Engine: Sarvam's latest TTS model (env-configured, no literal model ID committed).

Single-run measurement (`n=1` per cell) checking how inline expressive markup changes actual RIFF/WAV duration, speaking rate, latency, and API `warnings` relative to an untagged neutral baseline in the same language and speaker.

## Results

| Case | Lang | Tag | WAV Duration | vs Neutral | Chars/s | Latency | Request ID | Warnings / Note |
| :--- | :--- | :--- | ---: | ---: | ---: | ---: | :--- | :--- |
| `hi-neutral` | hi-IN | `neutral` | 4480 ms | baseline | 13.4 | 756 ms | `20261226_2b67f51a-…` | `[]` |
| `hi-whisper` | hi-IN | `<whisper>` | 4880 ms | +400 ms (+8.9%) | 12.3 | 745 ms | `20261226_c1a3d902-…` | `[]` |
| `hi-sad` | hi-IN | `<sad>` | 5040 ms | +560 ms (+12.5%) | 11.9 | 694 ms | `20261226_3d702a79-…` | `[]` |
| `hi-fear` | hi-IN | `<fear>` | 4720 ms | +240 ms (+5.4%) | 12.7 | 715 ms | `20261226_68b45d80-…` | `[]` |
| `hi-happy` | hi-IN | `<happy>` | 4560 ms | +80 ms (+1.8%) | 13.2 | 789 ms | `20261226_d14fcfb1-…` | `[]` |
| `hi-sigh` | hi-IN | `[SIGH]` | 5040 ms | +560 ms (+12.5%) | 11.9 | 840 ms | `20261226_7bb5c55e-…` | `[]` |
| `hi-laugh` | hi-IN | `[LAUGH]` | 4880 ms | +400 ms (+8.9%) | 12.3 | 1003 ms | `20261226_49db1756-…` | `[]` |
| `en-neutral` | en-IN | `neutral` | 4240 ms | baseline | 15.6 | 594 ms | `20261226_258c6cb6-…` | `[]` |
| `en-whisper` | en-IN | `<whisper>` | 5360 ms | +1120 ms (+26.4%) | 12.3 | 759 ms | `20261226_92dfa727-…` | `[]` |
| `neg-closed-cue` | hi-IN | `[/LAUGH]` | blocked locally | — | — | 0 | — | `Sound tags must never be closed (e.g., use [LAUGH], not [/LAUGH])` |

Full untruncated request IDs and byte sizes are saved in `benchmarks/audit-results.json`.

## Takeaways from this run

- **Largest duration shift:** `en-whisper` shifted by `+1120 ms` (`+26.4%`) vs neutral baseline — naive character-count timing guesses miss this margin.
- **API warnings observed:** 0 / 9 live calls returned non-empty `warnings`.
- **Errors observed:** 0 (none).
- **Preflight guard:** `neg-closed-cue` (`[/LAUGH]`) was caught locally before making a network request.

## Limitations

- Single sample per tag (`n=1`); expressive TTS duration varies slightly across runs, so treat percentages as directional observations rather than fixed overhead constants.
- Scope covers `hi-IN` and `en-IN` personas already live-tested in this repo; regional voices should be measured with the same script before shipping production templates.
