"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, EyeOff, Loader2, Pause, Play, Sparkles } from "lucide-react";
import { sanitizeErrorMessage } from "@/lib/sarvam/safeError";
import { base64ToArrayBuffer, parseWavHeader } from "@/lib/wavPeaks";

type DemoMode = "blind" | "overlap" | "locked";

const GAP_MS = 6000;
const DEMO_VIDEO = "/demo/varanasi-station.mp4";
const ORIGINAL_SCRIPT =
  "<whisper>वाराणसी स्टेशन पर आधी रात है... एक परछाईं प्लेटफॉर्म पर धीरे-धीरे आगे बढ़ती है।</whisper>";

const SCRIPT_SPREAD = [
  { lang: "English", code: "en-IN", ms: 6160, note: "83 chars · -2.5%", fits: false },
  { lang: "Bengali", code: "bn-IN", ms: 6480, note: "85 chars · +2.5%", fits: false },
  { lang: "Telugu", code: "te-IN", ms: 8000, note: "85 chars · +1.52s vs bn", fits: false },
  { lang: "Gujarati", code: "gu-IN", ms: 8160, note: "86 chars · +29.1%", fits: false },
];

async function fetchDemoWav(candidates: string[]): Promise<ArrayBuffer | null> {
  for (const url of candidates) {
    try {
      const r = await fetch(url, { cache: "no-store" });
      if (r.ok) return await r.arrayBuffer();
    } catch { /* try next */ }
  }
  return null;
}

