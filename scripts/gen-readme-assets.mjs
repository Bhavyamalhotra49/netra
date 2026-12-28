import fs from "node:fs";

const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Helvetica, Arial, sans-serif";
const MONO = "ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, monospace";

// 1. Flagship Cinema-Grade Hero Banner (1200x360)
const heroSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 360" width="1200" height="360">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#090B10"/>
      <stop offset="55%" stop-color="#111520"/>
      <stop offset="100%" stop-color="#0B0E14"/>
    </linearGradient>
    <radialGradient id="glow" cx="78%" cy="35%" r="48%">
      <stop offset="0%" stop-color="#F59E0B" stop-opacity="0.16"/>
      <stop offset="60%" stop-color="#10B981" stop-opacity="0.06"/>
      <stop offset="100%" stop-color="#090B10" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#F59E0B"/>
      <stop offset="100%" stop-color="#10B981"/>
    </linearGradient>
  </defs>

  <rect width="1200" height="360" rx="18" fill="url(#bg)"/>
  <rect width="1200" height="360" rx="18" fill="url(#glow)"/>
  <rect x="0.75" y="0.75" width="1198.5" height="358.5" rx="17.5" fill="none" stroke="#1F2937" stroke-width="1.5"/>

  <!-- Subtle cinema frame grid -->
  <g stroke="#1E293B" stroke-width="1" opacity="0.45">
    <line x1="0" y1="72" x2="1200" y2="72"/>
    <line x1="0" y1="288" x2="1200" y2="288"/>
    <line x1="650" y1="0" x2="650" y2="360"/>
  </g>

  <!-- Top eyebrow -->
  <rect x="52" y="32" width="292" height="26" rx="13" fill="#161B26" stroke="#2D3748"/>
  <circle cx="69" cy="45" r="4" fill="#10B981"/>
  <text x="82" y="49" fill="#CBD5E1" font-family="${MONO}" font-size="11.5" letter-spacing="0.6">AIR-GAPPED MIB-2026 / CBFC ENGINE</text>

  <!-- Brand Wordmark -->
  <text x="52" y="148" fill="#F8FAFC" font-family="${FONT}" font-size="68" font-weight="800" letter-spacing="-2">NETRA</text>
  <rect x="284" y="103" width="64" height="24" rx="6" fill="#F59E0B" fill-opacity="0.14" stroke="#F59E0B" stroke-opacity="0.5"/>
  <text x="316" y="119" text-anchor="middle" fill="#FBBF24" font-family="${MONO}" font-size="11.5" font-weight="700">v0.3</text>

  <text x="52" y="186" fill="#94A3B8" font-family="${FONT}" font-size="18.5" font-weight="500">Silence-Locked Indic Audio Description Mastering Console</text>
  <text x="52" y="214" fill="#64748B" font-family="${FONT}" font-size="14.5">Zero-FFmpeg binary WAV clock · Tail-Spike Guard · Hinglish Script Firewall</text>

  <!-- Bottom stat pills -->
  <g font-family="${MONO}" font-size="12">
    <rect x="52" y="250" width="138" height="32" rx="8" fill="#131926" stroke="#263145"/>
    <text x="121" y="270" text-anchor="middle" fill="#E2E8F0">7 Sarvam APIs</text>

    <rect x="200" y="250" width="142" height="32" rx="8" fill="#131926" stroke="#263145"/>
    <text x="271" y="270" text-anchor="middle" fill="#34D399">11/11 Languages</text>

    <rect x="352" y="250" width="142" height="32" rx="8" fill="#131926" stroke="#263145"/>
    <text x="423" y="270" text-anchor="middle" fill="#FBBF24">1.00x Speed Lock</text>

    <rect x="504" y="250" width="120" height="32" rx="8" fill="#131926" stroke="#263145"/>
    <text x="564" y="270" text-anchor="middle" fill="#E2E8F0">0 Cloud Video</text>
  </g>

  <!-- Right Panel: Before/After Mastering Timeline Card -->
  <rect x="688" y="42" width="464" height="276" rx="14" fill="#0D111A" stroke="#263145" stroke-width="1.2"/>
  <text x="712" y="72" fill="#94A3B8" font-family="${MONO}" font-size="11" letter-spacing="0.8">SILENCE-WINDOW COMPILER · 6.00s ACTOR WALL</text>
  <circle cx="1126" cy="68" r="4.5" fill="#10B981"/>

  <!-- Actor Wall Dashed Line -->
  <line x1="992" y1="88" x2="992" y2="258" stroke="#EF4444" stroke-width="1.8" stroke-dasharray="5 4"/>
  <rect x="938" y="88" width="108" height="20" rx="4" fill="#7F1D1D" fill-opacity="0.7"/>
  <text x="992" y="102" text-anchor="middle" fill="#FCA5A5" font-family="${MONO}" font-size="10">ACTOR 6.00s</text>

  <!-- Track 1: Overflow / Tail Spike -->
  <text x="712" y="132" fill="#94A3B8" font-family="${MONO}" font-size="11">RAW &lt;whisper&gt; TAIL SPIKE</text>
  <rect x="712" y="140" width="416" height="32" rx="6" fill="#161C29"/>
  <rect x="712" y="140" width="386" height="32" rx="6" fill="#EF4444" fill-opacity="0.22" stroke="#EF4444" stroke-opacity="0.7"/>
  <text x="724" y="160" fill="#FCA5A5" font-family="${MONO}" font-size="11.5" font-weight="700">9.44s (+3.44s COLLISION · 8.89 ch/s)</text>

  <!-- Track 2: NETRA Spike Guard + 1.00x Auto-Fit -->
  <text x="712" y="202" fill="#94A3B8" font-family="${MONO}" font-size="11">NETRA 1.00x SILENCE-LOCKED</text>
  <rect x="712" y="210" width="416" height="32" rx="6" fill="#161C29"/>
  <rect x="712" y="210" width="228" height="32" rx="6" fill="#10B981" fill-opacity="0.22" stroke="#10B981" stroke-opacity="0.8"/>
  <text x="724" y="230" fill="#6EE7B7" font-family="${MONO}" font-size="11.5" font-weight="700">4.88s FIT (-1.12s MARGIN · 1.00x)</text>

  <!-- Footer inside card -->
  <line x1="712" y1="268" x2="1128" y2="268" stroke="#1E293B"/>
  <text x="712" y="294" fill="#94A3B8" font-family="${MONO}" font-size="11">120m feature × 11 langs</text>
  <text x="1128" y="294" text-anchor="end" fill="#34D399" font-family="${MONO}" font-size="12" font-weight="700">₹396 TTS vs ₹5.5L booth</text>

  <!-- Bottom hairline -->
  <rect x="52" y="318" width="1100" height="3" rx="1.5" fill="url(#accent)" opacity="0.65"/>
