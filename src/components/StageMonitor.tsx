"use client";

import { useEffect, useRef, useState } from "react";
import { EyeOff, Film, Loader2, ShieldCheck, Sparkles, VolumeX } from "lucide-react";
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
  hasApiKey?: boolean;
  isDescribingFrame?: boolean;
  onPickVideo?: () => void;
  onDropVideo?: (file: File) => void;
  onDescribeFrame?: (imageDataUrl: string) => void;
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
  isPlaying, videoUrl, videoName, muteVideoElement = false, hasApiKey = false, isDescribingFrame = false,
  onPickVideo, onDropVideo, onDescribeFrame,
}: StageMonitorProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scopeRef = useRef<HTMLCanvasElement | null>(null);
  const smoothBinsRef = useRef<Float32Array>(new Float32Array(44));
  const [isDragOver, setIsDragOver] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const activeVideoUrl = videoUrl && !videoFailed ? videoUrl : null;

  useEffect(() => {
    setVideoFailed(false);
  }, [videoUrl]);

  const isOverflow = adDurationMs > 0 && adDurationMs > gapMs;
  const inAdWindow = adDurationMs > 0 && elapsedMs <= adDurationMs;
  const inActorWindow = elapsedMs >= gapMs;
  const isCollidingNow = isPlaying && isOverflow && inAdWindow && inActorWindow;

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !activeVideoUrl) return;
    vid.muted = muteVideoElement || mode === "sdh";
    vid.volume = mode === "theater" ? 0.52 : 0.85;
  }, [activeVideoUrl, mode, muteVideoElement]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !activeVideoUrl) return;
    const dur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 10;
    const targetSec = Math.min(Math.max(0, dur - 0.05), elapsedMs / 1000);
    if (Math.abs(vid.currentTime - targetSec) > 0.22) {
      try { vid.currentTime = targetSec; } catch { /* loading */ }
    }
    if (isPlaying && vid.paused && elapsedMs / 1000 < dur - 0.08) void vid.play().catch(() => {});
    else if ((!isPlaying || elapsedMs / 1000 >= dur - 0.08) && !vid.paused) vid.pause();
  }, [activeVideoUrl, elapsedMs, isPlaying]);

  const handleCaptureFrame = () => {
    const vid = videoRef.current;
    if (!vid || !onDescribeFrame || vid.videoWidth === 0 || vid.videoHeight === 0) return;
    const targetW = Math.min(640, vid.videoWidth);
    const targetH = Math.max(1, Math.round((vid.videoHeight / vid.videoWidth) * targetW));
    const offscreen = document.createElement("canvas");
    offscreen.width = targetW;
    offscreen.height = targetH;
    const ctx = offscreen.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(vid, 0, 0, targetW, targetH);
    const dataUrl = offscreen.toDataURL("image/jpeg", 0.78);
    onDescribeFrame(dataUrl);
  };

  useEffect(() => {
    if (activeVideoUrl || mode === "blindfold") return;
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
    const bars = 44;
    const smooth = smoothBinsRef.current;
    let raf = 0;

    const draw = () => {
      ctx.fillStyle = "#0e0e10";
      ctx.fillRect(0, 0, w, h);

      if (isPlaying && mode !== "sdh" && analyser && freqBuf) {
        analyser.getByteFrequencyData(freqBuf);
      }

      const padX = 110;
      const plotW = w - padX * 2;
      const midY = h * 0.45;
      const maxHalfH = h * 0.24;
      const step = plotW / bars;
      const barW = 3;

      let activeEnergy = false;
      for (let i = 0; i < bars; i++) {
        let target = 0;
        if (isPlaying && mode !== "sdh" && freqBuf) {
          const binIdx = Math.min(freqBuf.length - 1, Math.floor((i / bars) * (freqBuf.length * 0.6)));
          target = freqBuf[binIdx] / 255;
        } else if (adPeaks.length) {
          const pIdx = Math.min(adPeaks.length - 1, Math.floor((i / bars) * adPeaks.length));
          target = (adPeaks[pIdx] ?? 0.08) * 0.28;
        }

        smooth[i] = target > smooth[i]
          ? smooth[i] + (target - smooth[i]) * 0.45
          : smooth[i] * 0.85;
        if (smooth[i] > 0.01) activeEnergy = true;

        const halfH = Math.max(2, smooth[i] * maxHalfH);
        const x = padX + i * step + (step - barW) / 2;

        ctx.fillStyle = isCollidingNow
          ? "#e05252"
          : isPlaying
            ? "#e8844f"
            : "rgba(255, 255, 255, 0.22)";
        ctx.beginPath();
        ctx.roundRect(x, midY - halfH, barW, halfH * 2, 2);
        ctx.fill();
      }

      if (isPlaying || activeEnergy) {
        raf = requestAnimationFrame(draw);
      }
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [activeVideoUrl, adPeaks, analyser, isCollidingNow, isPlaying, mode]);

  const caption =
    inActorWindow && !inAdWindow
      ? `${scene.actorName}: ${scene.actorCaption}`
      : formatReadableCaption(adText);

  return (
    <div className="flex-1 min-h-[240px] flex flex-col items-center justify-center px-5 py-4 bg-canvas">
      <div className="w-full max-w-[820px] flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[13px] font-semibold text-ink truncate">
              {videoName ? videoName : scene.title}
            </span>
            {videoName && activeVideoUrl && (
              <span className="inline-flex items-center gap-1 text-[11px] text-pass font-medium shrink-0">
                <ShieldCheck className="w-3.5 h-3.5" /> Local only
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeVideoUrl && onDescribeFrame && (
              <button
                type="button"
                disabled={!hasApiKey || isDescribingFrame}
                onClick={handleCaptureFrame}
                className="btn-detent px-2.5 py-1 rounded-full bg-tally/12 hover:bg-tally/20 text-tally text-[11.5px] font-medium inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer"
                title="Capture this single frame locally and draft visual Audio Description"
              >
                {isDescribingFrame ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                {isDescribingFrame ? "Describing Frame..." : "Describe Frame"}
              </button>
            )}

            <div className="flex items-center bg-well rounded-full p-0.5 text-[11.5px] font-medium">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onChangeMode(m.id)}
                  title={`Shortcut: ${m.key}`}
                  className={`px-2.5 py-0.5 rounded-full cursor-pointer transition-colors ${
                    mode === m.id ? "bg-panel text-ink shadow-xs" : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div
          onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragOver(false);
            const f = e.dataTransfer.files?.[0];
            if (f && f.type.startsWith("video/") && onDropVideo) onDropVideo(f);
          }}
          className={`relative w-full aspect-[2.35/1] bg-[#0e0e10] rounded-[10px] overflow-hidden shadow-[0_12px_32px_rgba(22,22,20,0.14)] ring-2 transition-all ${
            isDragOver ? "ring-tally" : isCollidingNow ? "ring-fail" : "ring-transparent"
          }`}
        >
          {activeVideoUrl ? (
            <video
              ref={videoRef}
              src={activeVideoUrl}
              muted
              onError={() => setVideoFailed(true)}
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
            <div className="absolute inset-0 bg-[#0b0b0d] flex flex-col items-center justify-center gap-2 text-center px-6">
              <EyeOff className="w-5 h-5 text-white/60" />
              <span className="text-[13px] font-medium text-white">Blindfold QA — Picture Off</span>
              <span className="text-[12px] text-white/55 max-w-sm">
                Listen without picture to verify narration clears cleanly before {scene.actorName} speaks.
              </span>
            </div>
          )}

          {/* Subtle interactive cue when paused with no video loaded */}
          {!activeVideoUrl && !isPlaying && mode !== "blindfold" && onPickVideo && (
            <div className="absolute inset-x-0 bottom-[62px] flex justify-center">
              <button
                type="button"
                onClick={onPickVideo}
                className="btn-detent px-3 py-1 rounded-full bg-white/8 hover:bg-white/14 border border-white/12 text-white/70 hover:text-white text-[11.5px] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Film className="w-3 h-3" /> Drop .MP4 film clip here or press Play
              </button>
            </div>
          )}

          <div className="absolute top-3 inset-x-4 flex items-center justify-between pointer-events-none">
            <div className="flex items-center gap-2">
              {isCollidingNow && (
                <span className="px-2.5 py-1 rounded-full bg-fail text-white text-[11px] font-medium">
                  Narrator talking over {scene.actorName}
                </span>
              )}
              {mode === "sdh" && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10 text-white/85 text-[11px]">
                  <VolumeX className="w-3 h-3" /> Muted
                </span>
              )}
            </div>
            <span className="font-mono text-[11px] text-white/60 tabular-nums">
              {formatSmpte(elapsedMs, fps)} / {formatSmpte(totalMs, fps)}
            </span>
          </div>

          {mode !== "blindfold" && (
            <div className="absolute bottom-3.5 inset-x-5 flex justify-center pointer-events-none">
              <div
                className="max-w-[90%] px-3.5 py-1.5 rounded-[6px] bg-black/70 backdrop-blur-xs text-white/95 text-[13.5px] leading-snug text-center"
                style={{ fontFamily: "var(--font-indic)" }}
              >
                {caption}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