export function LandingShowcase() {
  const [stemsReady, setStemsReady] = useState(false);
  const [videoReady, setVideoReady] = useState(true);
  const [demoMode, setDemoMode] = useState<DemoMode>("overlap");
  const [origMs, setOrigMs] = useState(8400);
  const [fitMs, setFitMs] = useState<number | null>(null);
  const [fitText, setFitText] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isFitting, setIsFitting] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [status, setStatus] = useState("");
  const [isError, setIsError] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const origBufRef = useRef<AudioBuffer | null>(null);
  const fitBufRef = useRef<AudioBuffer | null>(null);
  const actorBufRef = useRef<AudioBuffer | null>(null);
  const srcsRef = useRef<AudioBufferSourceNode[]>([]);
  const rafRef = useRef(0);

  const ensureCtx = useCallback(() => {
    if (!ctxRef.current) {
      ctxRef.current = new (window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    }
    return ctxRef.current;
  }, []);

  const stopAudio = useCallback(() => {
    srcsRef.current.forEach((s) => {
      try { s.stop(); } catch { /* stopped */ }
    });
    srcsRef.current = [];
    cancelAnimationFrame(rafRef.current);
    if (videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause();
    }
    setIsPlaying(false);
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [adBytes, actorBytes] = await Promise.all([
        fetchDemoWav([
          "/demo/varanasi-station-ad.wav",
          "/demo/ad-overflow.wav",
          "/api/demo-wav?scene=varanasi-station&track=ad",
        ]),
        fetchDemoWav([
          "/demo/varanasi-station-actor.wav",
          "/demo/actor-line.wav",
          "/api/demo-wav?scene=varanasi-station&track=actor",
        ]),
      ]);
      if (!alive || !adBytes) return;
      const ctx = ensureCtx();
      try {
        const hdr = parseWavHeader(adBytes.slice(0));
        origBufRef.current = await ctx.decodeAudioData(adBytes.slice(0));
        if (actorBytes) {
          actorBufRef.current = await ctx.decodeAudioData(actorBytes.slice(0));
        }
        if (!alive) return;
        setOrigMs(hdr ? hdr.durationMs : Math.round(origBufRef.current.duration * 1000));
        setStemsReady(true);
      } catch { /* ignore */ }
    })();
    return () => {
      alive = false;
      stopAudio();
    };
  }, [ensureCtx, stopAudio]);

  // Keep hero cinema video frame-locked to Web Audio clock
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !videoReady) return;
    const dur = Number.isFinite(vid.duration) && vid.duration > 0 ? vid.duration : 8;
    const targetSec = Math.min(Math.max(0, dur - 0.05), elapsedMs / 1000);
    if (Math.abs(vid.currentTime - targetSec) > 0.25) {
      try { vid.currentTime = targetSec; } catch { /* loading */ }
    }
    if (isPlaying && vid.paused && elapsedMs / 1000 < dur - 0.08) {
      void vid.play().catch(() => {});
    } else if ((!isPlaying || elapsedMs / 1000 >= dur - 0.08) && !vid.paused) {
      vid.pause();
    }
  }, [elapsedMs, isPlaying, videoReady]);

  const playMode = useCallback(
    async (mode: DemoMode) => {
      stopAudio();
      const ctx = ensureCtx();
      if (ctx.state === "suspended") await ctx.resume();

      const adBuf =
        mode === "blind"
          ? null
          : mode === "locked" && fitBufRef.current
            ? fitBufRef.current
            : origBufRef.current;
      const actorBuf = actorBufRef.current;
      if (!adBuf && !actorBuf) return;

      setDemoMode(mode);
      const now = ctx.currentTime;
      const actorEndMs = actorBuf ? GAP_MS + actorBuf.duration * 1000 : GAP_MS + 2200;
      const totalMs = Math.max(adBuf ? adBuf.duration * 1000 : 0, actorEndMs) + 150;

      // Quiet midnight station room-tone so blindfolded mode clearly sounds alive during the 6s visual silence
      const noiseLen = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
      const nd = noiseBuf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < noiseLen; i++) {
        const w = Math.random() * 2 - 1;
        nd[i] = ((last + 0.02 * w) / 1.02) * 2.0;
        last = nd[i] / 2.0;
      }
      const bed = ctx.createBufferSource();
      bed.buffer = noiseBuf;
      bed.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 460;
      const bedGain = ctx.createGain();
      bedGain.gain.value = mode === "blind" ? 0.012 : 0.007;
      bed.connect(filter).connect(bedGain).connect(ctx.destination);
      bed.start(now);
      srcsRef.current.push(bed);

      if (adBuf) {
        const adSrc = ctx.createBufferSource();
        adSrc.buffer = adBuf;
        adSrc.connect(ctx.destination);
        adSrc.start(now);
        srcsRef.current.push(adSrc);
      }

      if (actorBuf) {
        const actorSrc = ctx.createBufferSource();
        actorSrc.buffer = actorBuf;
        actorSrc.connect(ctx.destination);
        actorSrc.start(now + GAP_MS / 1000);
        srcsRef.current.push(actorSrc);
      }

      if (videoRef.current) {
        try { videoRef.current.currentTime = 0; } catch { /* ignore */ }
      }

      setIsPlaying(true);
      const tick = () => {
        const ms = (ctx.currentTime - now) * 1000;
        if (ms >= totalMs) {
          stopAudio();
          setElapsedMs(0);
          return;
        }
        setElapsedMs(ms);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [ensureCtx, stopAudio]
  );

  const handleLiveAutoFit = useCallback(async () => {
    stopAudio();
    setDemoMode("locked");
    if (fitBufRef.current && fitMs) {
      void playMode("locked");
      return;
    }
    setIsFitting(true);
    setIsError(false);
    setStatus("Compiling copy & re-measuring exact WAV header at 1.00×...");
    try {
      const res = await fetch("/api/autofit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: ORIGINAL_SCRIPT,
          speaker: "ratan_hi_latenight_warm",
          languageCode: "hi-IN",
          gapMs: GAP_MS,
          currentDurationMs: origMs,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Auto-fit failed.");
      const ab = base64ToArrayBuffer(data.audioBase64);
      const ctx = ensureCtx();
      fitBufRef.current = await ctx.decodeAudioData(ab.slice(0));
      setFitMs(data.wav.durationMs);
      setFitText(data.finalText);
      setStatus(
        `Locked ${(origMs / 1000).toFixed(2)}s → ${(data.wav.durationMs / 1000).toFixed(2)}s at natural 1.00× speed.`
      );
      void playMode("locked");
    } catch (err) {
      setIsError(true);
      setStatus(sanitizeErrorMessage(err, "Could not auto-fit right now."));
    } finally {
      setIsFitting(false);
    }
  }, [ensureCtx, fitMs, origMs, playMode, stopAudio]);

  const handleTogglePlay = () => {
    if (isPlaying) {
      stopAudio();
      setElapsedMs(0);
      return;
    }
    if (demoMode === "locked" && !fitBufRef.current) {
      void handleLiveAutoFit();
      return;
    }
    void playMode(demoMode);
  };

  const shownMs = demoMode === "blind" ? 0 : demoMode === "locked" && fitMs ? fitMs : origMs;
  const isOverflow = demoMode === "overlap" && shownMs > GAP_MS;
  const maxBarMs = 9600;
  const adBarPct = Math.min(100, (shownMs / maxBarMs) * 100);
  const gapBarPct = (GAP_MS / maxBarMs) * 100;
  const playheadPct = Math.min(100, (elapsedMs / maxBarMs) * 100);
  const collidingNow = isPlaying && isOverflow && elapsedMs >= GAP_MS && elapsedMs <= shownMs;
  const inActorWindow = elapsedMs >= GAP_MS;

  const activeCaption =
    demoMode === "blind"
      ? inActorWindow
        ? "Ritu: कौन है वहाँ? सामने आओ!"
        : "6 seconds of dark silence — no visual context for blind viewers..."
      : inActorWindow && (!isOverflow || elapsedMs > shownMs)
        ? "Ritu: कौन है वहाँ? सामने आओ!"
        : (demoMode === "locked" && fitText ? fitText : ORIGINAL_SCRIPT).replace(/<\/?[a-z]+>/gi, "").trim();

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      <header className="h-[64px] border-b border-line bg-canvas/90 backdrop-blur-sm sticky top-0 z-30">
        <div className="max-w-[1040px] h-full mx-auto px-6 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-tally" />
            <span className="font-semibold text-[15px] tracking-[-0.02em]">NETRA</span>
          </Link>

          <div className="flex items-center gap-5 text-[13px]">
            <Link href="/studio?tab=dubs" className="hidden sm:inline text-ink-muted hover:text-ink transition-colors">
              Languages
            </Link>
            <Link href="/studio?tab=lab" className="hidden sm:inline text-ink-muted hover:text-ink transition-colors">
              Diagnostics
            </Link>
            <Link
              href="/studio"
              className="btn-detent px-4 py-2 rounded-full bg-ink text-white font-medium text-[13px] inline-flex items-center gap-1.5 hover:opacity-90"
            >
              Open Studio <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <section className="max-w-[1040px] mx-auto px-6 pt-14 pb-12 sm:pt-18 sm:pb-16">
          <div className="max-w-[680px]">
            <p className="text-[12.5px] font-medium text-tally mb-3">
              For Blind & Low-Vision Audiences · India CBFC 2026 Mandate · 6 Sarvam AI Products
            </p>
            <h1 className="text-[36px] sm:text-[50px] font-semibold tracking-[-0.035em] leading-[1.06] text-ink">
              Audio description that never talks over the actor.
            </h1>
            <p className="text-[16px] text-ink-muted leading-relaxed mt-4 max-w-[590px]">
              Blind moviegoers rely on spoken narration during silent scenes—now required by Indian law for theatrical and OTT releases. When AI narration runs long, it collides with the actors' dialogue. NETRA keeps unreleased films 100% on your laptop, measures the exact silence gap, and rewrites the script to fit at natural 1.00× speed across 11 Indian languages.
            </p>

            <div className="flex flex-wrap items-center gap-3 mt-6">
              <Link
                href="/studio"
                className="btn-detent px-5 py-2.5 rounded-full bg-ink text-white font-medium text-[14px] inline-flex items-center gap-2 hover:opacity-90"
              >
                Open Mastering Studio <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/studio?tab=dubs"
                className="btn-detent px-5 py-2.5 rounded-full bg-panel border border-line-strong text-ink font-medium text-[14px] hover:border-ink/40"
              >
                Compare 11 Indian Languages
              </Link>
            </div>

            <div className="fade-up flex flex-wrap items-center gap-x-5 gap-y-2 mt-5 pt-4 border-t border-line/80 text-[12px] font-mono text-ink-muted">
              <span><strong className="text-ink">0 MB</strong> cloud video upload</span>
              <span><strong className="text-ink">6</strong> Sarvam AI products · <strong className="text-ink">11/11</strong> languages</span>
              <span><strong className="text-pass">₹396</strong> TTS vs <strong className="text-ink">₹5.5L</strong> studio booth</span>
            </div>
          </div>

          {/* Real Cinema 3-Step Interactive Proof */}
          <div className="fade-up mt-10 bg-panel border border-line rounded-[14px] p-5 sm:p-7 shadow-[0_12px_36px_rgba(22,22,20,0.06)] flex flex-col gap-5">
            {/* 3-Step Mode Switcher */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                disabled={!stemsReady}
                onClick={() => void playMode("blind")}
                className={`btn-detent p-3 rounded-[10px] border text-left cursor-pointer transition-all disabled:opacity-45 ${
                  demoMode === "blind"
                    ? "bg-ink text-white border-ink"
                    : "bg-well/70 border-line hover:border-line-strong text-ink"
                }`}
              >
                <div className="text-[12.5px] font-semibold flex items-center gap-1.5">
                  <EyeOff className="w-3.5 h-3.5" /> 1. Blindfolded (No AD)
                </div>
                <div className={`text-[11.5px] mt-0.5 ${demoMode === "blind" ? "text-white/75" : "text-ink-muted"}`}>
                  6s of dark silence before the actor shouts
                </div>
              </button>

              <button
                type="button"
                disabled={!stemsReady}
                onClick={() => void playMode("overlap")}
                className={`btn-detent p-3 rounded-[10px] border text-left cursor-pointer transition-all disabled:opacity-45 ${
                  demoMode === "overlap"
                    ? "bg-fail/10 border-fail text-ink"
                    : "bg-well/70 border-line hover:border-line-strong text-ink"
                }`}
              >
                <div className="text-[12.5px] font-semibold text-fail">
                  2. Standard AI Voice ({(origMs / 1000).toFixed(2)}s)
                </div>
                <div className="text-[11.5px] mt-0.5 text-ink-muted">
                  Whisper stretches and talks over Ritu
                </div>
              </button>

              <button
                type="button"
                disabled={isFitting}
                onClick={() => void handleLiveAutoFit()}
                className={`btn-detent p-3 rounded-[10px] border text-left cursor-pointer transition-all disabled:opacity-45 ${
                  demoMode === "locked"
                    ? "bg-pass/10 border-pass text-ink"
                    : "bg-well/70 border-line hover:border-tally text-ink"
                }`}
              >
                <div className="text-[12.5px] font-semibold text-pass flex items-center gap-1.5">
                  {isFitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  3. NETRA Locked {fitMs ? `(${(fitMs / 1000).toFixed(2)}s)` : "(Live 1.00×)"}
                </div>
                <div className="text-[11.5px] mt-0.5 text-ink-muted">
                  Fits cleanly before actor enters at 6.00s
                </div>
              </button>
            </div>

            {/* Real cinema viewport */}
            <div
              className={`relative w-full aspect-[2.35/1] bg-[#0c0c0e] rounded-[10px] overflow-hidden ring-2 transition-all ${
                collidingNow ? "ring-fail" : "ring-transparent"
              }`}
            >
              {videoReady && (
                <video
                  ref={videoRef}
                  src={DEMO_VIDEO}
                  muted
                  playsInline
                  preload="auto"
                  onError={() => setVideoReady(false)}
                  className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
                    demoMode === "blind" ? "opacity-0" : "opacity-100"
                  }`}
                />
              )}

              {demoMode === "blind" && (
                <div className="absolute inset-0 bg-[#050506] flex flex-col items-center justify-center gap-1.5 text-center px-6">
                  <EyeOff className="w-5 h-5 text-white/60" />
                  <span className="text-[13.5px] font-medium text-white">Picture Off · No Audio Description</span>
                  <span className="text-[12px] text-white/55 max-w-sm">
                    Without AD, a visually impaired viewer sits in silence until Ritu suddenly shouts at 6.00s.
                  </span>
                </div>
              )}

              <div className="absolute top-3 inset-x-4 flex items-center justify-between pointer-events-none">
                <span className="px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-xs text-white/90 text-[11px] font-medium">
                  Varanasi Station · 02:14 AM
                </span>
                {collidingNow && (
                  <span className="px-2.5 py-1 rounded-full bg-fail text-white text-[11px] font-semibold">
                    Collision · Narrator talking over Ritu
                  </span>
                )}
              </div>

              <div className="absolute bottom-3.5 inset-x-5 flex justify-center pointer-events-none">
                <div
                  className={`max-w-[90%] px-3.5 py-1.5 rounded-[6px] text-[13.5px] leading-snug text-center ${
                    collidingNow
                      ? "bg-fail/90 text-white"
                      : "bg-black/72 backdrop-blur-xs text-white/95"
                  }`}
                  style={{ fontFamily: "var(--font-indic)" }}
                >
                  {activeCaption}
                </div>
              </div>
            </div>

            {/* Clean two-track timing readout + Play */}
            <div className="flex flex-col gap-2.5">
              <div className="grid grid-cols-[84px_1fr] items-center gap-3">
                <span className="text-[12px] font-medium text-ink-muted">Narrator</span>
                <div className="relative h-[28px] bg-well rounded-[6px] overflow-hidden">
                  {shownMs > 0 ? (
                    <>
                      <div
                        className={`h-full transition-[width,background-color] duration-300 ${
                          isOverflow ? "bg-fail/20 border-r-2 border-fail" : "bg-pass/20 border-r-2 border-pass"
                        }`}
                        style={{ width: `${adBarPct}%` }}
                      />
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 font-mono text-[11px] text-ink tabular-nums">
                        {(shownMs / 1000).toFixed(2)}s
                      </span>
                    </>
                  ) : (
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] text-ink-faint">
                      Muted (No AD)
                    </span>
                  )}
                  <div className="pointer-events-none absolute inset-y-0 border-l border-dashed border-ink/35" style={{ left: `${gapBarPct}%` }} />
                  {elapsedMs > 0 && <div className="pointer-events-none absolute inset-y-0 w-[1.5px] bg-ink" style={{ left: `${playheadPct}%` }} />}
                </div>
              </div>

              <div className="grid grid-cols-[84px_1fr] items-center gap-3">
                <span className="text-[12px] font-medium text-ink-muted">Actor (Ritu)</span>
                <div className="relative h-[28px] bg-well rounded-[6px] overflow-hidden">
                  <div
                    className={`absolute inset-y-0 rounded-[4px] transition-colors ${
                      collidingNow ? "bg-fail text-white" : "bg-ink/10 text-ink"
                    }`}
                    style={{ left: `${gapBarPct}%`, width: "26%" }}
                  >
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-medium whitespace-nowrap">
                      {collidingNow ? "Overlap" : "Enters at 6.00s"}
                    </span>
                  </div>
                  <div className="pointer-events-none absolute inset-y-0 border-l border-dashed border-ink/35" style={{ left: `${gapBarPct}%` }} />
                  {elapsedMs > 0 && <div className="pointer-events-none absolute inset-y-0 w-[1.5px] bg-ink" style={{ left: `${playheadPct}%` }} />}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-line">
              <button
                type="button"
                disabled={!stemsReady || isFitting}
                onClick={handleTogglePlay}
                className="btn-detent px-4 py-2 rounded-full bg-ink text-white font-medium text-[13px] inline-flex items-center gap-2 hover:opacity-90 disabled:opacity-40 cursor-pointer"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                {isPlaying ? "Stop" : "Replay Selected Mode"}
              </button>

              {status ? (
                <span className={`text-[12.5px] ${isError ? "text-fail" : "text-ink-muted"}`}>{status}</span>
              ) : (
                <span className="text-[12px] text-ink-faint">
                  Click steps 1 → 2 → 3 above to hear the difference live.
                </span>
              )}
            </div>
          </div>
        </section>

        {/* Clean editorial evidence section */}
        <section className="border-t border-line bg-panel">
          <div className="max-w-[1040px] mx-auto px-6 py-16 grid grid-cols-1 lg:grid-cols-[1fr_1.15fr] gap-12 items-center">
            <div>
              <p className="text-[12px] font-medium text-tally mb-2">Why simple scripts fail in India</p>
              <h2 className="text-[26px] sm:text-[30px] font-semibold tracking-[-0.025em] leading-tight text-ink">
                One 4-second silence gap. A 31% timing spread across Indian scripts.
              </h2>
              <p className="text-[14.5px] text-ink-muted leading-relaxed mt-3">
                Adding a whisper stretches narration by +26%, and translating into Tamil or Bengali expands speech past the actor&apos;s next line. NETRA measures exact WAV headers locally, preserves character names, handles last-minute CBFC trims, and bounces 48 kHz broadcast masters with -9 dB auto-ducking.
              </p>
            </div>

            <div className="flex flex-col gap-3.5">
              {SCRIPT_SPREAD.map((row) => (
                <div key={row.code} className="grid grid-cols-[84px_1fr_116px] items-center gap-4">
                  <span className="text-[13px] font-medium text-ink">{row.lang}</span>
                  <div className="relative h-[26px] bg-well rounded-[5px] overflow-hidden">
                    <div
                      className={`h-full ${row.fits ? "bg-pass/22 border-r-2 border-pass" : "bg-fail/22 border-r-2 border-fail"}`}
                      style={{ width: `${Math.min(100, (row.ms / 4800) * 100)}%` }}
                    />
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 font-mono text-[11px] text-ink tabular-nums">
                      {(row.ms / 1000).toFixed(2)}s
                    </span>
                    <div className="pointer-events-none absolute inset-y-0 border-l border-dashed border-ink/35" style={{ left: `${(4000 / 4800) * 100}%` }} />
                  </div>
                  <span className={`text-[12px] text-right tabular-nums ${row.fits ? "text-pass font-medium" : "text-fail font-medium"}`}>
                    {row.note}
                  </span>
                </div>
              ))}
              <div className="text-[11.5px] text-ink-faint pt-1">
                Measured directly from PCM RIFF/WAV headers at 1.00× pace against a 4.00s silence window.
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
