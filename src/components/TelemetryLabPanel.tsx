"use client";

import { useState } from "react";
import { Check, Download, Loader2, ShieldCheck } from "lucide-react";
import type { DiagnosticProbeRow, DubMatrixRow } from "@/types/studio";
import { JitterLabCard } from "./JitterLabCard";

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
  { languageCode: "en-IN", label: "English", durationMs: 6160, expansionPct: -2.5, fits: false },
  { languageCode: "hi-IN", label: "Hindi", durationMs: 6320, expansionPct: 0.0, fits: false },
  { languageCode: "bn-IN", label: "Bengali", durationMs: 6480, expansionPct: 2.5, fits: false },
  { languageCode: "mr-IN", label: "Marathi", durationMs: 6960, expansionPct: 10.1, fits: false },
  { languageCode: "od-IN", label: "Odia", durationMs: 7040, expansionPct: 11.4, fits: false },
  { languageCode: "kn-IN", label: "Kannada", durationMs: 7280, expansionPct: 15.2, fits: false },
  { languageCode: "ml-IN", label: "Malayalam", durationMs: 7280, expansionPct: 15.2, fits: false },
  { languageCode: "pa-IN", label: "Punjabi", durationMs: 7280, expansionPct: 15.2, fits: false },
  { languageCode: "ta-IN", label: "Tamil", durationMs: 7600, expansionPct: 20.3, fits: false },
  { languageCode: "te-IN", label: "Telugu", durationMs: 8000, expansionPct: 26.6, fits: false },
  { languageCode: "gu-IN", label: "Gujarati", durationMs: 8160, expansionPct: 29.1, fits: false },
];

