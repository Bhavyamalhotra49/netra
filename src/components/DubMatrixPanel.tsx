"use client";

import { Check, Download, Loader2, Play, RotateCcw, Sparkles, Square } from "lucide-react";
import type { DubMatrixRow, TranslationRegister } from "@/types/studio";

interface DubMatrixPanelProps {
  gapMs: number;
  rows: DubMatrixRow[];
  register: TranslationRegister;
  dubScope: "core6" | "all11";
  compileProgress: string;
  glossaryCount: number;
  isCompiling: boolean;
  fittingLang: string | null;
  retryingLang: string | null;
  playingLang: string | null;
  hasApiKey: boolean;
  onChangeRegister: (r: TranslationRegister) => void;
  onChangeDubScope: (s: "core6" | "all11") => void;
  onCompileMatrix: () => void;
  onPlayRow: (row: DubMatrixRow) => void;
  onRetryRow: (lang: string) => void;
  onAutoFitRow: (row: DubMatrixRow) => void;
  onAutoFitAllColliding: () => void;
  onExportPack: () => void;
}

export function DubMatrixPanel({
  gapMs, rows, register, dubScope, compileProgress, glossaryCount,
  isCompiling, fittingLang, retryingLang, playingLang, hasApiKey,
  onChangeRegister, onChangeDubScope, onCompileMatrix, onPlayRow,
  onRetryRow, onAutoFitRow, onAutoFitAllColliding, onExportPack,
}: DubMatrixPanelProps) {
  const colliding = rows.filter((r) => !r.error && !r.fits);
  const passing = rows.filter((r) => !r.error && r.fits);
  const maxMs = Math.max(gapMs * 1.35, ...rows.map((r) => r.durationMs), 6000);
  const gapPct = Math.min(92, (gapMs / maxMs) * 100);
  const targetCount = dubScope === "all11" ? 11 : 6;
  const busy = isCompiling || Boolean(fittingLang) || Boolean(retryingLang);

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-canvas overflow-hidden">
      <div className="px-6 py-4 bg-panel border-b border-line flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[15px] font-semibold text-ink">Pan-India Dub Matrix</h1>
          <p className="text-[12.5px] text-ink-muted mt-0.5 tabular-nums">
            Fixed {(gapMs / 1000).toFixed(2)}s silence gap
            {glossaryCount > 0 ? ` · ${glossaryCount} proper nouns locked` : ""}
            {rows.length > 0 ? ` · ${passing.length} of ${rows.length} fit` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex bg-well rounded-full p-0.5 text-[12px] font-medium">
            <button type="button" disabled={isCompiling} onClick={() => onChangeDubScope("core6")} className={`px-3 py-1 rounded-full cursor-pointer disabled:opacity-50 ${dubScope === "core6" ? "bg-panel text-ink shadow-xs" : "text-ink-muted hover:text-ink"}`}>
              Core 6
            </button>
            <button type="button" disabled={isCompiling} onClick={() => onChangeDubScope("all11")} className={`px-3 py-1 rounded-full cursor-pointer disabled:opacity-50 ${dubScope === "all11" ? "bg-panel text-ink shadow-xs" : "text-ink-muted hover:text-ink"}`}>
              All 11
            </button>
          </div>

          <div className="inline-flex bg-well rounded-full p-0.5 text-[12px] font-medium">
            <button type="button" onClick={() => onChangeRegister("formal")} className={`px-3 py-1 rounded-full cursor-pointer ${register === "formal" ? "bg-panel text-ink shadow-xs" : "text-ink-muted hover:text-ink"}`}>
              Formal
            </button>
            <button type="button" onClick={() => onChangeRegister("modern-colloquial")} className={`px-3 py-1 rounded-full cursor-pointer ${register === "modern-colloquial" ? "bg-panel text-ink shadow-xs" : "text-ink-muted hover:text-ink"}`}>
              Colloquial
            </button>
          </div>

          <button
            type="button"
            disabled={!hasApiKey || busy}
            onClick={onCompileMatrix}
            className="btn-detent px-4 py-1.5 rounded-full bg-ink text-white text-[12.5px] font-medium inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
          >
            {isCompiling && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {isCompiling
              ? compileProgress ? `Compiling ${compileProgress}...` : `Compiling ${targetCount}...`
              : rows.length ? `Re-Compile (${targetCount})` : `Compile ${targetCount} Languages`}
          </button>

          {colliding.length > 0 && (
            <button
              type="button"
              disabled={!hasApiKey || busy}
              onClick={onAutoFitAllColliding}
              className="btn-detent px-3.5 py-1.5 rounded-full bg-tally text-white text-[12.5px] font-medium inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
            >
              {fittingLang ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              Auto-Fit {colliding.length} Colliding
            </button>
          )}

          {rows.length > 0 && (
            <button type="button" onClick={onExportPack} className="btn-detent px-3 py-1.5 rounded-full bg-panel border border-line text-ink-muted hover:text-ink text-[12px] inline-flex items-center gap-1 cursor-pointer">
              <Download className="w-3.5 h-3.5" /> Export
            </button>
          )}
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-10 text-center gap-3">
          <p className="text-[15px] font-semibold text-ink">
            Audit {targetCount === 11 ? "all 11" : "6"} Indian languages against one silence gap
          </p>
          <p className="max-w-md text-[13.5px] text-ink-muted leading-relaxed">
            Click <span className="font-medium text-ink">Compile {targetCount} Languages</span> to stream Hindi, Tamil, Telugu, Bengali, Marathi, Kannada, Malayalam, Gujarati, Punjabi, Odia, and English two at a time—then auto-fit only the ones that overflow.
          </p>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-2.5 max-w-[960px] w-full mx-auto">
          {rows.map((row) => {
            const widthPct = row.durationMs > 0 ? Math.min(100, (row.durationMs / maxMs) * 100) : 0;
            const isFittingThis = fittingLang === row.languageCode;
            const isRetryingThis = retryingLang === row.languageCode;
            const isPlayingThis = playingLang === row.languageCode;
            const cleanText = row.text.replace(/<\/?[a-z]+>/gi, "").trim();

            return (
              <div key={row.languageCode} className="bg-panel border border-line rounded-[10px] px-4 py-3.5 grid grid-cols-[124px_1fr_144px] items-center gap-4">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    disabled={!row.audioBase64}
                    onClick={() => onPlayRow(row)}
                    className="btn-detent w-8 h-8 rounded-full bg-well hover:bg-line text-ink flex items-center justify-center shrink-0 disabled:opacity-35 cursor-pointer"
                  >
                    {isPlayingThis ? <Square className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current" />}
                  </button>
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-ink truncate">{row.label.split(" ")[0]}</div>
                    <div className="font-mono text-[10.5px] text-ink-faint">
                      {row.languageCode}
                      {typeof row.expansionPct === "number" && row.expansionPct !== 0
                        ? ` · ${row.expansionPct > 0 ? "+" : ""}${row.expansionPct}%`
                        : ""}
                    </div>
                  </div>
                </div>

                <div className="flex flex-col gap-1.5 min-w-0">
                  <div className="relative h-[22px] bg-well rounded-[5px] overflow-hidden">
                    {row.error ? (
                      <div className="h-full flex items-center px-2.5 text-[11.5px] text-fail truncate">{row.error}</div>
                    ) : (
                      <>
                        <div
                          className={`h-full transition-[width,background-color] duration-200 ${row.fits ? "bg-pass/20 border-r-2 border-pass" : "bg-fail/20 border-r-2 border-fail"}`}
                          style={{ width: `${widthPct}%` }}
                        />
                        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 font-mono text-[10.5px] text-ink tabular-nums">
                          {(row.durationMs / 1000).toFixed(2)}s{row.autoFitted ? " · fitted" : ""}
                        </span>
                      </>
                    )}
                    <div className="pointer-events-none absolute inset-y-0 border-l border-dashed border-ink/35" style={{ left: `${gapPct}%` }} />
                  </div>
                  {cleanText && (
                    <p className="text-[13.5px] text-ink-muted truncate" style={{ fontFamily: "var(--font-indic)" }} title={cleanText}>
                      {cleanText}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2">
                  {row.error ? (
                    <button
                      type="button"
                      disabled={!hasApiKey || busy}
                      onClick={() => onRetryRow(row.languageCode)}
                      className="btn-detent px-2.5 py-1 text-[11.5px] font-medium rounded-full bg-well hover:bg-line text-ink disabled:opacity-45 cursor-pointer inline-flex items-center gap-1"
                    >
                      {isRetryingThis ? <Loader2 className="w-3 h-3 animate-spin" /> : <RotateCcw className="w-3 h-3" />}
                      Retry
                    </button>
                  ) : row.fits ? (
                    <span className="inline-flex items-center gap-1 text-[12px] font-medium text-pass bg-pass/10 px-2.5 py-1 rounded-full tabular-nums">
                      <Check className="w-3.5 h-3.5" /> +{(row.deltaMs / 1000).toFixed(2)}s
                    </span>
                  ) : (
                    <>
                      <span className="text-[12px] font-medium text-fail tabular-nums">
                        +{(Math.abs(row.deltaMs) / 1000).toFixed(2)}s
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onAutoFitRow(row)}
                        className="btn-detent px-2.5 py-1 text-[11.5px] font-medium rounded-full bg-tally text-white hover:brightness-105 disabled:opacity-45 cursor-pointer inline-flex items-center gap-1"
                      >
                        {isFittingThis && <Loader2 className="w-3 h-3 animate-spin" />}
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
