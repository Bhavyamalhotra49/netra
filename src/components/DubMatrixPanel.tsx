"use client";

import { Check, Download, Loader2, Play, Sparkles, Square, X } from "lucide-react";
import type { DubMatrixRow } from "@/types/studio";

interface DubMatrixPanelProps {
  gapMs: number;
  rows: DubMatrixRow[];
  isCompiling: boolean;
  fittingLang: string | null;
  playingLang: string | null;
  hasApiKey: boolean;
  onCompileMatrix: () => void;
  onPlayRow: (row: DubMatrixRow) => void;
  onAutoFitRow: (row: DubMatrixRow) => void;
  onAutoFitAllColliding: () => void;
  onExportPack: () => void;
}

export function DubMatrixPanel({
  gapMs,
  rows,
  isCompiling,
  fittingLang,
  playingLang,
  hasApiKey,
  onCompileMatrix,
  onPlayRow,
  onAutoFitRow,
  onAutoFitAllColliding,
  onExportPack,
}: DubMatrixPanelProps) {
  const colliding = rows.filter((r) => !r.error && !r.fits);
  const passing = rows.filter((r) => !r.error && r.fits);
  const maxMs = Math.max(gapMs * 1.35, ...rows.map((r) => r.durationMs), 6000);
  const gapPct = Math.min(92, (gapMs / maxMs) * 100);

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-well border-b border-line overflow-hidden">
      <div className="px-4 py-2.5 bg-panel border-b border-line flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-ink">
            Pan-India Dub Matrix · 6 Languages
          </span>
          <span className="font-mono text-[10px] text-ink-faint tabular-nums">
            Fixed film gap: {(gapMs / 1000).toFixed(2)}s
            {rows.length > 0 && ` · ${passing.length}/${rows.length} locked`}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!hasApiKey || isCompiling || Boolean(fittingLang)}
            onClick={onCompileMatrix}
            className={`btn-detent px-2.5 py-1 rounded-[3px] bg-tally text-[#09090a] font-mono text-[10.5px] font-medium inline-flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
              isCompiling ? "scan-overlay" : ""
            }`}
          >
            {isCompiling && <Loader2 className="w-3 h-3 animate-spin" />}
            {isCompiling ? "Compiling 6 Dubs..." : rows.length ? "Re-Compile 6 Dubs" : "Compile 6 Dubs"}
          </button>

          {colliding.length > 0 && (
            <button
              type="button"
              disabled={!hasApiKey || Boolean(fittingLang) || isCompiling}
              onClick={onAutoFitAllColliding}
              className="btn-detent px-2.5 py-1 rounded-[3px] border border-pass/50 bg-pass/14 text-pass hover:bg-pass/22 font-mono text-[10.5px] inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
            >
              {fittingLang ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
              Auto-Fit {colliding.length} Colliding
            </button>
          )}

          {rows.length > 0 && (
            <button
              type="button"
              onClick={onExportPack}
              className="btn-detent px-2 py-1 rounded-[3px] border border-line bg-raised text-ink-muted hover:text-ink font-mono text-[10.5px] inline-flex items-center gap-1 cursor-pointer"
            >
              <Download className="w-3 h-3" />
              Dub Pack .JSON
            </button>
          )}
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center gap-3">
          <p className="font-mono text-[11px] uppercase tracking-[0.08em] text-ink-muted">
            Cross-Language Expansion Audit
          </p>
          <p className="max-w-md text-[12.5px] text-ink-faint leading-relaxed">
            One film edit has one fixed silence gap, but Tamil, Bengali, Telugu, and Marathi expand at different rates under{" "}
            <span className="font-mono text-ink-muted">&lt;whisper&gt;</span>. Click{" "}
            <span className="text-tally font-medium">Compile 6 Dubs</span> to translate via Mayura, synthesize all 6 tracks in parallel, measure exact RIFF/WAV durations, and auto-fit only the languages that collide.
          </p>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto divide-y divide-line">
          {rows.map((row) => {
            const widthPct = row.durationMs > 0 ? Math.min(100, (row.durationMs / maxMs) * 100) : 0;
            const isFittingThis = fittingLang === row.languageCode;
            const isPlayingThis = playingLang === row.languageCode;

            return (
              <div
                key={row.languageCode}
                className="px-4 py-2.5 grid grid-cols-[120px_1fr_148px] items-center gap-4 hover:bg-panel/60 transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    disabled={!row.audioBase64}
                    onClick={() => onPlayRow(row)}
                    className="btn-detent w-6 h-6 rounded-[2px] bg-raised border border-line hover:border-line-strong text-ink flex items-center justify-center shrink-0 disabled:opacity-35 cursor-pointer"
                    title={isPlayingThis ? "Stop" : `Audition ${row.label}`}
                  >
                    {isPlayingThis ? <Square className="w-2.5 h-2.5 fill-current" /> : <Play className="w-2.5 h-2.5 fill-current" />}
                  </button>
                  <div className="min-w-0">
                    <div className="font-mono text-[11px] text-ink font-medium">{row.languageCode}</div>
                    <div className="font-mono text-[9.5px] text-ink-faint truncate">{row.label.split(" ")[0]}</div>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5 min-w-0">
                  <div className="relative h-[22px] bg-canvas border border-line rounded-[2px] overflow-hidden">
                    {row.error ? (
                      <div className="h-full flex items-center px-2 font-mono text-[10px] text-fail truncate">
                        {row.error}
                      </div>
                    ) : (
                      <>
                        <div
                          className={`h-full transition-[width,background-color] duration-200 ${
                            row.fits
                              ? "bg-pass/25 border-r border-pass"
                              : "hatch-collision border-r border-fail"
                          }`}
                          style={{ width: `${widthPct}%` }}
                        />
                        <span className="absolute left-2 top-1/2 -translate-y-1/2 font-mono text-[9.5px] text-ink tabular-nums">
                          {row.durationMs} ms · {row.latencyMs} ms api
                          {row.autoFitted ? " · auto-fitted" : ""}
                        </span>
                      </>
                    )}
                    <div
                      className="pointer-events-none absolute top-0 bottom-0 w-px border-l border-dashed border-ink/55"
                      style={{ left: `${gapPct}%` }}
                    />
                  </div>
                  {row.text && (
                    <p
                      className="text-[11.5px] text-ink-muted truncate"
                      style={{ fontFamily: "var(--font-indic)" }}
                      title={row.text}
                    >
                      {row.text}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-end gap-1.5">
                  {row.error ? (
                    <span className="font-mono text-[10px] text-fail">ERR</span>
                  ) : row.fits ? (
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] text-pass border border-pass/40 bg-pass/10 px-2 py-0.5 rounded-[2px] tabular-nums">
                      <Check className="w-3 h-3" />+{row.deltaMs} ms
                    </span>
                  ) : (
                    <>
                      <span className="inline-flex items-center gap-0.5 font-mono text-[10px] text-fail tabular-nums">
                        <X className="w-3 h-3" />+{Math.abs(row.deltaMs)} ms
                      </span>
                      <button
                        type="button"
                        disabled={Boolean(fittingLang)}
                        onClick={() => onAutoFitRow(row)}
                        className="btn-detent px-2 py-0.5 font-mono text-[10px] rounded-[2px] border border-pass/50 bg-pass/12 text-pass hover:bg-pass/22 disabled:opacity-45 cursor-pointer inline-flex items-center gap-1"
                      >
                        {isFittingThis && <Loader2 className="w-2.5 h-2.5 animate-spin" />}
                        Fit
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
