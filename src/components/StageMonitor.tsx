"use client";

import { useEffect, useRef } from "react";
import { EyeOff, Film, ShieldCheck, VolumeX } from "lucide-react";
import { formatSmpte } from "@/audio/broadcastCore.mjs";
import type { CueScene, FrameRate, ViewMode } from "@/types/studio";

interface StageMonitorProps {
  scene: CueScene;
  mode: ViewMode;
  fps: FrameRate;
  adText: string;
  adPeaks: number[];
  actorPeaks: number[];
  elapsedMs: number;
  totalMs: number;
  gapMs: number;
  adDurationMs: number;
  isPlaying: boolean;
  videoUrl?: string | null;
  videoName?: string | null;
  muteVideoElement?: boolean;
  onPickVideo?: () => void;
}

function formatReadableCaption(raw: string): string {
  const emotionMatch = raw.match(/^<([a-z]+)>/i);
  const prefix = emotionMatch ? `[${emotionMatch[1].toLowerCase()}] ` : "";
  const body = raw
    .replace(/<\/?[a-z]+>/gi, "")
    .replace(/\[([A-Z_]+)\]/g, "($1)")
    .replace(/\s+/g, " ")
    .trim();
  return `${prefix}${body}`;
}

export function StageMonitor({
  scene, mode, fps, adText, adPeaks, elapsedMs, totalMs, gapMs, adDurationMs, isPlaying,
  videoUrl, videoName, muteVideoElement = false, onPickVideo,
}: StageMonitorProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const isOverflow = adDurationMs > 0 && adDurationMs > gapMs;
  const inAdWindow = adDurationMs > 0 && elapsedMs <= adDurationMs;
  const inActorWindow = elapsedMs >= gapMs;
  const isCollidingNow = isPlaying && isOverflow && inAdWindow && inActorWindow;
  const narratorActive = isPlaying && inAdWindow;
  const actorActive = isPlaying && inActorWindow;

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !videoUrl) return;
    vid.muted = muteVideoElement || mode === "sdh";
    vid.volume = mode === "theater" ? 0.52 : 0.85;
  }, [mode, muteVideoElement, videoUrl]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !videoUrl) return;
    const targetSec = elapsedMs / 1000;
    if (Math.abs(vid.currentTime - targetSec) > 0.22) {
      try { vid.currentTime = targetSec; } catch { /* loading */ }
    }
    if (isPlaying && vid.paused) void vid.play().catch(() => {});
    else if (!isPlaying && !vid.paused) vid.pause();
  }, [elapsedMs, isPlaying, videoUrl]);

  // Tasteful 60fps noir film storyboard canvas when no custom .MP4 is loaded
  useEffect(() => {
    if (videoUrl || mode === "blindfold") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = 780;
    const h = 326;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const progress = totalMs > 0 ? Math.min(1, elapsedMs / totalMs) : 0;
    const t = progress * 6.5;

    // 1. Deep cinema backdrop
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    if (scene.id === "rooftop-silence") {
      bg.addColorStop(0, "#0b1019");
      bg.addColorStop(1, "#06070a");
    } else if (scene.id === "corridor-footsteps") {
      bg.addColorStop(0, "#101114");
      bg.addColorStop(1, "#060607");
    } else {
      bg.addColorStop(0, "#12100d");
      bg.addColorStop(1, "#060607");
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // 2. Scene-specific cinema perspective & atmospheric lighting
    const vx = w * (0.48 + progress * 0.04);
    const vy = h * 0.48;

    if (scene.id === "rooftop-silence") {
      // Distant Mumbai skyline glow + diagonal monsoon rain streaks
      const glow = ctx.createRadialGradient(w * 0.5, h * 0.65, 10, w * 0.5, h * 0.65, 300);
      glow.addColorStop(0, "rgba(110, 155, 220, 0.14)");
      glow.addColorStop(1, "transparent");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = "#0a0c11";
      const towers = [40, 95, 140, 210, 260, 340, 420, 505, 575, 650, 710];
      towers.forEach((tx, idx) => {
        const th = 55 + ((idx * 37) % 90);
        ctx.fillRect(tx, h - th - 40, 38 + (idx % 3) * 14, th + 40);
      });

      ctx.strokeStyle = "rgba(180, 205, 235, 0.16)";
      ctx.lineWidth = 1;
      for (let i = 0; i < 42; i++) {
        const rx = ((i * 53 + t * 90) % (w + 60)) - 30;
        const ry = ((i * 31 + t * 180) % (h + 40)) - 20;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 5, ry + 16);
        ctx.stroke();
      }
    } else if (scene.id === "corridor-footsteps") {
      // Narrow perspective hallway + flickering overhead fluorescent
      const flicker = isPlaying ? 0.72 + Math.sin(t * 17) * 0.15 : 0.75;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.07)";
      ctx.lineWidth = 1;
      [0, w].forEach((x0) => {
        [0, h].forEach((y0) => {
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.lineTo(vx, vy);
          ctx.stroke();
        });
      });
      const lamp = ctx.createRadialGradient(vx, h * 0.22, 4, vx, h * 0.25, 180);
      lamp.addColorStop(0, `rgba(210, 225, 235, ${0.24 * flicker})`);
      lamp.addColorStop(1, "transparent");
      ctx.fillStyle = lamp;
      ctx.fillRect(0, 0, w, h);

      // Door frame at vanishing point
      ctx.strokeStyle = "rgba(217, 155, 38, 0.28)";
      ctx.strokeRect(vx - 26, vy - 44, 52, 92);
    } else {
      // Varanasi Midnight Platform: sodium-vapor lamps, perspective rails, drifting mist, approaching silhouette
      const lampGlow = ctx.createRadialGradient(w * 0.36, h * 0.26, 4, w * 0.36, h * 0.34, 240);
      lampGlow.addColorStop(0, "rgba(217, 155, 38, 0.28)");
      lampGlow.addColorStop(0.5, "rgba(217, 155, 38, 0.08)");
      lampGlow.addColorStop(1, "transparent");
      ctx.fillStyle = lampGlow;
      ctx.fillRect(0, 0, w, h);

      const lamp2 = ctx.createRadialGradient(w * 0.68, h * 0.30, 2, w * 0.68, h * 0.35, 150);
      lamp2.addColorStop(0, "rgba(217, 155, 38, 0.16)");
      lamp2.addColorStop(1, "transparent");
      ctx.fillStyle = lamp2;
      ctx.fillRect(0, 0, w, h);

      // Platform edge & railway sleepers in perspective
      ctx.strokeStyle = "rgba(217, 155, 38, 0.16)";
      ctx.lineWidth = 1;
      [0.14, 0.36, 0.64, 0.86].forEach((frac) => {
        ctx.beginPath();
        ctx.moveTo(w * frac, h);
        ctx.lineTo(vx + (frac - 0.5) * 44, vy + 18);
        ctx.stroke();
      });

      // Overhead sodium lamp bars
      ctx.fillStyle = "rgba(240, 185, 75, 0.85)";
      ctx.fillRect(w * 0.36 - 16, h * 0.24, 32, 3);
      ctx.fillStyle = "rgba(240, 185, 75, 0.55)";
      ctx.fillRect(w * 0.68 - 10, h * 0.29, 20, 2);

      // Moving shadow silhouette walking slowly down the platform
      const sx = w * (0.37 + progress * 0.07);
      const sy = h * 0.66;
      const scale = 0.88 + progress * 0.18;
      ctx.fillStyle = "#050506";
      ctx.beginPath();
      ctx.arc(sx, sy - 48 * scale, 7 * scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(sx - 10 * scale, sy - 38 * scale);
      ctx.lineTo(sx + 10 * scale, sy - 38 * scale);
      ctx.lineTo(sx + 14 * scale, sy + 20 * scale);
      ctx.lineTo(sx - 14 * scale, sy + 20 * scale);
      ctx.closePath();
      ctx.fill();
    }

    // 3. Subtle integrated audio activity ribbon across horizon
    if (adPeaks.length) {
      const bars = 64;
      const startX = (w - bars * 5) / 2;
      const midY = h * 0.52;
      const activeIdx = adDurationMs > 0 ? Math.floor((elapsedMs / adDurationMs) * bars) : -1;
      for (let i = 0; i < bars; i++) {
        const amp = adPeaks[Math.min(adPeaks.length - 1, i * 2)] ?? 0.12;
        const bh = Math.max(2, amp * 34);
        const lit = isPlaying && i <= activeIdx;
        ctx.fillStyle = isCollidingNow && lit ? "rgba(224,90,90,0.9)" : lit ? "rgba(217,155,38,0.82)" : "rgba(236,236,239,0.12)";
        ctx.fillRect(startX + i * 5, midY - bh / 2, 2, bh);
      }
    }

    // 4. Red edge vignette during active audio collision
    if (isCollidingNow) {
      const alert = ctx.createRadialGradient(w / 2, h / 2, h * 0.25, w / 2, h / 2, w * 0.55);
      alert.addColorStop(0, "transparent");
      alert.addColorStop(1, "rgba(217, 79, 79, 0.28)");
      ctx.fillStyle = alert;
      ctx.fillRect(0, 0, w, h);
    }
  }, [adDurationMs, adPeaks, elapsedMs, isCollidingNow, isPlaying, mode, scene.id, totalMs, videoUrl]);

  const caption =
    inActorWindow && !inAdWindow
      ? `${scene.actorName.toUpperCase()}: ${scene.actorCaption}`
      : formatReadableCaption(adText);

  return (
    <div className="flex-1 min-h-[220px] flex items-center justify-center p-4 lg:p-6 bg-canvas relative overflow-hidden">
      <div
        className={`relative w-full max-w-[820px] aspect-[2.39/1] bg-[#060607] border rounded-[4px] overflow-hidden shadow-2xl transition-colors duration-150 ${
          isCollidingNow ? "border-fail" : "border-line-strong"
        }`}
      >
        {videoUrl ? (
          <video
            ref={videoRef}
            src={videoUrl}
            playsInline
            preload="auto"
            className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-200 ${
              mode === "blindfold" ? "opacity-0" : mode === "theater" ? "opacity-80" : "opacity-100"
            }`}
          />
        ) : (
          mode !== "blindfold" && (
            <>
              <canvas ref={canvasRef} className="absolute inset-0 w-full h-full block" />
              <div className="film-grain absolute inset-0" />
            </>
          )
        )}

        {mode === "blindfold" && (
          <div className="absolute inset-0 bg-[#030304] flex flex-col items-center justify-center gap-2 text-center px-6">
            <EyeOff className="w-5 h-5 text-tally/85" />
            <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink">
              Blindfold QA · Picture Off
            </span>
            <span className="text-[12px] text-ink-muted max-w-md">
              Experience the film as a blind or low-vision viewer. Verify narration paints the visual beat and clears cleanly before {scene.actorName} speaks.
            </span>
          </div>
        )}

        {/* Top broadcast HUD */}
        <div className="absolute top-0 inset-x-0 px-3.5 py-2 bg-gradient-to-b from-black/80 to-transparent flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0 font-mono text-[10px] text-ink-muted">
            <span className="truncate">{videoName ? videoName.toUpperCase() : scene.slugline}</span>
            {videoUrl && (
              <span className="hidden sm:inline-flex items-center gap-1 px-1.5 py-[1px] rounded-[2px] bg-pass/15 border border-pass/35 text-pass text-[9px] shrink-0">
                <ShieldCheck className="w-2.5 h-2.5" /> LOCAL PROXY
              </span>
            )}
            {mode === "sdh" && <VolumeX className="w-3 h-3 text-tally shrink-0" />}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onPickVideo && (
              <button
                type="button"
                onClick={onPickVideo}
                className="btn-detent px-2 py-0.5 rounded-[2px] bg-black/55 border border-line-strong hover:border-tally/60 text-ink-muted hover:text-ink font-mono text-[9.5px] inline-flex items-center gap-1 cursor-pointer"
              >
                <Film className="w-2.5 h-2.5" />
                {videoUrl ? "Swap Clip" : "Load .MP4"}
              </button>
            )}
            <span className="font-mono text-[10px] text-ink-muted tabular-nums">
              {formatSmpte(elapsedMs, fps)} / {formatSmpte(totalMs, fps)} · {fps}p
            </span>
          </div>
        </div>

        {/* Live dual-voice activity indicators (immediately readable even on mute) */}
        <div className="absolute top-10 left-3.5 flex items-center gap-1.5 pointer-events-none">
          <span
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[2px] font-mono text-[9.5px] border transition-colors ${
              narratorActive
                ? isCollidingNow
                  ? "bg-fail/85 border-fail text-white"
                  : "bg-tally/20 border-tally/60 text-tally"
                : "bg-black/55 border-line text-ink-faint"
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${narratorActive ? (isCollidingNow ? "bg-white" : "bg-tally") : "bg-ink-faint/50"}`} />
            AD NARRATOR
          </span>
          <span
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[2px] font-mono text-[9.5px] border transition-colors ${
              actorActive
                ? isCollidingNow
                  ? "bg-fail/85 border-fail text-white"
                  : "bg-pass/20 border-pass/60 text-pass"
                : "bg-black/55 border-line text-ink-faint"
            }`}
          >
            <span className={`w-1.5 h-1.5 rounded-full ${actorActive ? (isCollidingNow ? "bg-white" : "bg-pass") : "bg-ink-faint/50"}`} />
            {scene.actorName.toUpperCase()}
          </span>
        </div>

        {isCollidingNow && (
          <div className="absolute top-10 right-3.5 px-2.5 py-0.5 rounded-[2px] bg-fail/90 text-white font-mono text-[9.5px] tracking-[0.06em] uppercase">
            Collision · Talking over {scene.actorName}
          </div>
        )}

        {mode !== "blindfold" && (
          <div className="absolute bottom-3 inset-x-4 flex justify-center pointer-events-none">
            <div
              className={`max-w-[92%] px-3.5 py-1.5 rounded-[3px] border text-center text-[13px] leading-snug ${
                isCollidingNow
                  ? "bg-fail/30 border-fail/75 text-white"
                  : mode === "sdh"
                    ? "bg-black/92 border-tally/50 text-ink"
                    : "bg-black/78 border-line text-ink/95"
              }`}
              style={{ fontFamily: "var(--font-indic)" }}
            >
              {caption}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
