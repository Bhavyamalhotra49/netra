"use client";

import { useEffect, useRef } from "react";
import { Scissors } from "lucide-react";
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
  cbfcTrimAppliedMs: number;
  onSimulateCbfcCut: () => void;
  onResetCbfcCut: () => void;
  onSeek: (ms: number) => void;
  onAutoFit: () => void;
  onApplyAutoPace: () => void;
}

export function MultitrackTimeline({
  scene, gapMs, adDurationMs, actorDurationMs, actorOffsetMs,
  adPeaks, actorPeaks, elapsedMs, isPlaying, autoFitTrace,
  cbfcTrimAppliedMs, onSimulateCbfcCut, onResetCbfcCut, onSeek,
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
    const step = w / adPeaks.length, barW = Math.max(1.4, step * 0.52), mid = h / 2;
    adPeaks.forEach((amp, idx) => {
      const pastGap = isOverflow && (idx / adPeaks.length) * adDurationMs > gapMs;
      const bh = Math.max(2, amp * h * 0.72);
      ctx.fillStyle = pastGap ? "#c83737" : "#c85a24";
      ctx.globalAlpha = pastGap ? 0.85 : 0.72;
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
    const step = w / actorPeaks.length, barW = Math.max(1.4, step * 0.54), mid = h / 2;
    actorPeaks.forEach((amp, idx) => {
      const bh = Math.max(2, amp * h * 0.68);
      ctx.fillStyle = actorColliding ? "#ffffff" : "#57554e";
      ctx.globalAlpha = actorColliding ? 0.9 : 0.65;
      ctx.fillRect(idx * step, mid - bh / 2, barW, bh);
    });
    ctx.globalAlpha = 1;
  }, [hasActorAudio, actorPeaks, actorColliding]);

  const handlePointerSeek = (clientX: number) => {
    const el = laneRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    onSeek(Math.round(Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)) * timelineMaxMs));
  };

  const ticks = Array.from({ length: 6 }, (_, i) => (timelineMaxMs / 5) * i);

  return (
    <div className="bg-panel border-t border-line px-5 py-3.5 flex flex-col gap-3 select-none">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-medium text-ink">Timeline</span>
          {autoFitTrace ? (
            autoFitTrace.afterMs <= gapMs ? (
              <span className="text-pass font-medium tabular-nums truncate">
                Fitted {autoFitTrace.beforeMs > 0 ? `${(autoFitTrace.beforeMs / 1000).toFixed(2)}s → ` : ""}
                {(autoFitTrace.afterMs / 1000).toFixed(2)}s at 1.00×
              </span>
            ) : (
              <span className="text-fail font-medium tabular-nums truncate">
                Shortened {autoFitTrace.beforeMs > 0 ? `${(autoFitTrace.beforeMs / 1000).toFixed(2)}s → ` : ""}
                {(autoFitTrace.afterMs / 1000).toFixed(2)}s · still +{((autoFitTrace.afterMs - gapMs) / 1000).toFixed(2)}s over
              </span>
            )
          ) : (
            <span className="text-ink-muted tabular-nums">
              Silence window {(gapMs / 1000).toFixed(2)}s · Narration {(adDurationMs / 1000).toFixed(2)}s
            </span>
          )}
        </div>

        {cbfcTrimAppliedMs > 0 ? (
          <button
            type="button"
            onClick={onResetCbfcCut}
            className="btn-detent px-2.5 py-1 text-[11.5px] font-medium rounded-full bg-tally/10 text-tally hover:bg-tally/15 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Scissors className="w-3 h-3" /> CBFC cut (-{(cbfcTrimAppliedMs / 1000).toFixed(1)}s) · Undo
          </button>
        ) : (
          <button
            type="button"
            onClick={onSimulateCbfcCut}
            className="btn-detent px-2.5 py-1 text-[11.5px] font-medium rounded-full text-ink-muted hover:text-ink hover:bg-well inline-flex items-center gap-1.5 cursor-pointer"
            title="Test a last-minute 1.5s censor cut to see how the gap shrinks"
          >
            <Scissors className="w-3 h-3" /> Simulate CBFC Cut (-1.5s)
          </button>
        )}
      </div>

      <div className="grid grid-cols-[76px_1fr] gap-x-3 items-stretch">
        <div className="flex flex-col gap-2 pt-[20px] text-[12px]">
          <div className="h-[46px] flex items-center text-ink-muted font-medium">Narrator</div>
          <div className="h-[46px] flex items-center text-ink-muted font-medium truncate">{scene.actorName}</div>
        </div>

        <div
          ref={laneRef}
          className="relative flex flex-col gap-2 cursor-crosshair"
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
          <div className="relative h-[16px] flex items-end justify-between font-mono text-[10px] text-ink-faint tabular-nums">
            {ticks.map((ms, idx) => (
              <span key={idx}>{ms === 0 ? "0s" : `${(ms / 1000).toFixed(1)}s`}</span>
            ))}
            <span
              className="absolute bottom-0 -translate-x-1/2 px-1.5 bg-panel font-mono text-[10px] text-ink font-medium whitespace-nowrap transition-[left] duration-150"
              style={{ left: `${gapPct}%` }}
            >
              {(gapMs / 1000).toFixed(2)}s
            </span>
          </div>

          <div className="relative h-[46px] bg-well rounded-[7px] overflow-hidden">
            {adDurationMs > 0 ? (
              <div
                className={`absolute inset-y-[3px] left-0 rounded-[5px] border overflow-hidden transition-[width,border-color] duration-200 ${
                  isOverflow
                    ? "border-fail/45 bg-fail/10"
                    : "border-tally/35 bg-tally/10"
                }`}
                style={{ width: `${adWidthPct}%` }}
              >
                <canvas ref={adCanvasRef} className="w-full h-full block" />
                <span className="absolute top-1 left-2 font-mono text-[10px] font-medium text-ink bg-panel/85 px-1.5 py-[1px] rounded-[4px] pointer-events-none tabular-nums">
                  {(adDurationMs / 1000).toFixed(2)}s{isOverflow ? ` (+${(Math.abs(deltaMs) / 1000).toFixed(2)}s over)` : ""}
                </span>
              </div>
            ) : (
              <div className="h-full flex items-center pl-3 text-[12px] text-ink-faint">
                Click Generate Audio to render narration
              </div>
            )}
          </div>

          <div className="relative h-[46px] bg-well rounded-[7px] overflow-hidden">
            <div
              className={`absolute inset-y-[3px] rounded-[5px] border overflow-hidden transition-[left,width,background-color] duration-150 ${
                actorColliding
                  ? "border-fail bg-fail text-white"
                  : hasActorAudio
                    ? "border-line-strong bg-panel"
                    : "border-line border-dashed bg-transparent"
              }`}
              style={{ left: `${actorLeftPct}%`, width: `${actorWidthPct}%` }}
            >
              <canvas ref={actorCanvasRef} className="w-full h-full block" />
              <span
                className={`absolute top-1 left-2 font-mono text-[10px] px-1.5 py-[1px] rounded-[4px] pointer-events-none whitespace-nowrap ${
                  actorColliding ? "bg-black/25 text-white font-semibold" : "bg-well/90 text-ink-muted"
                }`}
              >
                {actorColliding ? "Overlap" : scene.actorName}
              </span>
            </div>
          </div>

          <div
            className="pointer-events-none absolute top-[16px] bottom-0 border-l border-dashed border-ink/35 transition-[left] duration-150"
            style={{ left: `${gapPct}%` }}
          />
          <div
            className="pointer-events-none absolute top-[12px] bottom-0 w-[1.5px] bg-ink z-10"
            style={{ left: `${playheadPct}%` }}
          />
        </div>
      </div>
    </div>
  );
}