</svg>`;

// 2. Publication-Grade Dual-Panel Empirical Benchmarks Chart (1200x430)
const runs = [
  { r: 1, ms: 6240 }, { r: 2, ms: 5920 }, { r: 3, ms: 5280 }, { r: 4, ms: 6000 }, { r: 5, ms: 6240 },
  { r: 6, ms: 5920 }, { r: 7, ms: 9440, spike: true }, { r: 8, ms: 6240 }, { r: 9, ms: 6080 }, { r: 10, ms: 6560 },
];

const langs = [
  { code: "en-IN", chars: 83, ms: 6160, pct: "-2.5%" },
  { code: "hi-IN", chars: 79, ms: 6320, pct: "base" },
  { code: "bn-IN", chars: 85, ms: 6480, pct: "+2.5%", hi: "bn" },
  { code: "mr-IN", chars: 76, ms: 6960, pct: "+10.1%" },
  { code: "od-IN", chars: 77, ms: 7040, pct: "+11.4%" },
  { code: "kn-IN", chars: 92, ms: 7280, pct: "+15.2%" },
  { code: "ml-IN", chars: 96, ms: 7280, pct: "+15.2%" },
  { code: "pa-IN", chars: 90, ms: 7280, pct: "+15.2%" },
  { code: "ta-IN", chars: 97, ms: 7600, pct: "+20.3%" },
  { code: "te-IN", chars: 85, ms: 8000, pct: "+26.6%", hi: "te" },
  { code: "gu-IN", chars: 86, ms: 8160, pct: "+29.1%" },
];

// Left panel x-scale: 4000ms..10000ms -> x=76..548
const xLeft = (ms) => 76 + ((ms - 4000) / 6000) * 472;
const leftRows = runs.map((d, i) => {
  const y = 114 + i * 26;
  const cx = xLeft(d.ms).toFixed(1);
  const color = d.spike ? "#F59E0B" : d.ms <= 6000 ? "#10B981" : "#EF4444";
  return `
    <line x1="76" y1="${y}" x2="548" y2="${y}" stroke="#1E293B" stroke-width="1"/>
    <text x="64" y="${y + 4}" text-anchor="end" fill="#64748B" font-family="${MONO}" font-size="10.5">#${d.r}</text>
    <line x1="${xLeft(5120).toFixed(1)}" y1="${y}" x2="${cx}" y2="${y}" stroke="${color}" stroke-width="2" opacity="0.55"/>
    <circle cx="${cx}" cy="${y}" r="${d.spike ? 6.5 : 4.8}" fill="${color}"/>
    ${d.spike ? `<text x="${(Number(cx) - 10).toFixed(1)}" y="${y - 10}" text-anchor="end" fill="#FBBF24" font-family="${MONO}" font-size="10.5" font-weight="700">9440ms (+84.4% spike)</text>` : ""}
  `;
}).join("");

// Right panel bar chart: 0..8600ms -> width=0..380
const rightRows = langs.map((l, i) => {
  const y = 104 + i * 27;
  const w = ((l.ms / 8600) * 365).toFixed(1);
  const fill = l.hi === "te" ? "#F59E0B" : l.hi === "bn" ? "#38BDF8" : "#334155";
  const stroke = l.hi ? fill : "#475569";
  const labelColor = l.hi === "te" ? "#FBBF24" : l.hi === "bn" ? "#7DD3FC" : "#CBD5E1";
  return `
    <text x="678" y="${y + 13}" text-anchor="end" fill="${labelColor}" font-family="${MONO}" font-size="11" font-weight="${l.hi ? "700" : "500"}">${l.code}</text>
    <rect x="688" y="${y}" width="${w}" height="17" rx="4" fill="${fill}" fill-opacity="${l.hi ? "0.85" : "0.7"}" stroke="${stroke}" stroke-width="0.8"/>
    <text x="${(696 + Number(w)).toFixed(1)}" y="${y + 12.5}" fill="${labelColor}" font-family="${MONO}" font-size="10.5">${(l.ms / 1000).toFixed(2)}s · ${l.chars}ch (${l.pct})</text>
  `;
}).join("");

const benchSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 430" width="1200" height="430">
  <rect width="1200" height="430" rx="16" fill="#0B0E14" stroke="#1F2937" stroke-width="1.5"/>

  <!-- Left Panel -->
  <rect x="20" y="20" width="560" height="390" rx="12" fill="#0F141E" stroke="#1E293B"/>
  <text x="42" y="48" fill="#F8FAFC" font-family="${FONT}" font-size="15.5" font-weight="700">1. Stochastic &lt;whisper&gt; Variance (n = 10 Identical Calls)</text>
  <text x="42" y="68" fill="#94A3B8" font-family="${MONO}" font-size="11">min 5280ms · max 9440ms · mean 6392ms · 6/10 breach 6.00s gap</text>

  <!-- Neutral control + Actor Wall lines -->
  <line x1="${xLeft(5120).toFixed(1)}" y1="92" x2="${xLeft(5120).toFixed(1)}" y2="365" stroke="#38BDF8" stroke-width="1.2" stroke-dasharray="3 3"/>
  <text x="${xLeft(5120).toFixed(1)}" y="86" text-anchor="middle" fill="#7DD3FC" font-family="${MONO}" font-size="9.5">Neutral 5.12s</text>

  <line x1="${xLeft(6000).toFixed(1)}" y1="92" x2="${xLeft(6000).toFixed(1)}" y2="365" stroke="#EF4444" stroke-width="1.8" stroke-dasharray="5 4"/>
  <text x="${(xLeft(6000) + 4).toFixed(1)}" y="86" fill="#FCA5A5" font-family="${MONO}" font-size="9.5" font-weight="700">Actor Wall 6.00s</text>

  ${leftRows}

  <!-- Left X-axis -->
  <g fill="#64748B" font-family="${MONO}" font-size="10">
    <text x="${xLeft(4000)}" y="388" text-anchor="middle">4.0s</text>
    <text x="${xLeft(6000)}" y="388" text-anchor="middle">6.0s</text>
    <text x="${xLeft(8000)}" y="388" text-anchor="middle">8.0s</text>
    <text x="${xLeft(10000)}" y="388" text-anchor="middle">10.0s</text>
  </g>

  <!-- Right Panel -->
  <rect x="600" y="20" width="580" height="390" rx="12" fill="#0F141E" stroke="#1E293B"/>
  <text x="622" y="48" fill="#F8FAFC" font-family="${FONT}" font-size="15.5" font-weight="700">2. Pan-India Cross-Script Duration Spread (11/11 PASS)</text>
  <text x="622" y="68" fill="#94A3B8" font-family="${MONO}" font-size="11">Same 85 chars: bn-IN 6.48s vs te-IN 8.00s (+1.52s gap at pace=1.0)</text>

  ${rightRows}
</svg>`;

fs.writeFileSync("docs/assets/netra-hero.svg", heroSvg);
fs.writeFileSync("docs/assets/netra-benchmarks.svg", benchSvg);
console.log("Generated docs/assets/netra-hero.svg and docs/assets/netra-benchmarks.svg");
