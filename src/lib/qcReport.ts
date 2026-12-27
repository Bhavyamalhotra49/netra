import { formatSmpte } from "@/audio/broadcastCore.mjs";
import type {
  CueScene,
  DubMatrixRow,
  FrameRate,
  SaarasCheck,
  TranslationRegister,
  WavHeaderInfo,
} from "@/types/studio";

function esc(val: string): string {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function openDirectorQcCertificate(opts: {
  scene: CueScene;
  adText: string;
  languageCode: string;
  speaker: string;
  gapMs: number;
  fps: FrameRate;
  autoDuck: boolean;
  register: TranslationRegister;
  glossaryTerms: string[];
  wavInfo: WavHeaderInfo | null;
  saarasCheck: SaarasCheck | null;
  dubRows: DubMatrixRow[];
  cbfcTrimAppliedMs: number;
}): void {
  const durationMs = opts.wavInfo?.durationMs ?? 0;
  const deltaMs = durationMs > 0 ? opts.gapMs - durationMs : 0;
  const fits = durationMs > 0 && deltaMs >= 0;
  const cleanScript = opts.adText.replace(/<\/?[a-z]+>/gi, "").trim();
  const stamp = new Date().toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

  const dubRowsHtml = opts.dubRows.length
    ? opts.dubRows
        .map(
          (r) => `
      <tr>
        <td><strong>${esc(r.languageCode)}</strong> (${esc(r.label.split(" ")[0])})</td>
        <td>${esc(r.text.replace(/<\/?[a-z]+>/gi, "").trim() || r.error || "—")}</td>
        <td class="num">${r.durationMs ? (r.durationMs / 1000).toFixed(2) + "s" : "—"}</td>
        <td class="num">${typeof r.expansionPct === "number" ? (r.expansionPct > 0 ? "+" : "") + r.expansionPct + "%" : "0.0%"}</td>
        <td class="num ${r.fits ? "ok" : "bad"}">${r.fits ? "LOCKED (+" + (r.deltaMs / 1000).toFixed(2) + "s)" : "OVERRUN"}</td>
      </tr>`
        )
        .join("")
    : `<tr><td colspan="5" style="color:#666;text-align:center;padding:12px;">Run Pan-India Dubs to populate the 6-language expansion matrix.</td></tr>`;

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>NETRA · MIB-2026 Director QC &amp; Sign-Off Sheet</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif; color: #111; margin: 32px auto; max-width: 820px; padding: 0 20px; line-height: 1.45; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #111; padding-bottom: 14px; margin-bottom: 20px; }
  .brand { font-size: 20px; font-weight: 700; letter-spacing: -0.02em; }
  .sub { font-size: 11px; color: #555; text-transform: uppercase; letter-spacing: 0.08em; margin-top: 2px; }
  .badge { display: inline-block; padding: 4px 10px; font-size: 11px; font-weight: 700; border-radius: 3px; text-transform: uppercase; letter-spacing: 0.06em; }
  .badge.pass { background: #dcfce7; color: #166534; border: 1px solid #86efac; }
  .badge.fail { background: #fee2e2; color: #991b1b; border: 1px solid #fca5a5; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 20px; }
  .card { border: 1px solid #ddd; border-radius: 4px; padding: 10px 12px; }
  .card .k { font-size: 10px; text-transform: uppercase; letter-spacing: 0.06em; color: #666; }
  .card .v { font-size: 14px; font-weight: 600; margin-top: 3px; font-variant-numeric: tabular-nums; }
  h2 { font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; color: #444; margin: 22px 0 8px; }
  .script { background: #f8f8f9; border: 1px solid #e2e2e6; border-left: 3px solid #d99b26; padding: 12px 14px; border-radius: 3px; font-size: 14px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { border: 1px solid #e2e2e6; padding: 7px 9px; text-align: left; vertical-align: top; }
  th { background: #f4f4f6; font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.05em; color: #444; }
  .num { font-family: ui-monospace, SFMono-Regular, monospace; white-space: nowrap; }
  .ok { color: #166534; font-weight: 600; }
  .bad { color: #991b1b; font-weight: 600; }
  .sign { display: grid; grid-template-columns: 1fr 1fr; gap: 36px; margin-top: 34px; }
  .sigline { border-top: 1px solid #999; padding-top: 6px; font-size: 11px; color: #555; }
  .noprint { margin-bottom: 16px; display: flex; justify-content: flex-end; gap: 8px; }
  .btn { padding: 7px 14px; background: #111; color: #fff; border: 0; border-radius: 4px; cursor: pointer; font-size: 12px; font-weight: 600; }
  @media print { .noprint { display: none; } body { margin: 0; } }
</style>
</head>
<body>
  <div class="noprint">
    <button class="btn" onclick="window.print()">Print / Save PDF for WhatsApp Sign-Off</button>
  </div>
  <div class="top">
    <div>
      <div class="brand">NETRA · Audio Description QC &amp; Director Sign-Off</div>
      <div class="sub">MIB Accessibility Standards (06.02.2026) · Air-Gapped Local Video Mastering</div>
    </div>
    <div style="text-align:right">
      <span class="badge ${fits ? "pass" : "fail"}">${fits ? "MIB-2026 READY" : "TIMING ACTION NEEDED"}</span>
      <div style="font-size:11px;color:#666;margin-top:4px;">Generated ${esc(stamp)}</div>
    </div>
  </div>

  <div class="grid">
    <div class="card"><div class="k">Scene Cue</div><div class="v">${esc(opts.scene.title)}</div></div>
    <div class="card"><div class="k">Silence Window</div><div class="v">${formatSmpte(opts.gapMs, opts.fps)} (${opts.fps}p)</div></div>
    <div class="card"><div class="k">Measured AD / Margin</div><div class="v">${durationMs ? (durationMs / 1000).toFixed(2) + "s" : "—"} (${deltaMs >= 0 ? "+" : ""}${(deltaMs / 1000).toFixed(2)}s)</div></div>
    <div class="card"><div class="k">Master Spec</div><div class="v">48 kHz PCM · ${opts.autoDuck ? "-9 dB Duck" : "Flat"}</div></div>
  </div>

  <h2>Master Audio Description Script (${esc(opts.languageCode)} · ${esc(opts.register)})</h2>
  <div class="script">${esc(cleanScript)}</div>
  <p style="font-size:11.5px;color:#555;margin-top:8px;">
    <strong>Dialogue Entry Protection:</strong> ${esc(opts.scene.actorName)} — "${esc(opts.scene.actorCaption)}" &nbsp;|&nbsp;
    <strong>Glossary Locked:</strong> ${opts.glossaryTerms.length ? esc(opts.glossaryTerms.join(", ")) : "None"} &nbsp;|&nbsp;
    <strong>Saaras Clarity:</strong> ${opts.saarasCheck ? opts.saarasCheck.percent + "% (" + opts.saarasCheck.matched + "/" + opts.saarasCheck.total + ")" : "Not run"}
    ${opts.cbfcTrimAppliedMs > 0 ? ` &nbsp;|&nbsp; <strong>CBFC Re-Conform Trim:</strong> -${(opts.cbfcTrimAppliedMs / 1000).toFixed(2)}s` : ""}
  </p>

  <h2>Pan-India 6-Language Expansion &amp; Collision Audit</h2>
  <table>
    <thead>
      <tr><th>Language</th><th>Broadcast Script</th><th>WAV Dur</th><th>Expansion</th><th>Gap Status</th></tr>
    </thead>
    <tbody>${dubRowsHtml}</tbody>
  </table>

  <div class="sign">
    <div class="sigline">Director / Creative Producer Approval &amp; Date</div>
    <div class="sigline">Post-Production Sound Supervisor / QC Engineer</div>
  </div>
</body>
</html>`;

  const w = window.open("", "_blank", "noopener,noreferrer");
  if (!w) {
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `netra-${opts.scene.id}-mib2026-qc.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    return;
  }
  w.document.open();
  w.document.write(html);
  w.document.close();
}

export function buildSarvamBenchmarkJson(opts: {
  scene: CueScene;
  languageCode: string;
  gapMs: number;
  fps: FrameRate;
  register: TranslationRegister;
  wavInfo: WavHeaderInfo | null;
  saarasCheck: SaarasCheck | null;
  dubRows: DubMatrixRow[];
}): string {
  return JSON.stringify(
    {
      tool: "NETRA AD Console",
      benchmarkType: "indic-ad-cross-script-timing",
      recordedAt: new Date().toISOString(),
      scene: opts.scene.title,
      sourceLanguage: opts.languageCode,
      fixedSilenceGapMs: opts.gapMs,
      smpteFps: opts.fps,
      translationRegister: opts.register,
      masterTrack: opts.wavInfo
        ? {
            measuredWavMs: opts.wavInfo.durationMs,
            marginMs: opts.gapMs - opts.wavInfo.durationMs,
            sampleRateHz: opts.wavInfo.sampleRate,
          }
        : null,
      asrIntelligibility: opts.saarasCheck
        ? {
            recallPercent: opts.saarasCheck.percent,
            matchedWords: opts.saarasCheck.matched,
            totalWords: opts.saarasCheck.total,
            latencyMs: opts.saarasCheck.latencyMs,
          }
        : null,
      crossScriptMatrix: opts.dubRows.map((r) => ({
        languageCode: r.languageCode,
        measuredWavMs: r.durationMs,
        deltaMs: r.deltaMs,
        expansionPctVsSource: r.expansionPct ?? null,
        fitsGap: r.fits,
        autoFitted: Boolean(r.autoFitted),
        apiLatencyMs: r.latencyMs,
      })),
    },
    null,
    2
  );
}
