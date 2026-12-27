"use client";

import { ArrowRight, Check, X } from "lucide-react";

interface MissionStripProps {
  hasPlayed: boolean;
  hasFixed: boolean;
  hasOpenedDubs: boolean;
  isOverflow: boolean;
  deltaMs: number;
  gapMs: number;
  onPlay: () => void;
  onAutoFit: () => void;
  onOpenDubs: () => void;
  onDismiss: () => void;
}

export function MissionStrip({
  hasPlayed,
  hasFixed,
  hasOpenedDubs,
  isOverflow,
  deltaMs,
  gapMs,
  onPlay,
  onAutoFit,
  onOpenDubs,
  onDismiss,
}: MissionStripProps) {
  const steps = [
    {
      num: 1,
      done: hasPlayed,
      label: "Hear the overlap",
      hint: isOverflow
        ? `Narrator runs ${(Math.abs(deltaMs) / 1000).toFixed(2)}s over actor at ${(gapMs / 1000).toFixed(2)}s`
        : "Listen to the narration & actor entry",
      actionLabel: "Play",
      onAction: onPlay,
    },
    {
      num: 2,
      done: hasFixed || !isOverflow,
      label: "Fix at 1.00× speed",
      hint: "Rewrite & re-measure WAV to fit gap",
      actionLabel: "Auto-Fit",
      onAction: onAutoFit,
    },
    {
      num: 3,
      done: hasOpenedDubs,
      label: "Scale to 6 Indian dubs",
      hint: "Check expansion across Tamil, Telugu, Bengali & Marathi",
      actionLabel: "Open Dubs",
      onAction: onOpenDubs,
    },
  ];

  const activeIdx = steps.findIndex((s) => !s.done);

  return (
    <div className="shrink-0 bg-well border-b border-line px-4 py-2 flex items-center justify-between gap-4">
      <div className="flex items-center gap-2 sm:gap-4 overflow-x-auto min-w-0">
        {steps.map((step, idx) => {
          const isCurrent = idx === activeIdx;
          return (
            <div key={step.num} className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={step.onAction}
                className={`btn-detent flex items-center gap-2 px-2.5 py-1 rounded-[4px] border text-left cursor-pointer ${
                  step.done
                    ? "bg-pass/10 border-pass/35 text-pass"
                    : isCurrent
                      ? "bg-raised border-tally/60 text-ink"
                      : "bg-panel/60 border-line text-ink-muted hover:text-ink"
                }`}
              >
                <span
                  className={`w-4 h-4 rounded-full flex items-center justify-center font-mono text-[10px] shrink-0 ${
                    step.done
                      ? "bg-pass text-[#071510]"
                      : isCurrent
                        ? "bg-tally text-[#09090a] font-semibold"
                        : "bg-well text-ink-faint border border-line"
                  }`}
                >
                  {step.done ? <Check className="w-2.5 h-2.5" /> : step.num}
                </span>
                <span className="text-[11.5px] font-medium whitespace-nowrap">{step.label}</span>
                {isCurrent && (
                  <span className="hidden xl:inline text-[11px] text-ink-faint whitespace-nowrap">
                    — {step.hint}
                  </span>
                )}
              </button>
              {idx < steps.length - 1 && (
                <ArrowRight className="w-3 h-3 text-ink-faint shrink-0 hidden sm:block" />
              )}
            </div>
          );
        })}
      </div>

      <button
        type="button"
        onClick={onDismiss}
        title="Hide quick guide"
        className="text-ink-faint hover:text-ink p-1 rounded-[3px] cursor-pointer shrink-0"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
