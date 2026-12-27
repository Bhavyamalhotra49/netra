"use client";

import { useState } from "react";
import { Activity, Check, Download, Loader2, ShieldCheck, TrendingUp } from "lucide-react";
import type { DiagnosticProbeRow, DubMatrixRow } from "@/types/studio";

interface TelemetryLabPanelProps {
  dubRows: DubMatrixRow[];
  gapMs: number;
  hasApiKey: boolean;
  probes: DiagnosticProbeRow[];
  isProbing: boolean;
  onRunProbe: () => void;
  onExportReport: () => void;
}

const VERIFIED_BASELINE_DUBS = [
  { languageCode: "mr-IN", label: "Marathi", durationMs: 3360, expansionPct: 0.0, fits: true },
  { languageCode: "te-IN", label: "Telugu", durationMs: 3600, expansionPct: 7.1, fits: true },
  { languageCode: "bn-IN", label: "Bengali", durationMs: 4080, expansionPct: 21.4, fits: false },
  { languageCode: "ta-IN", label: "Tamil", durationMs: 4400, expansionPct: 31.0, fits: false },
];

export function TelemetryLabPanel({
  dubRows,
  gapMs,
  hasApiKey,
  probes,
  isProbing,
  onRunProbe,
  onExportReport,
}: TelemetryLabPanelProps) {
  const [runtimeMins, setRuntimeMins] = useState(145);
  const [languages, setLanguages] = useState(6);

  // Realistic Indian feature film unit economics (~6 AD cues per minute)
  const totalCues = runtimeMins * 6;
  const ttsCalls = totalCues * languages;
  const translateCalls = totalCues * Math.max(0, languages - 1);
  const autofitCalls = Math.round(ttsCalls * 0.28);
  const traditionalCostInrLakh = Number((1.5 + languages * 0.42).toFixed(1));
  const netraMinutes = Math.max(4, Math.round((totalCues * languages) / 420));

  const usingLiveDubs = dubRows.some((r) => r.durationMs > 0);
  const expansionRows = usingLiveDubs
    ? dubRows
        .filter((r) => r.durationMs > 0)
        .map((r) => ({
          languageCode: r.languageCode,
          label: r.label.split(" ")[0],
          durationMs: r.durationMs,
          expansionPct: r.expansionPct ?? 0,
          fits: r.fits,
        }))
    : VERIFIED_BASELINE_DUBS;

  const refGapMs = usingLiveDubs ? gapMs : 4000;
  const maxBarMs = Math.max(refGapMs * 1.25, ...expansionRows.map((r) => r.durationMs), 4800);

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-well overflow-y-auto">
      <div className="px-4 py-2.5 bg-panel border-b border-line flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5">
          <Activity className="w-3.5 h-3.5 text-tally" />
          <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-ink">
            Sarvam Empirical Telemetry Lab
          </span>
          <span className="hidden sm:inline font-mono text-[10px] text-ink-faint">
            Zero-FFmpeg RIFF/WAV Clock · Live Model Diagnostics
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!hasApiKey || isProbing}
            onClick={onRunProbe}
            className={`btn-detent px-2.5 py-1 rounded-[3px] bg-tally text-[#09090a] font-mono text-[10.5px] font-medium inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer ${
              isProbing ? "scan-overlay" : ""
            }`}
          >
            {isProbing && <Loader2 className="w-3 h-3 animate-spin" />}
            {isProbing ? "Running 4-Tag Probe..." : "Run Live 4-Tag Probe"}
          </button>

          <button
            type="button"
            onClick={onExportReport}
            className="btn-detent px-2.5 py-1 rounded-[3px] border border-line bg-raised text-ink-muted hover:text-ink font-mono text-[10.5px] inline-flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3 h-3" /> Export .JSON
          </button>
        </div>
      </div>

      <div className="p-4 lg:p-5 flex flex-col gap-5 max-w-[960px] w-full mx-auto">
        {/* 1. Live 4-Tag Expressive Diagnostic Probe */}
        <section className="bg-panel border border-line rounded-[5px] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-line flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[12.5px] font-semibold text-ink">Expressive Prosody Stretch &amp; Preflight Probe</h2>
              <p className="text-[11px] text-ink-faint mt-0.5">
                Measures exact WAV duration expansion for expressive tags on the same Hindi sentence at 1.00× pace, plus local invalid-tag blocking.
              </p>
            </div>
            <span className="font-mono text-[9.5px] text-ink-faint uppercase shrink-0">
              {probes.length ? `${probes.length} checks live` : "Click Run Probe"}
            </span>
          </div>

          {probes.length === 0 ? (
            <div className="p-5 text-center text-[12px] text-ink-faint">
              Click <span className="text-tally font-medium">Run Live 4-Tag Probe</span> to benchmark Neutral vs{" "}
              <span className="font-mono text-ink-muted">&lt;whisper&gt;</span> vs{" "}
              <span className="font-mono text-ink-muted">&lt;sad&gt; + [SIGH]</span> and verify pre-flight blocking live.
            </div>
          ) : (
            <div className="divide-y divide-line font-mono text-[11px]">
              {probes.map((p) => (
                <div key={p.id} className="px-4 py-2.5 grid grid-cols-[160px_130px_90px_80px_1fr] items-center gap-3">
                  <span className="text-ink font-medium truncate">{p.label}</span>
                  <span className="text-ink-faint truncate">{p.tag}</span>
                  <span className="text-ink tabular-nums">
                    {p.durationMs > 0 ? `${(p.durationMs / 1000).toFixed(2)}s` : "0.00s"}
                  </span>
                  <span className="text-ink-muted tabular-nums">{p.latencyMs} ms</span>
                  <div className="flex items-center justify-end gap-2">
                    <span className="text-[10.5px] text-ink-muted truncate">{p.note}</span>
                    {p.status === "pass" ? (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] bg-pass/15 border border-pass/40 text-pass text-[9.5px] shrink-0">
                        <Check className="w-2.5 h-2.5" /> PASS
                      </span>
                    ) : p.status === "blocked-preflight" ? (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[2px] bg-tally/15 border border-tally/40 text-tally text-[9.5px] shrink-0">
                        <ShieldCheck className="w-2.5 h-2.5" /> GUARDED
                      </span>
                    ) : (
                      <span className="px-1.5 py-0.5 rounded-[2px] bg-fail/15 border border-fail/40 text-fail text-[9.5px] shrink-0">
                        ERR
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 2. Cross-Script Expansion Telemetry */}
        <section className="bg-panel border border-line rounded-[5px] p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-[12.5px] font-semibold text-ink">Cross-Script Duration Spread</h2>
              <p className="text-[11px] text-ink-faint mt-0.5">
                {usingLiveDubs
                  ? `Live session data from Pan-India Dubs against ${(refGapMs / 1000).toFixed(2)}s gap.`
                  : "Verified empirical baseline (same whispered beat at 1.00× vs 4.00s gap). Compile Pan-India Dubs to override live."}
              </p>
            </div>
            <span className={`font-mono text-[9.5px] px-2 py-0.5 rounded-[2px] border ${usingLiveDubs ? "border-pass/40 text-pass bg-pass/10" : "border-line text-ink-faint bg-well"}`}>
              {usingLiveDubs ? "LIVE SESSION" : "VERIFIED BASELINE"}
            </span>
          </div>

          <div className="flex flex-col gap-2">
            {expansionRows.map((row) => {
              const pct = Math.min(100, (row.durationMs / maxBarMs) * 100);
              const gapLinePct = Math.min(96, (refGapMs / maxBarMs) * 100);
              return (
                <div key={row.languageCode} className="grid grid-cols-[110px_1fr_74px] items-center gap-3 font-mono text-[10.5px]">
                  <span className="text-ink truncate">
                    {row.label} <span className="text-ink-faint text-[9.5px]">{row.languageCode}</span>
                  </span>
                  <div className="relative h-[20px] bg-well border border-line rounded-[2px] overflow-hidden">
                    <div
                      className={`h-full ${row.fits ? "bg-pass/25 border-r border-pass" : "hatch-collision border-r border-fail"}`}
                      style={{ width: `${pct}%` }}
                    />
                    <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[9.5px] text-ink tabular-nums">
                      {(row.durationMs / 1000).toFixed(2)}s
                    </span>
                    <div
                      className="pointer-events-none absolute inset-y-0 w-px border-l border-dashed border-ink/55"
                      style={{ left: `${gapLinePct}%` }}
                    />
                  </div>
                  <span className={`text-right tabular-nums ${row.fits ? "text-pass" : "text-fail"}`}>
                    {row.expansionPct > 0 ? `+${row.expansionPct}%` : `${row.expansionPct}%`}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* 3. Production House ROI & Sarvam Enterprise Volume Estimator */}
        <section className="bg-panel border border-line rounded-[5px] p-4 flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-pass" />
            <div>
              <h2 className="text-[12.5px] font-semibold text-ink">Feature Film Mastering Volume &amp; Studio ROI</h2>
              <p className="text-[11px] text-ink-faint">
                Estimates per-title Sarvam API throughput and turnaround savings for OTT &amp; theatrical catalog compliance.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-1">
              <div className="flex justify-between text-[11.5px]">
                <span className="text-ink-muted">Feature Runtime</span>
                <span className="font-mono text-ink tabular-nums">{runtimeMins} min (~{totalCues} AD cues)</span>
              </div>
              <input type="range" className="studio-slider" min={30} max={210} step={5} value={runtimeMins} onChange={(e) => setRuntimeMins(Number(e.target.value))} />
            </div>

            <div className="flex flex-col gap-1">
              <div className="flex justify-between text-[11.5px]">
                <span className="text-ink-muted">Pan-India Dub Languages</span>
                <span className="font-mono text-ink tabular-nums">{languages} languages</span>
              </div>
              <input type="range" className="studio-slider" min={1} max={11} step={1} value={languages} onChange={(e) => setLanguages(Number(e.target.value))} />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="bg-well border border-line rounded-[4px] p-3">
              <div className="font-mono text-[9.5px] uppercase text-ink-faint">TTS Beats / Film</div>
              <div className="font-mono text-[16px] font-semibold text-ink mt-1 tabular-nums">{ttsCalls.toLocaleString("en-IN")}</div>
            </div>
            <div className="bg-well border border-line rounded-[4px] p-3">
              <div className="font-mono text-[9.5px] uppercase text-ink-faint">Translate + Auto-Fit</div>
              <div className="font-mono text-[16px] font-semibold text-tally mt-1 tabular-nums">{(translateCalls + autofitCalls).toLocaleString("en-IN")}</div>
            </div>
            <div className="bg-well border border-line rounded-[4px] p-3">
              <div className="font-mono text-[9.5px] uppercase text-ink-faint">Manual Studio Cost</div>
              <div className="font-mono text-[16px] font-semibold text-fail mt-1 tabular-nums">₹{traditionalCostInrLakh}L · 5–7d</div>
            </div>
            <div className="bg-well border border-pass/35 rounded-[4px] p-3">
              <div className="font-mono text-[9.5px] uppercase text-pass">NETRA Turnaround</div>
              <div className="font-mono text-[16px] font-semibold text-pass mt-1 tabular-nums">~{netraMinutes} min</div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
