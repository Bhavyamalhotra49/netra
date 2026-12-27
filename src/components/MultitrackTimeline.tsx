"use client";

import { useEffect, useRef } from "react";
import { Loader2 } from "lucide-react";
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
  isTightening: boolean;
  isAutoFitting: boolean;
  hasApiKey: boolean;
  autoFitTrace: AutoFitTrace | null;
  recommendedPace: number;
  onSeek: (ms: number) => void;
  onAutoFit: () => void;
  onTightenCopy: () => void;
  onApplyAutoPace: () => void;
}

export function MultitrackTimeline({
  scene, gapMs, adDurationMs, actorDurationMs, actorOffsetMs,
  adPeaks, actorPeaks, elapsedMs, isPlaying, isTightening, isAutoFitting,
  hasApiKey, autoFitTrace, recommendedPace,
  onSeek, onAutoFit, onTightenCopy, onApplyAutoPace,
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
          <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-ink shrink-0">
            Timeline · RIFF/WAV Clock
          </span>
          {autoFitTrace ? (
            <span className="hidden md:inline font-mono text-[10px] text-pass tabular-nums truncate">
              PASS LOG: {autoFitTrace.beforeMs > 0 ? `${autoFitTrace.beforeMs}ms → ` : ""}
              {autoFitTrace.afterMs}ms · {autoFitTrace.passes.length} pass{autoFitTrace.passes.length > 1 ? "es" : ""} · 1.00× ({autoFitTrace.totalLatencyMs} ms)
            </span>
          ) : (
            <span className="hidden md:inline font-mono text-[10.5px] text-ink-faint tabular-nums">
              Zero FFmpeg · gap {(gapMs / 1000).toFixed(2)}s · AD {(adDurationMs / 1000).toFixed(2)}s
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!hasApiKey || isAutoFitting || isTightening}
            onClick={onAutoFit}
            title="Closed-loop compiler: 105B rewrite + TTS synthesis + WAV clock until locked"
            className={`btn-detent px-2.5 py-1 text-[11px] font-mono rounded-[3px] border border-pass/55 bg-pass/14 text-pass hover:bg-pass/22 disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center gap-1.5 cursor-pointer ${
              isAutoFitting ? "scan-overlay" : ""
            }`}
          >
            {isAutoFitting && <Loader2 className="w-3 h-3 animate-spin" />}
            {isAutoFitting ? "Compiling Fit..." : "Auto-Fit · 1.00×"}
          </button>

          <button
            type="button"
            disabled={isTightening || isAutoFitting}
            onClick={onTightenCopy}
            className="btn-detent px-2 py-1 text-[10.5px] font-mono rounded-[3px] border border-line bg-raised text-ink-muted hover:text-ink hover:border-line-strong disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer"
          >
            {isTightening && <Loader2 className="w-3 h-3 animate-spin" />}
            Rewrite
          </button>

          {isOverflow && (
            <button
              type="button"
              onClick={onApplyAutoPace}
              className="btn-detent px-2 py-1 text-[10.5px] font-mono rounded-[3px] border border-tally/45 bg-tally/10 text-tally hover:bg-tally/20 cursor-pointer"
            >
              Pace {recommendedPace.toFixed(2)}×
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-[92px_1fr] gap-x-3 items-stretch">
        <div className="flex flex-col gap-1.5 pt-[20px]">
          <div className="h-[44px] flex flex-col justify-center pr-1 border-r border-line">
            <span className="font-mono text-[10px] text-ink font-medium tracking-[0.06em]">A2 · AD</span>
            <span className="font-mono text-[9.5px] text-ink-faint truncate">Narrator</span>
          </div>
          <div className="h-[44px] flex flex-col justify-center pr-1 border-r border-line">
            <span className="font-mono text-[10px] text-ink font-medium tracking-[0.06em]">A1 · DIAL</span>
            <span className="font-mono text-[9.5px] text-ink-faint truncate">{scene.actorName}</span>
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
              IN {(gapMs / 1000).toFixed(2)}s
            </span>
          </div>

          <div className="relative h-[44px] bg-well border border-line rounded-[2px] overflow-hidden">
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
                  {adDurationMs} ms{isOverflow ? ` (+${Math.abs(deltaMs)} ms overrun)` : ""}
                </span>
              </div>
            ) : (
              <div className="h-full flex items-center pl-3 font-mono text-[10px] text-ink-faint">
                No audio yet — click Synthesize Beat or Auto-Fit
              </div>
            )}
          </div>

          <div className="relative h-[44px] bg-well border border-line rounded-[2px] overflow-hidden">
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
                  : actorClean ? (hasActorAudio ? `${scene.actorName} · clean entry` : "Clean slot")
                  : hasActorAudio ? `${scene.actorName} · protected` : `${scene.actorName} · slot reserved`}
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
