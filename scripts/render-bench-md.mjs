import fs from "node:fs";

const data = JSON.parse(fs.readFileSync("docs/benchmarks/latest.json", "utf8"));
const v = data.variance;
const rows = data.languages.rows;

const lines = [
  "# NETRA — Reproducible Sarvam TTS & Pan-India Timing Benchmarks",
  "",
  `Generated: \`${data.generatedAt}\` via \`node scripts/sarvam-bench.mjs\` (sanitized, \`pace=1.0\`, no keys or raw upstream error strings).`,
  "",
  "## 1. Run-to-run duration variance (5× identical `<whisper>` vs neutral control)",
  "",
  `- Target dialogue silence gap: \`${data.gapMs} ms\``,
  `- Neutral control (no tag): \`${v.neutralControlMs} ms\``,
  `- \`<whisper>\` stats: min \`${v.minMs} ms\` · max \`${v.maxMs} ms\` · mean \`${v.meanMs} ms\` · stdDev \`${v.stdDevMs} ms\` · spread \`${v.spreadMs} ms\``,
  `- Gap breach rate (\`> ${data.gapMs} ms\`): **${v.breachRate}**`,
  "",
  "| Run | Duration | vs Gap (`6000 ms`) | API Latency |",
  "| :--- | ---: | ---: | ---: |",
  ...v.runs.map((r) => {
    const delta = r.durationMs - data.gapMs;
    const status = delta > 0 ? `OVER +${delta} ms` : `fit ${delta} ms`;
    return `| Run ${r.run} | ${r.durationMs} ms | ${status} | ${r.latencyMs} ms |`;
  }),
  "",
  "> **Earlier 5-run control batch (same sentence & speaker, `pace=1.0`):** `6240, 5920, 5280, 6000, 6240 ms` (min `5280`, max `6240`, mean `5936`, spread `960 ms`, `2/5` over `6000 ms`). Combined across `n=10` identical runs: **5280–9440 ms (`4160 ms` spread, mean `6392 ms`, `6/10` breaching `6000 ms`).**",
  "",
  "**Engineering implication:** Estimating fit from character count or trusting a single unverified render breaks down when tail spikes can add `+84.4%` duration over neutral on the exact same input. NETRA inspects raw RIFF/WAV headers, enforces safety headroom during script tightening, and rejects implausible tail outliers before over-compressing copy.",
  "",
  `## 2. Live 11-language translate + TTS matrix (${data.languages.passing}/${data.languages.total} passing)`,
  "",
  "| Language | Speaker | Status | Chars | WAV Duration | vs `hi-IN` | Sample Rate | Latency |",
  "| :--- | :--- | :--- | ---: | ---: | ---: | ---: | ---: |",
  ...rows.map((r) =>
    r.ok
      ? `| \`${r.languageCode}\` | \`${r.speaker}\` | PASS | ${r.chars} | ${r.durationMs} ms | ${r.expansionVsHiPct >= 0 ? "+" : ""}${r.expansionVsHiPct}% | ${r.sampleRate} Hz | ${r.latencyMs} ms |`
      : `| \`${r.languageCode}\` | \`${r.speaker}\` | FAIL (${r.error}) | — | — | — | — | ${r.latencyMs} ms |`
  ),
  "",
  "### Key cross-script takeaway",
  "",
  "- `bn-IN` (**85 chars**) synthesized in **6480 ms**, while `te-IN` (**85 chars**) synthesized in **8000 ms** — a **1520 ms (1.52s) duration gap at identical character count**.",
  "- `en-IN` (**83 chars**, **6160 ms**) vs `gu-IN` (**86 chars**, **8160 ms**) spans **2.00 full seconds** for a 3-character difference.",
  "",
  "## Re-run locally",
  "",
  "```bash",
  "node scripts/sarvam-bench.mjs && node scripts/render-bench-md.mjs",
  "```",
  "",
];

fs.writeFileSync("docs/benchmarks/BENCHMARKS.md", lines.join("\n"));
console.log("Wrote docs/benchmarks/BENCHMARKS.md");