export function TelemetryLabPanel({
  dubRows, gapMs, hasApiKey, probes, isProbing, onRunProbe, onExportReport,
}: TelemetryLabPanelProps) {
  const [runtimeMins, setRuntimeMins] = useState(145);
  const [languages, setLanguages] = useState(11);

  const totalCues = runtimeMins * 6;
  const ttsCalls = totalCues * languages;
  const translateCalls = totalCues * Math.max(0, languages - 1);
  const autofitCalls = Math.round(ttsCalls * 0.28);
  const traditionalCostInrLakh = Number((1.5 + languages * 0.42).toFixed(1));
  const netraMinutes = Math.max(4, Math.round((totalCues * languages) / 420));

  const usingLiveDubs = dubRows.some((r) => r.durationMs > 0);
  const expansionRows = usingLiveDubs
    ? dubRows.filter((r) => r.durationMs > 0).map((r) => ({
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
    <div className="flex-1 min-h-0 flex flex-col bg-canvas overflow-y-auto">
      <JitterLabCard hasApiKey={hasApiKey} gapMs={gapMs} />
      <div className="px-6 py-4 bg-panel border-b border-line flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div>
          <h1 className="text-[15px] font-semibold text-ink">Model Diagnostics &amp; Film Economics</h1>
          <p className="text-[12.5px] text-ink-muted mt-0.5">
            Empirical RIFF/WAV timing benchmarks and per-title API volume estimates.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!hasApiKey || isProbing}
            onClick={onRunProbe}
            className="btn-detent px-4 py-1.5 rounded-full bg-ink text-white text-[12.5px] font-medium inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
          >
            {isProbing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {isProbing ? "Running Probe..." : "Run Live 4-Tag Probe"}
          </button>

          <button type="button" onClick={onExportReport} className="btn-detent px-3 py-1.5 rounded-full bg-panel border border-line text-ink-muted hover:text-ink text-[12px] inline-flex items-center gap-1 cursor-pointer">
            <Download className="w-3.5 h-3.5" /> Export JSON
          </button>
        </div>
      </div>

      <div className="p-5 sm:p-6 flex flex-col gap-5 max-w-[920px] w-full mx-auto">
        <section className="bg-panel border border-line rounded-[12px] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-line">
            <h2 className="text-[13.5px] font-semibold text-ink">Expressive Prosody Stretch Probe</h2>
            <p className="text-[12px] text-ink-muted mt-0.5">
              Benchmarks Neutral vs Whisper vs Somber + Sigh at 1.00× pace, plus local invalid-tag guarding.
            </p>
          </div>
          {probes.length === 0 ? (
            <div className="p-6 text-center text-[13px] text-ink-muted">
              Click <span className="font-medium text-ink">Run Live 4-Tag Probe</span> above to measure live expressive timing stretch.
            </div>
          ) : (
            <div className="divide-y divide-line text-[12.5px]">
              {probes.map((p) => (
                <div key={p.id} className="px-5 py-3 grid grid-cols-[165px_125px_80px_1fr] items-center gap-3">
                  <span className="font-medium text-ink truncate">{p.label}</span>
                  <span className="font-mono text-[11.5px] text-ink-muted truncate">{p.tag}</span>
                  <span className="font-mono text-[12px] text-ink tabular-nums">
                    {p.durationMs > 0 ? `${(p.durationMs / 1000).toFixed(2)}s` : "0.00s"}
                  </span>
                  <div className="flex items-center justify-end gap-2.5">
                    <span className="text-[12px] text-ink-muted truncate">{p.note}</span>
                    {p.status === "pass" ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-pass/10 text-pass text-[11px] font-medium shrink-0">
                        <Check className="w-3 h-3" /> Pass
                      </span>
                    ) : p.status === "blocked-preflight" ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-tally/10 text-tally text-[11px] font-medium shrink-0">
                        <ShieldCheck className="w-3 h-3" /> Guarded
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-fail/10 text-fail text-[11px] font-medium shrink-0">Error</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-panel border border-line rounded-[12px] p-5 flex flex-col gap-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-[13.5px] font-semibold text-ink">Cross-Script Duration Spread</h2>
            <span className="text-[11.5px] text-ink-faint">{usingLiveDubs ? "Live session" : "Verified baseline"}</span>
          </div>
          <div className="flex flex-col gap-2.5">
            {expansionRows.map((row) => (
              <div key={row.languageCode} className="grid grid-cols-[96px_1fr_72px] items-center gap-3 text-[12.5px]">
                <span className="font-medium text-ink truncate">{row.label}</span>
                <div className="relative h-[22px] bg-well rounded-[5px] overflow-hidden">
                  <div
                    className={`h-full ${row.fits ? "bg-pass/20 border-r-2 border-pass" : "bg-fail/20 border-r-2 border-fail"}`}
                    style={{ width: `${Math.min(100, (row.durationMs / maxBarMs) * 100)}%` }}
                  />
                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 font-mono text-[10.5px] text-ink tabular-nums">
                    {(row.durationMs / 1000).toFixed(2)}s
                  </span>
                  <div className="pointer-events-none absolute inset-y-0 border-l border-dashed border-ink/35" style={{ left: `${Math.min(96, (refGapMs / maxBarMs) * 100)}%` }} />
                </div>
                <span className={`font-mono text-[11.5px] text-right tabular-nums ${row.fits ? "text-pass" : "text-fail"}`}>
                  {row.expansionPct > 0 ? `+${row.expansionPct}%` : `${row.expansionPct}%`}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-panel border border-line rounded-[12px] p-5 flex flex-col gap-4">
          <div>
            <h2 className="text-[13.5px] font-semibold text-ink">Feature Film Volume &amp; Turnaround</h2>
            <p className="text-[12px] text-ink-muted mt-0.5">Per-title Indian OTT &amp; theatrical catalog unit economics.</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="flex flex-col gap-1.5">
              <div className="flex justify-between text-[12px]">
                <span className="text-ink-muted">Runtime</span>
                <span className="font-mono text-ink tabular-nums">{runtimeMins} min (~{totalCues} cues)</span>
              </div>
              <input type="range" className="studio-slider" min={30} max={210} step={5} value={runtimeMins} onChange={(e) => setRuntimeMins(Number(e.target.value))} />
            </div>
            <div className="flex flex-col gap-1.5">
              <div className="flex justify-between text-[12px]">
                <span className="text-ink-muted">Languages</span>
                <span className="font-mono text-ink tabular-nums">{languages} Indian dubs</span>
              </div>
              <input type="range" className="studio-slider" min={1} max={11} step={1} value={languages} onChange={(e) => setLanguages(Number(e.target.value))} />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
            <div className="bg-well rounded-[8px] p-3.5">
              <div className="text-[11px] text-ink-muted">TTS Beats / Film</div>
              <div className="font-mono text-[18px] font-semibold text-ink mt-1 tabular-nums">{ttsCalls.toLocaleString("en-IN")}</div>
            </div>
            <div className="bg-well rounded-[8px] p-3.5">
              <div className="text-[11px] text-ink-muted">Translate + Auto-Fit</div>
              <div className="font-mono text-[18px] font-semibold text-ink mt-1 tabular-nums">{(translateCalls + autofitCalls).toLocaleString("en-IN")}</div>
            </div>
            <div className="bg-well rounded-[8px] p-3.5">
              <div className="text-[11px] text-ink-muted">Traditional Studio</div>
              <div className="font-mono text-[18px] font-semibold text-fail mt-1 tabular-nums">₹{traditionalCostInrLakh}L · 5–7d</div>
            </div>
            <div className="bg-pass/10 rounded-[8px] p-3.5">
              <div className="text-[11px] text-pass font-medium">With NETRA</div>
              <div className="font-mono text-[18px] font-semibold text-pass mt-1 tabular-nums">~{netraMinutes} min</div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
