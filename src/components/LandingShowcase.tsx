"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, Loader2, Pause, Play } from "lucide-react";
import { sanitizeErrorMessage } from "@/lib/sarvam/safeError";
import { base64ToArrayBuffer, parseWavHeader } from "@/lib/wavPeaks";

const GAP_MS = 6000;
const ORIGINAL_SCRIPT =
  "<whisper>वाराणसी स्टेशन पर आधी रात है... एक परछाईं प्लेटफॉर्म पर धीरे-धीरे आगे बढ़ती है।</whisper>";

const SCRIPT_SPREAD = [
  { lang: "Marathi", code: "mr-IN", ms: 3360, note: "Baseline", fits: true },
  { lang: "Telugu", code: "te-IN", ms: 3600, note: "+7.1%", fits: true },
  { lang: "Bengali", code: "bn-IN", ms: 4080, note: "+21.4% · collides", fits: false },
  { lang: "Tamil", code: "ta-IN", ms: 4400, note: "+31.0% · collides", fits: false },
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
  const [origMs, setOrigMs] = useState(8400);
  const [fitMs, setFitMs] = useState<number | null>(null);
  const [fitText, setFitText] = useState<string | null>(null);
  const [activeTake, setActiveTake] = useState<"A" | "B">("A");
  const [isPlaying, setIsPlaying] = useState(false);
  const [isFitting, setIsFitting] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [status, setStatus] = useState("");
  const [isError, setIsError] = useState(false);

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

  const playTake = useCallback(
    async (slot: "A" | "B") => {
      stopAudio();
      const ctx = ensureCtx();
      if (ctx.state === "suspended") await ctx.resume();

      const adBuf = slot === "B" && fitBufRef.current ? fitBufRef.current : origBufRef.current;
      const actorBuf = actorBufRef.current;
      if (!adBuf) return;

      setActiveTake(slot);
      const now = ctx.currentTime;
      const actorEndMs = actorBuf ? GAP_MS + actorBuf.duration * 1000 : GAP_MS + 2200;
      const totalMs = Math.max(adBuf.duration * 1000, actorEndMs) + 150;

      const adSrc = ctx.createBufferSource();
      adSrc.buffer = adBuf;
      adSrc.connect(ctx.destination);
      adSrc.start(now);
      srcsRef.current.push(adSrc);

      if (actorBuf) {
        const actorSrc = ctx.createBufferSource();
        actorSrc.buffer = actorBuf;
        actorSrc.connect(ctx.destination);
        actorSrc.start(now + GAP_MS / 1000);
        srcsRef.current.push(actorSrc);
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

  const handleTogglePlay = () => {
    if (isPlaying) {
      stopAudio();
      setElapsedMs(0);
      return;
    }
    void playTake(activeTake);
  };

  const handleLiveAutoFit = async () => {
    stopAudio();
    setIsFitting(true);
    setIsError(false);
    setStatus("Shortening script and measuring exact WAV duration at 1.00×...");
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
      setActiveTake("B");
      setStatus(
        `Fitted ${(origMs / 1000).toFixed(2)}s → ${(data.wav.durationMs / 1000).toFixed(2)}s at natural 1.00× speed.`
      );
      void playTake("B");
    } catch (err) {
      setIsError(true);
      setStatus(sanitizeErrorMessage(err, "Could not auto-fit right now."));
    } finally {
      setIsFitting(false);
    }
  };

  const shownMs = activeTake === "B" && fitMs ? fitMs : origMs;
  const isOverflow = shownMs > GAP_MS;
  const maxBarMs = 9600;
  const adBarPct = Math.min(100, (shownMs / maxBarMs) * 100);
  const gapBarPct = (GAP_MS / maxBarMs) * 100;
  const playheadPct = Math.min(100, (elapsedMs / maxBarMs) * 100);
  const collidingNow = isPlaying && isOverflow && elapsedMs >= GAP_MS && elapsedMs <= shownMs;

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      {/* Minimal navigation */}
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
        {/* Clean editorial hero */}
        <section className="max-w-[1040px] mx-auto px-6 pt-16 pb-12 sm:pt-20 sm:pb-16">
          <div className="max-w-[680px]">
            <p className="text-[12.5px] font-medium text-tally mb-3">
              Audio Description Mastering · MIB-2026 · Powered by Sarvam AI
            </p>
            <h1 className="text-[38px] sm:text-[52px] font-semibold tracking-[-0.035em] leading-[1.06] text-ink">
              Audio description that never talks over the actor.
            </h1>
            <p className="text-[16px] sm:text-[17px] text-ink-muted leading-relaxed mt-5 max-w-[580px]">
              Indian cinema and OTT releases must deliver audio description for blind and low-vision viewers. NETRA locks expressive narration into exact dialogue silence gaps at natural 1.00× speed—across six Indian languages, without uploading your film to the cloud.
            </p>

            <div className="flex flex-wrap items-center gap-3 mt-7">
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
                Compare 6 Indian Languages
              </Link>
            </div>
          </div>

          {/* Single interactive audio proof card */}
          <div className="mt-12 bg-panel border border-line rounded-[14px] p-6 sm:p-8 shadow-[0_12px_36px_rgba(22,22,20,0.05)]">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-line">
              <div>
                <div className="text-[14px] font-semibold text-ink">
                  Hear the problem &amp; fix it live — Varanasi Station (Hindi)
                </div>
                <div className="text-[13px] text-ink-muted mt-0.5">
                  The actor&apos;s line starts at 6.00s. Press Play to hear the overlap, then click Auto-Fit.
                </div>
              </div>

              <div className="flex items-center gap-2">
                {fitMs !== null && (
                  <div className="inline-flex bg-well rounded-full p-0.5 text-[12px] font-medium">
                    <button
                      type="button"
                      onClick={() => void playTake("A")}
                      className={`px-3 py-1 rounded-full cursor-pointer transition-colors ${
                        activeTake === "A" ? "bg-panel text-fail shadow-xs" : "text-ink-muted hover:text-ink"
                      }`}
                    >
                      Before ({(origMs / 1000).toFixed(2)}s)
                    </button>
                    <button
                      type="button"
                      onClick={() => void playTake("B")}
                      className={`px-3 py-1 rounded-full cursor-pointer transition-colors ${
                        activeTake === "B" ? "bg-panel text-pass shadow-xs" : "text-ink-muted hover:text-ink"
                      }`}
                    >
                      After ({(fitMs / 1000).toFixed(2)}s)
                    </button>
                  </div>
                )}

                <span
                  className={`text-[12px] font-medium px-2.5 py-1 rounded-full tabular-nums ${
                    isOverflow ? "bg-fail/10 text-fail" : "bg-pass/10 text-pass"
                  }`}
                >
                  {isOverflow
                    ? `+${((shownMs - GAP_MS) / 1000).toFixed(2)}s overlap`
                    : `Fits with ${((GAP_MS - shownMs) / 1000).toFixed(2)}s spare`}
                </span>
              </div>
            </div>

            {/* Minimal, crisp two-track visual */}
            <div className="py-6 flex flex-col gap-3">
              <div className="relative flex flex-col gap-2.5">
                <div className="grid grid-cols-[90px_1fr] items-center gap-3">
                  <span className="text-[12px] font-medium text-ink-muted">Narrator</span>
                  <div className="relative h-[34px] bg-well rounded-[6px] overflow-hidden">
                    <div
                      className={`h-full transition-[width,background-color] duration-300 ${
                        isOverflow ? "bg-fail/20 border-r-2 border-fail" : "bg-pass/18 border-r-2 border-pass"
                      }`}
                      style={{ width: `${adBarPct}%` }}
                    />
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 font-mono text-[11.5px] text-ink tabular-nums">
                      {(shownMs / 1000).toFixed(2)}s
                    </span>
                    <div
                      className="pointer-events-none absolute inset-y-0 border-l border-dashed border-ink/35"
                      style={{ left: `${gapBarPct}%` }}
                    />
                    {elapsedMs > 0 && (
                      <div
                        className="pointer-events-none absolute inset-y-0 w-[1.5px] bg-ink"
                        style={{ left: `${playheadPct}%` }}
                      />
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-[90px_1fr] items-center gap-3">
                  <span className="text-[12px] font-medium text-ink-muted">Actor (Ritu)</span>
                  <div className="relative h-[34px] bg-well rounded-[6px] overflow-hidden">
                    <div
                      className={`absolute inset-y-0 rounded-[4px] transition-colors ${
                        collidingNow ? "bg-fail text-white" : "bg-ink/10 text-ink"
                      }`}
                      style={{ left: `${gapBarPct}%`, width: "26%" }}
                    >
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11.5px] font-medium whitespace-nowrap">
                        {collidingNow ? "Talking over actor" : "Enters at 6.00s"}
                      </span>
                    </div>
                    <div
                      className="pointer-events-none absolute inset-y-0 border-l border-dashed border-ink/35"
                      style={{ left: `${gapBarPct}%` }}
                    />
                    {elapsedMs > 0 && (
                      <div
                        className="pointer-events-none absolute inset-y-0 w-[1.5px] bg-ink"
                        style={{ left: `${playheadPct}%` }}
                      />
                    )}
                  </div>
                </div>
              </div>

              <p
                className="text-[15px] text-ink leading-relaxed pt-3"
                style={{ fontFamily: "var(--font-indic)" }}
              >
                &ldquo;{(activeTake === "B" && fitText ? fitText : ORIGINAL_SCRIPT).replace(/<\/?[a-z]+>/gi, "").trim()}&rdquo;
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-line">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={!stemsReady}
                  onClick={handleTogglePlay}
                  className="btn-detent px-4 py-2 rounded-full bg-ink text-white font-medium text-[13px] inline-flex items-center gap-2 hover:opacity-90 disabled:opacity-40 cursor-pointer"
                >
                  {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                  {isPlaying ? "Stop" : activeTake === "B" && fitMs ? "Play Fixed Audio" : "Play Overlap"}
                </button>

                <button
                  type="button"
                  disabled={isFitting}
                  onClick={() => void handleLiveAutoFit()}
                  className="btn-detent px-4 py-2 rounded-full bg-tally text-white font-medium text-[13px] inline-flex items-center gap-2 hover:brightness-105 disabled:opacity-45 cursor-pointer"
                >
                  {isFitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {isFitting ? "Fitting at 1.00×..." : fitMs ? "Re-Run Auto-Fit" : "Auto-Fit at 1.00×"}
                </button>
              </div>

              {status && (
                <span className={`text-[12.5px] ${isError ? "text-fail" : "text-ink-muted"}`}>
                  {status}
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
                    <div
                      className="pointer-events-none absolute inset-y-0 border-l border-dashed border-ink/35"
                      style={{ left: `${(4000 / 4800) * 100}%` }}
                    />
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
