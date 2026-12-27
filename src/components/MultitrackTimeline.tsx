"use client";

import { useEffect, useRef } from "react";
import { Loader2, Scissors } from "lucide-react";
import type { AutoFitTrace, CueScene } from "@/types/studio";

interface MultitrackTimelineProps {
  scene: CueScene;
  gapMs: number;
  adDurationMs: number;
  actorDurationMs: number;
  actorOffsetMs?: number;
  adPeaks: number[];
  actorPeaks: number[];
  elapsedMs: number;
  isPlaying: boolean;
  isAutoFitting: boolean;
  hasApiKey: boolean;
  autoFitTrace: AutoFitTrace | null;
  recommendedPace: number;
  onSeek: (ms: number) => void;
  onAutoFit: () => void;
  cbfcTrimAppliedMs: number;
  onSimulateCbfcCut: () => void;
  onResetCbfcCut: () => void;
  onApplyAutoPace: () => void;
}

export function MultitrackTimeline({
  scene, gapMs, adDurationMs, actorDurationMs, actorOffsetMs,
  adPeaks, actorPeaks, elapsedMs, isPlaying, isAutoFitting,
  hasApiKey, autoFitTrace, recommendedPace,
  cbfcTrimAppliedMs, onSimulateCbfcCut, onResetCbfcCut,
  onSeek, onAutoFit, onApplyAutoPace,
}: MultitrackTimelineProps) {
  const laneRef = useRef<HTMLDivElement | null>(null);
  const adCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const actorCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const effectiveActorOffset = actorOffsetMs ?? gapMs;
  const hasActorAudio = actorDurationMs > 0 && actorPeaks.length > 0;
  const deltaMs = gapMs - adDurationMs;
  const isOverflow = adDurationMs > 0 && deltaMs < 0;
  const slotActorMs = actorDurationMs > 0 ? actorDurationMs : 2200;
  const timelineMaxMs = Math.max(10000, effectiveActorOffset + slotActorMs + 800, gapMs + 2200, adDurationMs + 800);

  const gapPct = Math.min(100, (gapMs / timelineMaxMs) * 100);
  const actorLeftPct = Math.min(100, (effectiveActorOffset / timelineMaxMs) * 100);
  const adWidthPct = Math.min(100, (adDurationMs / timelineMaxMs) * 100);
  const actorWidthPct = Math.min(100 - actorLeftPct, (slotActorMs / timelineMaxMs) * 100);
  const playheadPct = Math.min(100, Math.max(0, (elapsedMs / timelineMaxMs) * 100));
  const actorColliding = isPlaying && elapsedMs >= gapMs && isOverflow && elapsedMs <= adDurationMs;
  const actorClean = isPlaying && elapsedMs >= gapMs && !isOverflow && adDurationMs > 0;

  useEffect(() => {
    const canvas = adCanvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!adPeaks.length) return;
    const step = w / adPeaks.length, barW = Math.max(1.2, step * 0.56), mid = h / 2;
    adPeaks.forEach((amp, idx) => {
      const pastGap = isOverflow && (idx / adPeaks.length) * adDurationMs > gapMs;
      const bh = Math.max(2, amp * h * 0.78);
      ctx.fillStyle = pastGap ? "#e05a5a" : "#d99b26";
      ctx.globalAlpha = pastGap ? 0.92 : 0.78;
      ctx.fillRect(idx * step, mid - bh / 2, barW, bh);
    });
    ctx.globalAlpha = 1;
  }, [adPeaks, adDurationMs, gapMs, isOverflow]);

  useEffect(() => {
    const canvas = actorCanvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!hasActorAudio) return;
    const step = w / actorPeaks.length, barW = Math.max(1.2, step * 0.58), mid = h / 2;
    actorPeaks.forEach((amp, idx) => {
      const bh = Math.max(2, amp * h * 0.72);
      ctx.fillStyle = actorColliding ? "#ffffff" : actorClean ? "#34d399" : "#9898a2";
      ctx.globalAlpha = actorColliding ? 0.9 : 0.58;
      ctx.fillRect(idx * step, mid - bh / 2, barW, bh);
    });
    ctx.globalAlpha = 1;
  }, [hasActorAudio, actorPeaks, actorColliding, actorClean]);

  const handlePointerSeek = (clientX: number) => {
    const el = laneRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    onSeek(Math.round(Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)) * timelineMaxMs));
  };

  const ticks = Array.from({ length: 6 }, (_, i) => (timelineMaxMs / 5) * i);

  return (
    <div className="bg-panel border-t border-line px-4 py-3 flex flex-col gap-2.5 select-none">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <span className="text-[11px] font-medium text-ink-muted">Audio Tracks</span>
          {autoFitTrace ? (
            <span className="font-mono text-[10.5px] text-pass tabular-nums truncate">
              Compiled: {autoFitTrace.beforeMs > 0 ? `${(autoFitTrace.beforeMs / 1000).toFixed(2)}s → ` : ""}
              {(autoFitTrace.afterMs / 1000).toFixed(2)}s in {autoFitTrace.passes.length} pass{autoFitTrace.passes.length > 1 ? "es" : ""} at 1.00×
            </span>
          ) : (
            <span className="font-mono text-[10.5px] text-ink-faint tabular-nums">
              Gap {(gapMs / 1000).toFixed(2)}s · Narration {(adDurationMs / 1000).toFixed(2)}s
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {cbfcTrimAppliedMs > 0 ? (
            <button
              type="button"
              onClick={onResetCbfcCut}
              className="btn-detent px-2 py-1 text-[10.5px] font-mono rounded-[3px] border border-tally/50 bg-tally/12 text-tally hover:bg-tally/20 inline-flex items-center gap-1 cursor-pointer"
              title="Undo simulated CBFC trim"
            >
              <Scissors className="w-3 h-3" /> CBFC -{(cbfcTrimAppliedMs / 1000).toFixed(1)}s · Undo
            </button>
          ) : (
            <button
              type="button"
              onClick={onSimulateCbfcCut}
              className="btn-detent px-2 py-1 text-[10.5px] font-mono rounded-[3px] border border-line bg-raised text-ink-muted hover:text-tally hover:border-tally/45 inline-flex items-center gap-1 cursor-pointer"
              title="Simulate a last-minute 1.5s CBFC censor trim to see instant ripple re-conform"
            >
              <Scissors className="w-3 h-3" /> CBFC Cut (-1.5s)
            </button>
          )}
          {isOverflow && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!hasApiKey || isAutoFitting}
              onClick={onAutoFit}
              className={`btn-detent px-2.5 py-1 text-[11px] font-medium rounded-[3px] border border-pass/55 bg-pass/14 text-pass hover:bg-pass/22 disabled:opacity-45 inline-flex items-center gap-1.5 cursor-pointer ${
                isAutoFitting ? "scan-overlay" : ""
              }`}
            >
              {isAutoFitting && <Loader2 className="w-3 h-3 animate-spin" />}
              {isAutoFitting ? "Auto-Fitting..." : "Auto-Fit · 1.00×"}
            </button>
            <button
              type="button"
              onClick={onApplyAutoPace}
              className="btn-detent px-2 py-1 text-[10.5px] font-mono rounded-[3px] border border-line bg-raised text-ink-muted hover:text-ink cursor-pointer"
            >
              Pace {recommendedPace.toFixed(2)}×
            </button>
          </div>
        )}
        </div>
      </div>

      <div className="grid grid-cols-[90px_1fr] gap-x-3 items-stretch">
        <div className="flex flex-col gap-1.5 pt-[20px]">
          <div className="h-[46px] flex flex-col justify-center pr-1 border-r border-line">
            <span className="font-mono text-[10px] text-ink font-medium">A2 · AD</span>
            <span className="text-[10px] text-ink-faint truncate">Narrator</span>
          </div>
          <div className="h-[46px] flex flex-col justify-center pr-1 border-r border-line">
            <span className="font-mono text-[10px] text-ink font-medium">A1 · DIAL</span>
            <span className="text-[10px] text-ink-faint truncate">{scene.actorName}</span>
          </div>
        </div>

        <div
          ref={laneRef}
          className="relative flex flex-col gap-1.5 cursor-crosshair"
          onPointerDown={(e) => {
            handlePointerSeek(e.clientX);
            const move = (ev: PointerEvent) => handlePointerSeek(ev.clientX);
            const up = () => {
              window.removeEventListener("pointermove", move);
              window.removeEventListener("pointerup", up);
            };
            window.addEventListener("pointermove", move);
            window.addEventListener("pointerup", up);
          }}
        >
          <div className="relative h-[16px] flex items-end justify-between font-mono text-[9.5px] text-ink-faint tabular-nums border-b border-line">
            {ticks.map((ms, idx) => (
              <span key={idx}>{ms === 0 ? "0.0s" : `${(ms / 1000).toFixed(1)}s`}</span>
            ))}
            <span
              className="absolute -bottom-[1px] -translate-x-1/2 px-1 bg-panel font-mono text-[9px] text-ink border border-line-strong rounded-[2px] whitespace-nowrap transition-[left] duration-150"
              style={{ left: `${gapPct}%` }}
            >
              DIALOGUE IN {(gapMs / 1000).toFixed(2)}s
            </span>
          </div>

          <div className="relative h-[46px] bg-well border border-line rounded-[3px] overflow-hidden">
            <div className="absolute inset-y-0 left-0 bg-pass/[0.04]" style={{ width: `${gapPct}%` }} />
            {adDurationMs > 0 ? (
              <div
                className={`absolute inset-y-[3px] left-0 rounded-[2px] border overflow-hidden transition-[width,border-color] duration-200 ease-out ${
                  isOverflow ? "border-fail/70 hatch-collision" : "border-tally/55 bg-tally/[0.08]"
                }`}
                style={{ width: `${adWidthPct}%` }}
              >
                <canvas ref={adCanvasRef} className="w-full h-full block" />
                <span className="absolute top-1 left-1.5 px-1.5 py-[1px] rounded-[2px] bg-well/85 font-mono text-[9px] text-ink pointer-events-none tabular-nums">
                  {(adDurationMs / 1000).toFixed(2)}s{isOverflow ? ` (+${(Math.abs(deltaMs) / 1000).toFixed(2)}s overrun)` : ""}
                </span>
              </div>
            ) : (
              <div className="h-full flex items-center pl-3 text-[11px] text-ink-faint">
                Click Synthesize Beat to generate narration
              </div>
            )}
          </div>

          <div className="relative h-[46px] bg-well border border-line rounded-[3px] overflow-hidden">
            <div
              className={`absolute inset-y-[3px] rounded-[2px] border overflow-hidden transition-[left,width,background-color,border-color] duration-150 ${
                actorColliding ? "border-fail bg-fail/45"
                  : actorClean ? "border-pass bg-pass/15"
                  : hasActorAudio ? "border-line-strong hatch-locked"
                  : "border-line border-dashed bg-transparent"
              }`}
              style={{ left: `${actorLeftPct}%`, width: `${actorWidthPct}%` }}
            >
              <canvas ref={actorCanvasRef} className="w-full h-full block" />
              <span
                className={`absolute top-1 left-1.5 px-1.5 py-[1px] rounded-[2px] font-mono text-[9px] pointer-events-none whitespace-nowrap ${
                  actorColliding ? "bg-fail/90 text-white font-semibold"
                    : actorClean ? "bg-well/85 text-pass" : "bg-well/85 text-ink-muted"
                }`}
              >
                {actorColliding ? "COLLISION · TALKING OVER ACTOR"
                  : actorClean ? `${scene.actorName} · clean entry`
                  : `${scene.actorName} · protected`}
              </span>
            </div>
          </div>

          <div
            className="pointer-events-none absolute top-[16px] bottom-0 w-px border-l border-dashed border-ink/40 transition-[left] duration-150"
            style={{ left: `${gapPct}%` }}
          />
          <div
            className="pointer-events-none absolute top-[12px] bottom-0 w-px bg-ink z-10"
            style={{ left: `${playheadPct}%` }}
          >
            <div className="w-[7px] h-[6px] -ml-[3px] bg-tally [clip-path:polygon(0_0,100%_0,50%_100%)]" />
          </div>
        </div>
      </div>
    </div>
  );
}
