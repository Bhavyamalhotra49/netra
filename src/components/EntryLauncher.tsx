"use client";

import { ArrowRight, Film, FileText, Play, ShieldCheck, X } from "lucide-react";

interface EntryLauncherProps {
  onStartDemo: () => void;
  onPickVideo: () => void;
  onPickSrt: () => void;
  onClose: () => void;
}

export function EntryLauncher({
  onStartDemo,
  onPickVideo,
  onPickSrt,
  onClose,
}: EntryLauncherProps) {
  return (
    <div className="fixed inset-0 z-50 bg-canvas/92 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-panel border border-line-strong rounded-[8px] p-6 sm:p-7 flex flex-col gap-5 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-[15px] tracking-[-0.02em]">NETRA</span>
              <span className="font-mono text-[9.5px] text-tally bg-tally/10 border border-tally/30 px-1.5 py-0.5 rounded-[3px]">
                MIB-2026 ACCESSIBILITY CONSOLE
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-[9.5px] text-pass bg-pass/10 border border-pass/30 px-1.5 py-0.5 rounded-[3px]">
                <ShieldCheck className="w-3 h-3" /> ZERO VIDEO UPLOAD
              </span>
            </div>
            <h1 className="text-[19px] sm:text-[21px] font-semibold tracking-[-0.02em] text-ink leading-snug">
              Make every Indian film accessible — without talking over a single actor.
            </h1>
            <p className="text-[13px] text-ink-muted leading-relaxed">
              Under India&apos;s MIB 2026 mandate, cinema and OTT releases need Audio Description for blind and low-vision viewers. Expressive Indian speech stretches unpredictably across languages, causing narrators to collide with actor dialogue. NETRA locks every narration beat into exact silence gaps at natural <span className="font-mono text-ink">1.00×</span> speed across 6 Indian languages.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close overview"
            className="text-ink-faint hover:text-ink p-1 rounded-[3px] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11.5px]">
          <div className="bg-well border border-line rounded-[5px] p-3">
            <div className="font-mono text-[9.5px] uppercase tracking-[0.06em] text-fail mb-1">
              Traditional Indian Post-Production
            </div>
            <div className="text-ink-muted leading-snug">
              ₹1.5L–₹4L &amp; 5–7 days per title. One last-minute CBFC cut breaks silence gaps and forces manual studio re-recording.
            </div>
          </div>
          <div className="bg-well border border-pass/35 rounded-[5px] p-3">
            <div className="font-mono text-[9.5px] uppercase tracking-[0.06em] text-pass mb-1">
              With NETRA + Sarvam AI
            </div>
            <div className="text-ink leading-snug">
              Exact RIFF/WAV timing clock, closed-loop 1.00× Auto-Fit, instant CBFC ripple re-conform, and 48 kHz auto-ducked broadcast export.
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onStartDemo}
            className="btn-detent flex-1 py-2.5 px-4 rounded-[5px] bg-tally text-[#09090a] font-semibold text-[13px] inline-flex items-center justify-center gap-2 hover:brightness-105 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            Launch 30-Sec Interactive Demo
            <ArrowRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onPickVideo}
            className="btn-detent py-2.5 px-3.5 rounded-[5px] bg-raised border border-line hover:border-line-strong text-ink text-[12px] inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Film className="w-3.5 h-3.5 text-ink-muted" />
            Load Own .MP4
          </button>

          <button
            type="button"
            onClick={onPickSrt}
            className="btn-detent py-2.5 px-3.5 rounded-[5px] bg-raised border border-line hover:border-line-strong text-ink text-[12px] inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5 text-ink-muted" />
            Import .SRT
          </button>
        </div>
      </div>
    </div>
  );
}
