"use client";

import { useEffect, useRef } from "react";
import type { CueScene } from "@/types/studio";

interface MultitrackTimelineProps {
  scene: CueScene;
  gapMs: number;
  adDurationMs: number;
  actorDurationMs: number;
  adPeaks: number[];
  actorPeaks: number[];
  elapsedMs: number;
  isPlaying: boolean;
  recommendedPace: number;
  onSeek: (ms: number) => void;
  onTightenCopy: () => void;
  onApplyAutoPace: () => void;
}

export function MultitrackTimeline({
  scene,
  gapMs,
  adDurationMs,
  actorDurationMs,
  adPeaks,
  actorPeaks,
  elapsedMs,
  isPlaying,
  recommendedPace,
  onSeek,
  onTightenCopy,
  onApplyAutoPace,
}: MultitrackTimelineProps) {
  const laneRef = useRef<HTMLDivElement | null>(null);
  const adCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const actorCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const deltaMs = gapMs - adDurationMs;
  const isOverflow = deltaMs < 0;
  const effectiveActorMs = actorDurationMs > 0 ? actorDurationMs : 2320;
  const timelineMaxMs = Math.max(10000, gapMs + effectiveActorMs + 800, adDurationMs + 800);

  const gapPct = Math.min(100, (gapMs / timelineMaxMs) * 100);
  const adWidthPct = Math.min(100, (adDurationMs / timelineMaxMs) * 100);
  const actorWidthPct = Math.min(100 - gapPct, (effectiveActorMs / timelineMaxMs) * 100);
  const playheadPct = Math.min(100, Math.max(0, (elapsedMs / timelineMaxMs) * 100));
  const actorColliding = isPlaying && elapsedMs >= gapMs && isOverflow && elapsedMs <= adDurationMs;
  const actorClean = isPlaying && elapsedMs >= gapMs && !isOverflow;

  // Draw Track A2 (AD narrator waveform)
  useEffect(() => {
    const canvas = adCanvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const bars = adPeaks.length ? adPeaks : Array.from({ length: 120 }, (_, i) => 0.14 + Math.abs(Math.sin(i * 0.25)) * 0.2);
    const step = w / bars.length;
    const barW = Math.max(1.2, step * 0.56);
    const mid = h / 2;

    bars.forEach((amp, idx) => {
      const x = idx * step;
      const barMs = (idx / bars.length) * adDurationMs;
      const pastGap = isOverflow && barMs > gapMs;
      const bh = Math.max(2, amp * h * 0.78);
      ctx.fillStyle = pastGap ? "#e05a5a" : "#d99b26";
      ctx.globalAlpha = pastGap ? 0.92 : 0.78;
      ctx.fillRect(x, mid - bh / 2, barW, bh);
    });
    ctx.globalAlpha = 1;
  }, [adPeaks, adDurationMs, gapMs, isOverflow]);

  // Draw Track A1 (Protected actor waveform)
  useEffect(() => {
    const canvas = actorCanvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const bars = actorPeaks.length ? actorPeaks : Array.from({ length: 48 }, (_, i) => 0.18 + Math.abs(Math.sin(i * 0.48)) * 0.34);
    const step = w / bars.length;
    const barW = Math.max(1.2, step * 0.58);
    const mid = h / 2;

    bars.forEach((amp, idx) => {
      const bh = Math.max(2, amp * h * 0.72);
      ctx.fillStyle = actorColliding ? "#ffffff" : actorClean ? "#34d399" : "#9898a2";
      ctx.globalAlpha = actorColliding ? 0.9 : 0.55;
      ctx.fillRect(idx * step, mid - bh / 2, barW, bh);
    });
    ctx.globalAlpha = 1;
  }, [actorPeaks, actorColliding, actorClean]);

  const handlePointerSeek = (clientX: number) => {
    const el = laneRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const frac = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    onSeek(Math.round(frac * timelineMaxMs));
  };

  const tickCount = 5;
  const ticks = Array.from({ length: tickCount + 1 }, (_, i) => (timelineMaxMs / tickCount) * i);

  return (
    <div className="bg-panel border-t border-line px-4 py-3 flex flex-col gap-2.5 select-none">
      {/* Timeline toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <span className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-ink">
            Timeline · RIFF/WAV Clock
          </span>
          <span className="hidden md:inline font-mono text-[10.5px] text-ink-faint tabular-nums">
            Zero FFmpeg · gap {(gapMs / 1000).toFixed(2)}s · AD {(adDurationMs / 1000).toFixed(2)}s
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onTightenCopy}
            className="px-2.5 py-1 text-[11px] font-mono rounded-[3px] border border-pass/45 bg-pass/10 text-pass hover:bg-pass/18 transition-colors cursor-pointer"
          >
            Tighten Copy · 1.00×
          </button>
          {isOverflow && (
            <button
              type="button"
              onClick={onApplyAutoPace}
              className="px-2.5 py-1 text-[11px] font-mono rounded-[3px] border border-tally/45 bg-tally/10 text-tally hover:bg-tally/18 transition-colors cursor-pointer"
              title="Adjusts synthesis pace; values above 1.20x can compress whispered pauses"
            >
              Auto-Pace · {recommendedPace.toFixed(2)}×
            </button>
          )}
        </div>
      </div>

      {/* Dual-track lanes */}
      <div className="grid grid-cols-[92px_1fr] gap-x-3 items-stretch">
        {/* Track labels */}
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

        {/* Clickable ruler + lanes */}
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
          {/* Ruler */}
          <div className="relative h-[16px] flex items-end justify-between font-mono text-[9.5px] text-ink-faint tabular-nums border-b border-line">
            {ticks.map((ms, idx) => (
              <span key={idx}>{ms === 0 ? "0.0s" : `${(ms / 1000).toFixed(1)}s`}</span>
            ))}
            <span
              className="absolute -bottom-[1px] -translate-x-1/2 px-1 bg-panel font-mono text-[9px] text-ink border border-line-strong rounded-[2px] whitespace-nowrap"
              style={{ left: `${gapPct}%` }}
            >
              IN {(gapMs / 1000).toFixed(2)}s
            </span>
          </div>

          {/* A2: Audio Description Track */}
          <div className="relative h-[44px] bg-well border border-line rounded-[2px] overflow-hidden">
            {/* Safe gap shade */}
            <div
              className="absolute inset-y-0 left-0 bg-pass/[0.04]"
              style={{ width: `${gapPct}%` }}
            />
            {adDurationMs > 0 ? (
              <div
                className={`absolute inset-y-[3px] left-0 rounded-[2px] border overflow-hidden ${
                  isOverflow ? "border-fail/70 hatch-collision" : "border-tally/55 bg-tally/[0.08]"
                }`}
                style={{ width: `${adWidthPct}%` }}
              >
                <canvas ref={adCanvasRef} className="w-full h-full block" />
                <span className="absolute top-0.5 left-1.5 font-mono text-[9px] text-ink/90 pointer-events-none tabular-nums">
                  {adDurationMs} ms{isOverflow ? ` (+${Math.abs(deltaMs)} ms overrun)` : ""}
                </span>
              </div>
            ) : (
              <div className="h-full flex items-center pl-3 font-mono text-[10px] text-ink-faint">
                No audio synthesized for this cue yet — click Synthesize Beat
              </div>
            )}
          </div>

          {/* A1: Protected Actor Dialogue Track */}
          <div className="relative h-[44px] bg-well border border-line rounded-[2px] overflow-hidden">
            <div
              className={`absolute inset-y-[3px] rounded-[2px] border overflow-hidden transition-colors duration-100 ${
                actorColliding
                  ? "border-fail bg-fail/45"
                  : actorClean
                    ? "border-pass bg-pass/18"
                    : "border-line-strong hatch-locked"
              }`}
              style={{ left: `${gapPct}%`, width: `${actorWidthPct}%` }}
            >
              <canvas ref={actorCanvasRef} className="w-full h-full block" />
              <span
                className={`absolute top-0.5 left-1.5 font-mono text-[9px] pointer-events-none whitespace-nowrap ${
                  actorColliding
                    ? "text-white font-semibold"
                    : actorClean
                      ? "text-pass"
                      : "text-ink-muted"
                }`}
              >
                {actorColliding
                  ? "COLLISION · TALKING OVER ACTOR"
                  : actorClean
                    ? "CLEAN ENTRY"
                    : `${scene.actorName} · protected`}
              </span>
            </div>
          </div>

          {/* Full-height gap boundary hairline */}
          <div
            className="pointer-events-none absolute top-[16px] bottom-0 w-px border-l border-dashed border-ink/40"
            style={{ left: `${gapPct}%` }}
          />

          {/* Full-height playhead */}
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
