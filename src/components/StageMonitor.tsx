"use client";

import { useEffect, useRef } from "react";
import { EyeOff, Film, VolumeX } from "lucide-react";
import { formatTimecode } from "@/lib/wavPeaks";
import type { CueScene, ViewMode } from "@/types/studio";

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
  videoUrl?: string | null;
  videoName?: string | null;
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
  scene,
  mode,
  adText,
  adPeaks,
  elapsedMs,
  totalMs,
  gapMs,
  adDurationMs,
  isPlaying,
  videoUrl,
  videoName,
  onPickVideo,
}: StageMonitorProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const isOverflow = adDurationMs > 0 && adDurationMs > gapMs;
  const inAdWindow = adDurationMs > 0 && elapsedMs <= adDurationMs;
  const inActorWindow = elapsedMs >= gapMs;
  const isCollidingNow = isPlaying && isOverflow && inAdWindow && inActorWindow;

  // Keep uploaded <video> frame-locked to Web Audio clock
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !videoUrl) return;
    vid.muted = mode === "sdh";
    vid.volume = mode === "theater" ? 0.52 : 0.85;
  }, [mode, videoUrl]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !videoUrl) return;
    const targetSec = elapsedMs / 1000;
    if (Math.abs(vid.currentTime - targetSec) > 0.22) {
      try {
        vid.currentTime = targetSec;
      } catch {
        // metadata not ready yet
      }
    }
    if (isPlaying && vid.paused) {
      void vid.play().catch(() => {});
    } else if (!isPlaying && !vid.paused) {
      vid.pause();
    }
  }, [elapsedMs, isPlaying, videoUrl]);

  const activeBarIdx =
    adPeaks.length > 0 && adDurationMs > 0
      ? Math.min(adPeaks.length - 1, Math.floor((elapsedMs / adDurationMs) * adPeaks.length))
      : -1;

  const caption = inActorWindow && !inAdWindow
    ? `${scene.actorName.toUpperCase()}: ${scene.actorCaption}`
    : formatReadableCaption(adText);

  return (
    <div className="flex-1 min-h-[220px] flex items-center justify-center p-4 lg:p-6 bg-canvas relative overflow-hidden">
      <div
        className={`relative w-full max-w-[780px] aspect-[2.39/1] bg-[#060607] border rounded-[3px] overflow-hidden shadow-2xl transition-colors duration-150 ${
          isCollidingNow ? "border-fail" : "border-line-strong"
        }`}
      >
        {/* Real uploaded film video (hidden during Blindfold blackout) */}
        {videoUrl && (
          <video
            ref={videoRef}
            src={videoUrl}
            playsInline
            preload="auto"
            className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-200 ${
              mode === "blindfold" ? "opacity-0" : mode === "theater" ? "opacity-80" : "opacity-100"
            }`}
          />
        )}

        {/* Fallback broadcast stage when no custom video clip is loaded */}
        {!videoUrl && mode !== "blindfold" && (
          <div className="absolute inset-0">
            <div
              className="absolute inset-0"
              style={{
                background:
                  "radial-gradient(62% 55% at 44% 38%, rgba(217,155,38,0.12), transparent 72%), linear-gradient(180deg, #0d0e11 0%, #070709 100%)",
              }}
            />
            <div className="film-grain absolute inset-0" />
            <div className="absolute inset-0 flex items-center justify-center px-10">
              <div className="w-full max-w-[460px] h-[54px] flex items-center justify-center gap-[3px]">
                {(adPeaks.length ? adPeaks.slice(0, 64) : Array.from({ length: 48 }, () => 0.14)).map(
                  (amp, i) => {
                    const active = isPlaying && i <= Math.floor(activeBarIdx / 2);
                    const h = Math.max(4, Math.round(amp * 46));
                    return (
                      <span
                        key={i}
                        className={`w-[3px] rounded-full transition-colors duration-100 ${
                          isCollidingNow && active
                            ? "bg-fail"
                            : active
                              ? "bg-tally"
                              : "bg-ink/20"
                        }`}
                        style={{ height: `${h}px` }}
                      />
                    );
                  }
                )}
              </div>
            </div>
          </div>
        )}

        {/* Blindfold blackout experience (for visually impaired QA) */}
        {mode === "blindfold" && (
          <div className="absolute inset-0 bg-[#030304] flex flex-col items-center justify-center gap-2 text-center px-6">
            <EyeOff className="w-5 h-5 text-tally/80" />
            <span className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-ink-muted">
              Blindfold QA · Picture Off
            </span>
            <span className="text-[11.5px] text-ink-faint max-w-sm">
              Evaluate the scene by ear alone — verify that narration finishes cleanly before dialogue enters.
            </span>
          </div>
        )}

        {/* Top HUD strip */}
        <div className="absolute top-0 inset-x-0 px-3.5 py-2 bg-gradient-to-b from-black/75 to-transparent flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0 font-mono text-[10px] text-ink-muted">
            <span className="truncate">{videoName ? videoName.toUpperCase() : scene.slugline}</span>
            <span className="text-ink-faint">·</span>
            <span className="text-ink-faint uppercase">{mode}</span>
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
              {formatTimecode(elapsedMs)} / {formatTimecode(totalMs)}
            </span>
          </div>
        </div>

        {/* Live collision warning banner */}
        {isCollidingNow && (
          <div className="absolute top-9 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-[2px] bg-fail/90 text-white font-mono text-[10px] tracking-[0.06em] uppercase">
            Narrator talking over {scene.actorName}
          </div>
        )}

        {/* Broadcast caption / SDH strip */}
        {mode !== "blindfold" && (
          <div className="absolute bottom-3 inset-x-4 flex justify-center pointer-events-none">
            <div
              className={`max-w-[92%] px-3 py-1.5 rounded-[3px] border text-center text-[12.5px] leading-snug ${
                isCollidingNow
                  ? "bg-fail/25 border-fail/70 text-white"
                  : mode === "sdh"
                    ? "bg-black/90 border-tally/45 text-ink"
                    : "bg-black/75 border-line text-ink/90"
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
