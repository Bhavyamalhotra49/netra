"use client";

import { Film, FileText, Play, X } from "lucide-react";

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
    <div className="fixed inset-0 z-50 bg-canvas/90 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-xl bg-panel border border-line-strong rounded-[6px] p-6 flex flex-col gap-5 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-[15px] tracking-[-0.02em]">NETRA</span>
              <span className="font-mono text-[9.5px] text-tally bg-tally/10 border border-tally/30 px-1.5 py-0.5 rounded-[3px]">
                MIB-2026 AD CONSOLE
              </span>
            </div>
            <p className="text-[13px] text-ink-muted leading-relaxed">
              Silence-locked audio description mastering for Indian cinema and OTT. Catch narration overlaps before release, auto-fit at 1.00× speed, and audit 6-language dub expansion.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close launcher"
            className="text-ink-faint hover:text-ink p-1 rounded-[3px] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={onStartDemo}
            className="btn-detent p-3.5 rounded-[5px] bg-raised border border-tally/50 hover:border-tally text-left flex flex-col gap-2 cursor-pointer"
          >
            <Play className="w-4 h-4 text-tally" />
            <span className="text-[12.5px] font-medium text-ink">Collision Demo</span>
            <span className="text-[11px] text-ink-faint leading-snug">
              Open Varanasi reel with a live 2.4s overlap.
            </span>
          </button>

          <button
            type="button"
            onClick={onPickVideo}
            className="btn-detent p-3.5 rounded-[5px] bg-well border border-line hover:border-line-strong text-left flex flex-col gap-2 cursor-pointer"
          >
            <Film className="w-4 h-4 text-ink-muted" />
            <span className="text-[12.5px] font-medium text-ink">Load Film Clip</span>
            <span className="text-[11px] text-ink-faint leading-snug">
              Sync .mp4 / .webm video with the AD clock.
            </span>
          </button>

          <button
            type="button"
            onClick={onPickSrt}
            className="btn-detent p-3.5 rounded-[5px] bg-well border border-line hover:border-line-strong text-left flex flex-col gap-2 cursor-pointer"
          >
            <FileText className="w-4 h-4 text-ink-muted" />
            <span className="text-[12.5px] font-medium text-ink">Import Dialogue .SRT</span>
            <span className="text-[11px] text-ink-faint leading-snug">
              Extract silence windows for a full reel.
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
