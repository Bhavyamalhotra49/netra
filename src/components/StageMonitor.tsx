"use client";

import { useEffect, useRef } from "react";
import type { CueScene, ViewMode } from "@/types/studio";
import { extractCuePrefix, formatTimecode, stripMarkup } from "@/lib/wavPeaks";

interface StageMonitorProps {
  scene: CueScene;
  mode: ViewMode;
  adText: string;
  adPeaks: number[];
  actorPeaks: number[];
  elapsedMs: number;
  totalMs: number;
  gapMs: number;
  adDurationMs: number;
  isPlaying: boolean;
}

export function StageMonitor({
  scene,
  mode,
  adText,
  adPeaks,
  actorPeaks,
  elapsedMs,
  totalMs,
  gapMs,
  adDurationMs,
  isPlaying,
}: StageMonitorProps) {
  const scopeRef = useRef<HTMLCanvasElement | null>(null);
  const inCollision = elapsedMs >= gapMs && adDurationMs > gapMs && elapsedMs <= adDurationMs;
  const inActor = elapsedMs >= gapMs;
  const isOverflow = adDurationMs > gapMs;

  useEffect(() => {
    const canvas = scopeRef.current;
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

    const bars = mode === "blindfold" ? 96 : 64;
    const mid = h / 2;
    const step = w / bars;
    const barW = mode === "blindfold" ? Math.max(1.5, step * 0.44) : Math.max(1.5, step * 0.5);
    const activeBars = inActor && actorPeaks.length > 0 ? actorPeaks : adPeaks;
    const progress = adDurationMs > 0 ? Math.min(1, elapsedMs / adDurationMs) : 0;

    // Hairline acoustic datum
    ctx.fillStyle = mode === "blindfold" ? "rgba(217, 155, 38, 0.24)" : "rgba(236, 236, 239, 0.14)";
    ctx.fillRect(0, mid - 0.5, w, 1);

    for (let i = 0; i < bars; i++) {
      const srcIdx = Math.min(
        Math.max(0, activeBars.length - 1),
        Math.floor((i / bars) * activeBars.length)
      );
      const amp = activeBars.length ? activeBars[srcIdx] : 0.08;
      const pulse = isPlaying ? 0.65 + 0.35 * Math.sin(elapsedMs * 0.014 + i * 0.45) : 1;
      const bh = Math.max(2, amp * h * (mode === "blindfold" ? 0.86 : 0.62) * pulse);
      const x = i * step + (step - barW) / 2;

      if (mode === "sdh") {
        ctx.fillStyle = "rgba(152, 152, 162, 0.18)";
      } else if (inCollision) {
        ctx.fillStyle = "#d94f4f";
      } else if (inActor) {
        ctx.fillStyle = "#2ea07a";
      } else if (i / bars <= progress) {
        ctx.fillStyle = mode === "blindfold" ? "#e5a93c" : "#d99b26";
      } else {
        ctx.fillStyle = mode === "blindfold" ? "rgba(217, 155, 38, 0.18)" : "rgba(236, 236, 239, 0.15)";
      }

      ctx.fillRect(x, mid - bh / 2, barW, bh);
    }
  }, [adPeaks, actorPeaks, elapsedMs, adDurationMs, inActor, inCollision, mode, isPlaying]);

  const captionCue = inActor ? `[${scene.actorName}, startled]` : extractCuePrefix(adText);
  const captionBody = inActor ? scene.actorCaption : stripMarkup(adText);

  const modeReadout =
    mode === "master"
      ? "MASTER MONITOR · 2.39:1"
      : mode === "blindfold"
        ? "BLINDFOLD · PICTURE OFF · AD ONLY"
        : mode === "sdh"
          ? "SDH MONITOR · AUDIO MUTED · MIB §3.2"
          : "THEATER EAR · 320 HZ ROOM BED";

  return (
    <div
      className="relative flex-1 min-h-[250px] w-full flex items-center justify-center overflow-hidden border-b border-line"
      style={{
        backgroundColor: mode === "blindfold" ? "#020202" : "#070708",
        boxShadow: inCollision ? "inset 0 0 0 1px rgba(217, 79, 79, 0.85)" : "none",
      }}
    >
      {/* 2.39:1 CinemaScope reference frame */}
      <div
        className="relative w-full max-w-[920px] aspect-[2.39/1] mx-4 flex flex-col justify-between overflow-hidden transition-colors duration-300"
        style={{
          backgroundColor: mode === "blindfold" ? "#020202" : "#0d0e10",
          border: mode === "blindfold" ? "1px solid #161618" : "1px solid #242428",
        }}
      >
        {/* Atmospheric monochrome platform storyboard (hidden in Blindfold) */}
        {mode !== "blindfold" && (
          <>
            <svg
              aria-hidden="true"
              viewBox="0 0 920 385"
              className="absolute inset-0 w-full h-full pointer-events-none"
              preserveAspectRatio="xMidYMid slice"
            >
              <defs>
                <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#141518" />
                  <stop offset="58%" stopColor="#0e0f12" />
                  <stop offset="100%" stopColor="#08080a" />
                </linearGradient>
                <radialGradient id="lamp1" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor={inCollision ? "#d94f4f" : "#d99b26"} stopOpacity={isPlaying ? "0.24" : "0.14"} />
                  <stop offset="100%" stopColor="#0d0e10" stopOpacity="0" />
                </radialGradient>
                <radialGradient id="lamp2" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#ececef" stopOpacity="0.10" />
                  <stop offset="100%" stopColor="#0d0e10" stopOpacity="0" />
                </radialGradient>
              </defs>
              <rect width="920" height="385" fill="url(#sky)" />
              {/* Canopy rafters */}
              <polygon points="0,0 920,0 640,128 280,128" fill="#101114" opacity="0.9" />
              <line x1="0" y1="2" x2="310" y2="146" stroke="#222328" strokeWidth="1.5" />
              <line x1="920" y1="2" x2="610" y2="146" stroke="#222328" strokeWidth="1.5" />
              {/* Overhead sodium light cones */}
              <ellipse cx="320" cy="145" rx="145" ry="110" fill="url(#lamp1)" />
              <ellipse cx="600" cy="150" rx="110" ry="82" fill="url(#lamp2)" />
              <rect x="304" y="102" width="32" height="3" fill={inCollision ? "#d94f4f" : "#d99b26"} opacity="0.72" />
              <rect x="588" y="114" width="24" height="2" fill="#d4d4d8" opacity="0.45" />
              {/* Horizon platform + vanishing tracks */}
              <line x1="0" y1="252" x2="920" y2="252" stroke="#1f2024" strokeWidth="1" />
              <polygon points="0,252 405,252 448,385 0,385" fill="#0b0c0e" />
              <line x1="405" y1="252" x2="310" y2="385" stroke="#24252b" strokeWidth="1.2" />
              <line x1="468" y1="252" x2="545" y2="385" stroke="#24252b" strokeWidth="1.2" />
              <line x1="510" y1="252" x2="720" y2="385" stroke="#1d1e23" strokeWidth="1" />
              {/* Quiet standing silhouette at platform edge */}
              <g
                opacity={mode === "sdh" ? "0.28" : "0.78"}
                transform={`translate(${isPlaying ? Math.min(34, (elapsedMs / 8000) * 34) : 0}, 0)`}
              >
                <ellipse cx="362" cy="196" rx="7" ry="8" fill="#050506" />
                <path d="M350 206 C350 204 374 204 374 206 L378 268 L370 268 L368 308 L356 308 L354 268 L346 268 Z" fill="#050506" />
              </g>
              {/* Framing reticle hairlines */}
              <line x1="460" y1="0" x2="460" y2="10" stroke="rgba(255,255,255,0.16)" />
              <line x1="460" y1="375" x2="460" y2="385" stroke="rgba(255,255,255,0.16)" />
              <line x1="0" y1="192" x2="10" y2="192" stroke="rgba(255,255,255,0.16)" />
              <line x1="910" y1="192" x2="920" y2="192" stroke="rgba(255,255,255,0.16)" />
            </svg>
            <div className="film-grain absolute inset-0" />
          </>
        )}

        {/* Top monitor metadata bar */}
        <div
          className="relative z-10 flex items-center justify-between px-4 py-2.5 font-mono text-[10px] tracking-[0.06em]"
          style={{ opacity: mode === "blindfold" ? 0.35 : 0.9 }}
        >
          <div className="flex items-center gap-3 text-ink-muted">
            <span className="text-ink font-medium">{scene.slugline}</span>
            <span className="hidden sm:inline text-ink-faint">{modeReadout}</span>
          </div>
          <div className="flex items-center gap-2 tabular-nums">
            <span className={inCollision ? "text-fail font-semibold" : inActor ? "text-pass" : "text-ink"}>
              {formatTimecode(elapsedMs)}
            </span>
            <span className="text-ink-faint">/</span>
            <span className="text-ink-muted">{formatTimecode(totalMs)}</span>
          </div>
        </div>

        {/* Center optical acoustic horizon */}
        <div className="relative z-10 flex flex-col items-center justify-center px-8 my-auto">
          <canvas
            ref={scopeRef}
            className={mode === "blindfold" ? "w-full max-w-[660px] h-[96px]" : "w-full max-w-[520px] h-[52px] opacity-85"}
          />
          {mode === "blindfold" && (
            <span className="mt-3 font-mono text-[10px] tracking-[0.14em] text-ink-faint">
              {inCollision
                ? "OVERLAP DETECTED · AD SPEAKS OVER ACTOR"
                : inActor
                  ? `CLEAN ENTRY · ${scene.actorName.toUpperCase()} ON SCREEN`
                  : isOverflow
                    ? "PRESS PLAY TO HEAR OVERLAP PAST GAP LIMIT"
                    : "PICTURE DARK · LISTENER EXPERIENCES SCENE BY EAR"}
            </span>
          )}
        </div>

        {/* Lower-third MIB-2026 mixed-case caption box */}
        <div className="relative z-10 flex justify-center px-4 pb-3.5">
          <div
            className="max-w-[82%] px-3.5 py-1.5 rounded-[3px] border text-center transition-all duration-200"
            style={{
              backgroundColor: mode === "sdh" ? "rgba(8,8,10,0.96)" : "rgba(8,8,10,0.78)",
              borderColor: inCollision
                ? "rgba(217, 79, 79, 0.72)"
                : mode === "sdh"
                  ? "#3c3c44"
                  : "rgba(255,255,255,0.09)",
              fontSize: mode === "sdh" ? "16px" : "13.5px",
              opacity: mode === "blindfold" ? 0.2 : 1,
              fontFamily: "var(--font-indic)",
            }}
          >
            <em className={inCollision ? "text-fail mr-1.5" : "text-tally mr-1.5"}>{captionCue}</em>
            <span className="text-ink leading-relaxed">{captionBody || "Cue empty"}</span>
          </div>
        </div>

        {/* Discrete corner crop ticks */}
        <span className="pointer-events-none absolute top-0 left-0 w-2.5 h-2.5 border-t border-l border-white/25" />
        <span className="pointer-events-none absolute top-0 right-0 w-2.5 h-2.5 border-t border-r border-white/25" />
        <span className="pointer-events-none absolute bottom-0 left-0 w-2.5 h-2.5 border-b border-l border-white/25" />
        <span className="pointer-events-none absolute bottom-0 right-0 w-2.5 h-2.5 border-b border-r border-white/25" />
      </div>
    </div>
  );
}
