"use client";

import { useEffect, useRef } from "react";
import { EyeOff, Film, ShieldCheck, VolumeX } from "lucide-react";
import { formatSmpte } from "@/audio/broadcastCore.mjs";
import type { CueScene, FrameRate, ViewMode } from "@/types/studio";

const MODES: { id: ViewMode; label: string; key: string }[] = [
  { id: "master", label: "Master", key: "1" },
  { id: "blindfold", label: "Blindfold", key: "2" },
  { id: "sdh", label: "SDH", key: "3" },
  { id: "theater", label: "Theater", key: "4" },
];

interface StageMonitorProps {
  scene: CueScene;
  mode: ViewMode;
  onChangeMode: (m: ViewMode) => void;
  fps: FrameRate;
  analyser: AnalyserNode | null;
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
  scene, mode, onChangeMode, fps, analyser, adText, adPeaks, elapsedMs, totalMs, gapMs, adDurationMs,
  isPlaying, videoUrl, videoName, muteVideoElement = false, onPickVideo,
}: StageMonitorProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scopeRef = useRef<HTMLCanvasElement | null>(null);
  const smoothBinsRef = useRef<Float32Array>(new Float32Array(48));

  const isOverflow = adDurationMs > 0 && adDurationMs > gapMs;
  const inAdWindow = adDurationMs > 0 && elapsedMs <= adDurationMs;
  const inActorWindow = elapsedMs >= gapMs;
  const isCollidingNow = isPlaying && isOverflow && inAdWindow && inActorWindow;
  const narratorActive = isPlaying && inAdWindow;
  const actorActive = isPlaying && inActorWindow;
  const modeIndex = Math.max(0, MODES.findIndex((m) => m.id === mode));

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

  // Real 60fps Web Audio FFT Spectrum Analyzer (when no .MP4 is loaded)
  useEffect(() => {
    if (videoUrl || mode === "blindfold") return;
    const canvas = scopeRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = 780;
    const h = 326;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const freqBuf = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;
    const bars = 48;
    const smooth = smoothBinsRef.current;
    let raf = 0;

    const draw = () => {
      ctx.clearRect(0, 0, w, h);

      // Subtle broadcast reference grid
      ctx.fillStyle = "#08080a";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(255,255,255,0.045)";
      ctx.lineWidth = 1;
      for (let gx = 1; gx < 6; gx++) {
        const x = (w / 6) * gx;
        ctx.beginPath(); ctx.moveTo(x, 42); ctx.lineTo(x, h - 54); ctx.stroke();
      }
      for (let gy = 1; gy <= 3; gy++) {
        const y = 42 + ((h - 96) / 4) * gy;
        ctx.beginPath(); ctx.moveTo(28, y); ctx.lineTo(w - 28, y); ctx.stroke();
      }

      // Broadcast safe-action corner marks
      ctx.strokeStyle = "rgba(255,255,255,0.12)";
      const m = 22, len = 10;
      ctx.beginPath();
      ctx.moveTo(m, m + len); ctx.lineTo(m, m); ctx.lineTo(m + len, m);
      ctx.moveTo(w - m - len, m); ctx.lineTo(w - m, m); ctx.lineTo(w - m, m + len);
      ctx.moveTo(m, h - m - len); ctx.lineTo(m, h - m); ctx.lineTo(m + len, h - m);
      ctx.moveTo(w - m - len, h - m); ctx.lineTo(w - m, h - m); ctx.lineTo(w - m, h - m - len);
      ctx.stroke();

      if (isPlaying && mode !== "sdh" && analyser && freqBuf) {
        analyser.getByteFrequencyData(freqBuf);
      }

      const padX = 56;
      const plotW = w - padX * 2;
      const baseY = h * 0.62;
      const maxBarH = h * 0.34;
      const step = plotW / bars;
      const barW = Math.max(3, step * 0.56);

      let anyEnergy = false;
      for (let i = 0; i < bars; i++) {
        let target = 0;
        if (isPlaying && mode !== "sdh" && freqBuf) {
          const binIdx = Math.min(freqBuf.length - 1, Math.floor((i / bars) * (freqBuf.length * 0.65)));
          target = freqBuf[binIdx] / 255;
        } else if (adPeaks.length) {
          // Static stem spectral envelope preview when paused
          const pIdx = Math.min(adPeaks.length - 1, Math.floor((i / bars) * adPeaks.length));
          target = (adPeaks[pIdx] ?? 0.08) * 0.32;
        }

        smooth[i] = target > smooth[i]
          ? smooth[i] + (target - smooth[i]) * 0.45
          : smooth[i] * 0.86;
        if (smooth[i] > 0.01) anyEnergy = true;

        const bh = Math.max(2, smooth[i] * maxBarH);
        const x = padX + i * step;

        ctx.fillStyle = isCollidingNow
          ? "rgba(217, 79, 79, 0.88)"
          : isPlaying
            ? "rgba(217, 155, 38, 0.84)"
            : "rgba(152, 152, 162, 0.28)";
        ctx.fillRect(x, baseY - bh, barW, bh);

        // Subtle mirrored floor reflection
        ctx.fillStyle = isCollidingNow
          ? "rgba(217, 79, 79, 0.22)"
          : isPlaying
            ? "rgba(217, 155, 38, 0.16)"
            : "rgba(152, 152, 162, 0.08)";
        ctx.fillRect(x, baseY + 2, barW, Math.max(1, bh * 0.28));
      }

      // Horizon zero-line
      ctx.fillStyle = "rgba(255,255,255,0.12)";
      ctx.fillRect(padX, baseY, plotW, 1);

      if (isPlaying || anyEnergy) {
        raf = requestAnimationFrame(draw);
      }
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [adPeaks, analyser, isCollidingNow, isPlaying, mode, videoUrl]);

  const caption =
    inActorWindow && !inAdWindow
      ? `${scene.actorName.toUpperCase()}: ${scene.actorCaption}`
      : formatReadableCaption(adText);

  return (
    <div className="flex-1 min-h-[240px] flex items-center justify-center p-4 lg:p-5 bg-canvas relative overflow-hidden">
      <div
        className={`relative w-full max-w-[860px] aspect-[2.39/1] bg-[#060607] border rounded-[5px] overflow-hidden shadow-2xl transition-colors duration-150 ${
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
          mode !== "blindfold" && <canvas ref={scopeRef} className="absolute inset-0 w-full h-full block" />
        )}

        {mode === "blindfold" && (
          <div className="absolute inset-0 bg-[#030304] flex flex-col items-center justify-center gap-2 text-center px-6">
            <EyeOff className="w-5 h-5 text-tally/85" />
            <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink">
              Blindfold QA · Picture Off
            </span>
            <span className="text-[12px] text-ink-muted max-w-md">
              Audition the film by ear alone — verify narration paints the scene and clears cleanly before {scene.actorName} speaks.
            </span>
          </div>
        )}

        {/* Top broadcast HUD + integrated mode switcher (eliminates extra stacked toolbar) */}
        <div className="absolute top-0 inset-x-0 px-3.5 py-2 bg-gradient-to-b from-black/85 to-transparent flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0 font-mono text-[10px] text-ink-muted">
            <span className="truncate">{videoName ? videoName.toUpperCase() : scene.slugline}</span>
            {videoUrl ? (
              <span className="hidden sm:inline-flex items-center gap-1 px-1.5 py-[1px] rounded-[2px] bg-pass/15 border border-pass/35 text-pass text-[9px] shrink-0">
                <ShieldCheck className="w-2.5 h-2.5" /> LOCAL PROXY
              </span>
            ) : (
              <span className="hidden sm:inline text-ink-faint text-[9px]">· REALTIME FFT SCOPE</span>
            )}
            {mode === "sdh" && <VolumeX className="w-3 h-3 text-tally shrink-0" />}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <nav aria-label="Monitor mode" className="hidden sm:grid relative grid-cols-4 w-[240px] bg-black/75 border border-line-strong rounded-[3px] p-0.5">
              <div
                aria-hidden="true"
                className="rail-thumb pointer-events-none absolute top-0.5 bottom-0.5 left-0.5 w-[calc(25%-1px)] bg-raised border border-line-strong rounded-[2px]"
                style={{ transform: `translateX(${modeIndex * 100}%)` }}
              />
              {MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChangeMode(m.id)}
                  className={`relative z-10 py-0.5 text-[9.5px] font-mono cursor-pointer transition-colors ${mode === m.id ? "text-ink" : "text-ink-muted hover:text-ink"}`}
                  title={`Shortcut: ${m.key}`}
                >
                  {m.label}
                </button>
              ))}
            </nav>

            {onPickVideo && (
              <button
                type="button"
                onClick={onPickVideo}
                className="btn-detent px-2 py-0.5 rounded-[3px] bg-black/70 border border-line-strong hover:border-tally/60 text-ink-muted hover:text-ink font-mono text-[9.5px] inline-flex items-center gap-1 cursor-pointer"
              >
                <Film className="w-2.5 h-2.5" />
                {videoUrl ? "Swap .MP4" : "Load .MP4"}
              </button>
            )}
          </div>
        </div>

        {/* Live dual-voice LEDs + SMPTE counter */}
        <div className="absolute top-10 inset-x-3.5 flex items-center justify-between gap-2 pointer-events-none">
          <div className="flex items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[2px] font-mono text-[9.5px] border transition-colors ${
                narratorActive
                  ? isCollidingNow
                    ? "bg-fail/85 border-fail text-white"
                    : "bg-tally/20 border-tally/60 text-tally"
                  : "bg-black/60 border-line text-ink-faint"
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
                  : "bg-black/60 border-line text-ink-faint"
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${actorActive ? (isCollidingNow ? "bg-white" : "bg-pass") : "bg-ink-faint/50"}`} />
              {scene.actorName.toUpperCase()}
            </span>
          </div>

          {isCollidingNow ? (
            <span className="px-2.5 py-0.5 rounded-[2px] bg-fail/90 text-white font-mono text-[9.5px] tracking-[0.06em] uppercase">
              Collision · Talking over {scene.actorName}
            </span>
          ) : (
            <span className="font-mono text-[10px] text-ink-faint tabular-nums">
              {formatSmpte(elapsedMs, fps)} / {formatSmpte(totalMs, fps)} · {fps}p
            </span>
          )}
        </div>

        {mode !== "blindfold" && (
          <div className="absolute bottom-3 inset-x-4 flex justify-center pointer-events-none">
            <div
              className={`max-w-[92%] px-3.5 py-1.5 rounded-[3px] border text-center text-[13px] leading-snug ${
                isCollidingNow
                  ? "bg-fail/30 border-fail/75 text-white"
                  : mode === "sdh"
                    ? "bg-black/92 border-tally/50 text-ink"
                    : "bg-black/80 border-line text-ink/95"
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
