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

function SceneBackdrop({
  sceneId,
  inCollision,
  isPlaying,
  elapsedMs,
  muted,
}: {
  sceneId: string;
  inCollision: boolean;
  isPlaying: boolean;
  elapsedMs: number;
  muted: boolean;
}) {
  const accent = inCollision ? "#d94f4f" : "#d99b26";
  const drift = isPlaying ? Math.min(34, (elapsedMs / 8000) * 34) : 0;

  if (sceneId === "corridor-footsteps") {
    const flicker = isPlaying && Math.sin(elapsedMs * 0.045) > 0.72 ? 0.25 : 0.65;
    return (
      <svg aria-hidden="true" viewBox="0 0 920 385" className="absolute inset-0 w-full h-full pointer-events-none" preserveAspectRatio="xMidYMid slice">
        <defs>
          <radialGradient id="tubeGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={inCollision ? "#d94f4f" : "#d4d8dc"} stopOpacity={isPlaying ? "0.18" : "0.11"} />
            <stop offset="100%" stopColor="#0d0e10" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="920" height="385" fill="#0b0c0e" />
        {/* Corridor vanishing box */}
        <polygon points="0,0 320,126 320,256 0,385" fill="#111216" />
        <polygon points="920,0 600,126 600,256 920,385" fill="#101115" />
        <rect x="320" y="126" width="280" height="130" fill="#08090b" stroke="#222329" />
        {/* Overhead fluorescent fixtures */}
        <ellipse cx="460" cy="80" rx="180" ry="70" fill="url(#tubeGlow)" opacity={flicker} />
        <rect x="395" y="42" width="130" height="4" fill="#d4d8dc" opacity={flicker} />
        <rect x="424" y="96" width="72" height="3" fill={accent} opacity="0.55" />
        {/* Side doors + perspective baseboards */}
        <line x1="0" y1="385" x2="320" y2="256" stroke="#262830" strokeWidth="1.2" />
        <line x1="920" y1="385" x2="600" y2="256" stroke="#262830" strokeWidth="1.2" />
        <polygon points="658,150 742,102 742,326 658,284" fill="#0c0d10" stroke="#272932" />
        {/* Crack of warm light under right door */}
        <line x1="658" y1="284" x2="742" y2="326" stroke={accent} strokeWidth="1.6" opacity={muted ? "0.2" : "0.7"} />
        {/* Far doorway shadow */}
        <rect x="442" y="168" width="36" height="88" fill="#040405" stroke="#1e2026" />
        <circle cx="471" cy="214" r="2" fill={accent} opacity="0.7" />
      </svg>
    );
  }

  if (sceneId === "rooftop-dawn") {
    const rainDrops = [70, 145, 220, 290, 360, 440, 520, 610, 690, 775, 845];
    return (
      <svg aria-hidden="true" viewBox="0 0 920 385" className="absolute inset-0 w-full h-full pointer-events-none" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="dawnSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#12141a" />
            <stop offset="65%" stopColor="#1a1c22" />
            <stop offset="100%" stopColor="#0f1013" />
          </linearGradient>
          <radialGradient id="roofLamp" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={accent} stopOpacity={isPlaying ? "0.2" : "0.14"} />
            <stop offset="100%" stopColor="#0f1013" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="920" height="385" fill="url(#dawnSky)" />
        {/* Distant skyline blocks */}
        <path d="M0,248 L65,248 L65,184 L128,184 L128,220 L195,220 L195,152 L252,152 L252,232 L338,232 L338,168 L398,168 L398,214 L490,214 L490,144 L548,144 L548,226 L632,226 L632,172 L712,172 L712,216 L798,216 L798,162 L855,162 L855,244 L920,244 L920,385 L0,385 Z" fill="#0b0c0f" />
        {/* Overhead tank silhouette */}
        <rect x="198" y="122" width="48" height="22" fill="#0b0c0f" />
        <line x1="205" y1="144" x2="205" y2="154" stroke="#181a20" strokeWidth="2" />
        <line x1="239" y1="144" x2="239" y2="154" stroke="#181a20" strokeWidth="2" />
        {/* Foreground wet concrete parapet */}
        <rect x="0" y="264" width="920" height="121" fill="#090a0c" />
        <line x1="0" y1="264" x2="920" y2="264" stroke="#2c2e36" strokeWidth="1.5" />
        {/* Single warm lamp dimming during scene */}
        <ellipse cx="706" cy="242" rx="110" ry="64" fill="url(#roofLamp)" opacity={muted ? "0.22" : isPlaying ? Math.max(0.12, 1 - elapsedMs / 9000) : 0.85} />
        <rect x="698" y="236" width="16" height="28" fill="#181a20" stroke="#2e3038" />
        <rect x="701" y="241" width="10" height="11" fill={accent} opacity={muted ? "0.25" : "0.72"} />
        {/* Light monsoon rain streaks */}
        {rainDrops.map((rx, i) => {
          const yShift = isPlaying ? ((elapsedMs * 0.16 + i * 47) % 210) : (i * 31) % 190;
          return (
            <line
              key={rx}
              x1={rx}
              y1={yShift}
              x2={rx - 14}
              y2={yShift + 38}
              stroke="#9ea6b5"
              strokeWidth="0.9"
              opacity={muted ? "0.1" : "0.22"}
            />
          );
        })}
      </svg>
    );
  }

  // Default: Varanasi station platform
  return (
    <svg aria-hidden="true" viewBox="0 0 920 385" className="absolute inset-0 w-full h-full pointer-events-none" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#141518" />
          <stop offset="58%" stopColor="#0e0f12" />
          <stop offset="100%" stopColor="#08080a" />
        </linearGradient>
        <radialGradient id="lamp1" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={accent} stopOpacity={isPlaying ? "0.24" : "0.14"} />
          <stop offset="100%" stopColor="#0d0e10" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="lamp2" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ececef" stopOpacity="0.1" />
          <stop offset="100%" stopColor="#0d0e10" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="920" height="385" fill="url(#sky)" />
      <polygon points="0,0 920,0 640,128 280,128" fill="#101114" opacity="0.9" />
      <line x1="0" y1="2" x2="310" y2="146" stroke="#222328" strokeWidth="1.5" />
      <line x1="920" y1="2" x2="610" y2="146" stroke="#222328" strokeWidth="1.5" />
      <ellipse cx="320" cy="145" rx="145" ry="110" fill="url(#lamp1)" />
      <ellipse cx="600" cy="150" rx="110" ry="82" fill="url(#lamp2)" />
      <rect x="304" y="102" width="32" height="3" fill={accent} opacity="0.72" />
      <rect x="588" y="114" width="24" height="2" fill="#d4d4d8" opacity="0.45" />
      <line x1="0" y1="252" x2="920" y2="252" stroke="#1f2024" strokeWidth="1" />
      <polygon points="0,252 405,252 448,385 0,385" fill="#0b0c0e" />
      <line x1="405" y1="252" x2="310" y2="385" stroke="#24252b" strokeWidth="1.2" />
      <line x1="468" y1="252" x2="545" y2="385" stroke="#24252b" strokeWidth="1.2" />
      <line x1="510" y1="252" x2="720" y2="385" stroke="#1d1e23" strokeWidth="1" />
      <g opacity={muted ? "0.28" : "0.78"} transform={`translate(${drift}, 0)`}>
        <ellipse cx="362" cy="196" rx="7" ry="8" fill="#050506" />
        <path d="M350 206 C350 204 374 204 374 206 L378 268 L370 268 L368 308 L356 308 L354 268 L346 268 Z" fill="#050506" />
      </g>
    </svg>
  );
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

    ctx.fillStyle = mode === "blindfold" ? "rgba(217, 155, 38, 0.24)" : "rgba(236, 236, 239, 0.14)";
    ctx.fillRect(0, mid - 0.5, w, 1);

    for (let i = 0; i < bars; i++) {
      const srcIdx = Math.min(
        Math.max(0, activeBars.length - 1),
        Math.floor((i / bars) * activeBars.length)
      );
      const amp = activeBars.length ? activeBars[srcIdx] : 0.06;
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

  const captionCue = inActor ? `[${scene.actorName}]` : extractCuePrefix(adText);
  const captionBody = inActor ? scene.actorCaption : stripMarkup(adText);

  const modeReadout =
    mode === "master"
      ? "MASTER · 2.39:1"
      : mode === "blindfold"
        ? "BLINDFOLD · PICTURE OFF"
        : mode === "sdh"
          ? "SDH · MUTED · MIB §3.2"
          : "THEATER · 320 HZ BED";

  return (
    <div
      className="relative flex-1 min-h-[250px] w-full flex items-center justify-center overflow-hidden border-b border-line"
      style={{
        backgroundColor: mode === "blindfold" ? "#020202" : "#070708",
        boxShadow: inCollision ? "inset 0 0 0 1px rgba(217, 79, 79, 0.85)" : "none",
      }}
    >
      <div
        className="relative w-full max-w-[920px] aspect-[2.39/1] mx-4 flex flex-col justify-between overflow-hidden transition-colors duration-300"
        style={{
          backgroundColor: mode === "blindfold" ? "#020202" : "#0d0e10",
          border: mode === "blindfold" ? "1px solid #161618" : "1px solid #242428",
        }}
      >
        {mode !== "blindfold" && (
          <>
            <SceneBackdrop
              sceneId={scene.id}
              inCollision={inCollision}
              isPlaying={isPlaying}
              elapsedMs={elapsedMs}
              muted={mode === "sdh"}
            />
            <div className="film-grain absolute inset-0" />
          </>
        )}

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
                  ? `CLEAN ENTRY · ${scene.actorName.toUpperCase()} SPEAKS`
                  : isOverflow
                    ? "PRESS PLAY TO HEAR OVERLAP PAST GAP LIMIT"
                    : "PICTURE DARK · SCENE DELIVERED BY EAR"}
            </span>
          )}
        </div>

        <div className="relative z-10 flex justify-center px-4 pb-3.5">
          <div
            className="max-w-[82%] px-3.5 py-1.5 rounded-[3px] border text-center transition-all duration-200"
            style={{
              backgroundColor: mode === "sdh" ? "rgba(8,8,10,0.96)" : "rgba(8,8,10,0.82)",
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

        <span className="pointer-events-none absolute top-0 left-0 w-2.5 h-2.5 border-t border-l border-white/25" />
        <span className="pointer-events-none absolute top-0 right-0 w-2.5 h-2.5 border-t border-r border-white/25" />
        <span className="pointer-events-none absolute bottom-0 left-0 w-2.5 h-2.5 border-b border-l border-white/25" />
        <span className="pointer-events-none absolute bottom-0 right-0 w-2.5 h-2.5 border-b border-r border-white/25" />
      </div>
    </div>
  );
}
