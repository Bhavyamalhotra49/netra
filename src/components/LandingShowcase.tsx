"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  Film,
  Globe2,
  Loader2,
  Pause,
  Play,
  Scissors,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { sanitizeErrorMessage } from "@/lib/sarvam/safeError";
import { base64ToArrayBuffer, parseWavHeader } from "@/lib/wavPeaks";

const GAP_MS = 6000;
const ORIGINAL_SCRIPT =
  "<whisper>वाराणसी स्टेशन पर आधी रात है... एक परछाईं प्लेटफॉर्म पर धीरे-धीरे आगे बढ़ती है।</whisper>";

const SCRIPT_BENCHMARKS = [
  { lang: "Marathi", code: "mr-IN", ms: 3360, pct: "Baseline", fits: true },
  { lang: "Telugu", code: "te-IN", ms: 3600, pct: "+7.1%", fits: true },
  { lang: "Bengali", code: "bn-IN", ms: 4080, pct: "+21.4%", fits: false },
  { lang: "Tamil", code: "ta-IN", ms: 4400, pct: "+31.0%", fits: false },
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
  const [fitPasses, setFitPasses] = useState(1);
  const [activeTake, setActiveTake] = useState<"A" | "B">("A");
  const [isPlaying, setIsPlaying] = useState(false);
  const [isFitting, setIsFitting] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [status, setStatus] = useState("Press Play to hear the narrator talk over Ritu at 6.00s.");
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
    setStatus("Running closed-loop fit: rewrite → preflight lint → TTS → RIFF/WAV clock...");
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
      setFitPasses(data.trace?.passes?.length ?? 1);
      setActiveTake("B");
      setStatus(
        `Locked in ${data.trace?.passes?.length ?? 1} pass: ${(origMs / 1000).toFixed(2)}s → ${(data.wav.durationMs / 1000).toFixed(2)}s at 1.00×. Press Play to hear clean entry.`
      );
      void playTake("B");
    } catch (err) {
      setIsError(true);
      setStatus(sanitizeErrorMessage(err, "Live auto-fit failed — open Studio to test."));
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
    <div className="min-h-screen bg-[#08080a] text-ink flex flex-col selection:bg-tally/25 selection:text-ink">
      {/* Crisp top navigation */}
      <header className="h-[58px] border-b border-line/80 bg-[#0b0b0d]/90 backdrop-blur-sm sticky top-0 z-30">
        <div className="max-w-[1160px] h-full mx-auto px-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <svg aria-hidden="true" width="20" height="20" viewBox="0 0 18 18" className="shrink-0">
              <rect x="1" y="1" width="16" height="16" rx="3" fill="#18181b" stroke="#323238" />
              <circle cx="9" cy="9" r="4.2" fill="none" stroke="#d99b26" strokeWidth="1.4" />
              <circle cx="9" cy="9" r="1.2" fill="#d99b26" />
            </svg>
            <span className="font-semibold text-[15px] tracking-[-0.02em]">NETRA</span>
            <span className="hidden sm:inline font-mono text-[9.5px] tracking-[0.06em] text-tally bg-tally/10 border border-tally/30 px-1.5 py-0.5 rounded-[3px]">
              MIB-2026
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <Link
              href="/studio?tab=dubs"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[4px] text-[12px] text-ink-muted hover:text-ink transition-colors"
            >
              <Globe2 className="w-3.5 h-3.5" /> Pan-India Dubs
            </Link>
            <Link
              href="/studio"
              className="btn-detent inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[4px] bg-ink text-[#08080a] font-medium text-[12.5px] hover:opacity-90"
            >
              Open Studio <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero section */}
      <main className="flex-1">
        <section className="max-w-[1160px] mx-auto px-5 pt-12 pb-14 lg:pt-16 lg:pb-20 grid grid-cols-1 lg:grid-cols-[1.05fr_1fr] gap-10 lg:gap-12 items-center">
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-pass bg-pass/10 border border-pass/30 px-2 py-0.5 rounded-[3px]">
                <ShieldCheck className="w-3 h-3" /> Air-Gapped Local Video Proxy
              </span>
              <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-faint">
                Powered by Sarvam AI
              </span>
            </div>

            <h1 className="text-[34px] sm:text-[42px] font-semibold tracking-[-0.03em] leading-[1.08] text-ink">
              Silence-locked audio description for Indian cinema.
            </h1>

            <p className="text-[15px] text-ink-muted leading-relaxed max-w-[520px]">
              Under India&apos;s MIB-2026 accessibility mandate, films and OTT releases need Audio Description for blind and low-vision viewers. Expressive Indian narration stretches unpredictably across languages and talks straight over actors. NETRA measures exact RIFF/WAV headers without FFmpeg and locks every cue into dialogue silence gaps at natural <span className="font-mono text-ink">1.00×</span> speed.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/studio"
                className="btn-detent px-5 py-2.5 rounded-[5px] bg-tally text-[#09090a] font-semibold text-[13.5px] inline-flex items-center gap-2 hover:brightness-105"
              >
                Open Mastering Studio <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/studio?tab=dubs"
                className="btn-detent px-4 py-2.5 rounded-[5px] bg-panel border border-line-strong hover:border-ink-muted text-ink text-[13px] inline-flex items-center gap-2"
              >
                <Globe2 className="w-3.5 h-3.5 text-tally" /> 6-Language Dub Matrix
              </Link>
            </div>

            <div className="grid grid-cols-3 gap-4 pt-4 border-t border-line/80 max-w-[480px]">
              <div>
                <div className="font-mono text-[16px] font-semibold text-ink tabular-nums">0 bytes</div>
                <div className="text-[11px] text-ink-faint mt-0.5">Video uploaded to cloud</div>
              </div>
              <div>
                <div className="font-mono text-[16px] font-semibold text-ink tabular-nums">48 kHz</div>
                <div className="text-[11px] text-ink-faint mt-0.5">-9 dB auto-ducked PCM</div>
              </div>
              <div>
                <div className="font-mono text-[16px] font-semibold text-ink tabular-nums">6 scripts</div>
                <div className="text-[11px] text-ink-faint mt-0.5">Glossary-locked dubs</div>
              </div>
            </div>
          </div>

          {/* Interactive Live Proof Card */}
          <div className="bg-panel border border-line-strong rounded-[8px] p-5 flex flex-col gap-4 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-tally">
                  Live Audition · Varanasi Platform (hi-IN)
                </div>
                <div className="text-[13px] font-medium text-ink mt-0.5">
                  Actor dialogue enters at 6.00s — hear the difference
                </div>
              </div>
              <span
                className={`font-mono text-[10px] font-medium px-2 py-0.5 rounded-[3px] border tabular-nums shrink-0 ${
                  isOverflow
                    ? "bg-fail/15 border-fail/50 text-fail"
                    : "bg-pass/15 border-pass/50 text-pass"
                }`}
              >
                {isOverflow
                  ? `OVERRUN +${((shownMs - GAP_MS) / 1000).toFixed(2)}s`
                  : `LOCKED +${((GAP_MS - shownMs) / 1000).toFixed(2)}s`}
              </span>
            </div>

            {/* A/B toggle once live Auto-Fit completes */}
            {fitMs !== null && (
              <div className="grid grid-cols-2 bg-well border border-line rounded-[4px] p-0.5 font-mono text-[10.5px]">
                <button
                  type="button"
                  onClick={() => void playTake("A")}
                  className={`btn-detent py-1.5 rounded-[3px] cursor-pointer ${
                    activeTake === "A"
                      ? "bg-fail/20 text-fail border border-fail/40"
                      : "text-ink-muted hover:text-ink border border-transparent"
                  }`}
                >
                  A · Before ({(origMs / 1000).toFixed(2)}s Collision)
                </button>
                <button
                  type="button"
                  onClick={() => void playTake("B")}
                  className={`btn-detent py-1.5 rounded-[3px] cursor-pointer ${
                    activeTake === "B"
                      ? "bg-pass/20 text-pass border border-pass/40"
                      : "text-ink-muted hover:text-ink border border-transparent"
                  }`}
                >
                  B · After ({(fitMs / 1000).toFixed(2)}s · {fitPasses} pass)
                </button>
              </div>
            )}

            {/* Real two-track timing visual */}
            <div className="relative bg-well border border-line rounded-[5px] p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between font-mono text-[9.5px] text-ink-faint tabular-nums">
                <span>0.0s</span>
                <span className="text-ink">ACTOR IN 6.00s</span>
                <span>9.6s</span>
              </div>

              <div className="relative flex flex-col gap-1.5">
                <div className="relative h-[30px] bg-canvas border border-line rounded-[3px] overflow-hidden">
                  <div
                    className={`h-full transition-[width,background-color] duration-300 ${
                      isOverflow
                        ? "hatch-collision border-r border-fail"
                        : "bg-pass/20 border-r border-pass"
                    }`}
                    style={{ width: `${adBarPct}%` }}
                  />
                  <span className="absolute left-2 top-1/2 -translate-y-1/2 font-mono text-[10px] text-ink tabular-nums">
                    A2 · AD Narrator ({(shownMs / 1000).toFixed(2)}s)
                  </span>
                </div>

                <div className="relative h-[30px] bg-canvas border border-line rounded-[3px] overflow-hidden">
                  <div
                    className={`absolute inset-y-0 rounded-[2px] border transition-colors ${
                      collidingNow
                        ? "bg-fail/45 border-fail"
                        : isPlaying && elapsedMs >= GAP_MS && !isOverflow
                          ? "bg-pass/20 border-pass"
                          : "hatch-locked border-line-strong"
                    }`}
                    style={{ left: `${gapBarPct}%`, width: "26%" }}
                  />
                  <span
                    className="absolute top-1/2 -translate-y-1/2 font-mono text-[10px] text-ink-muted pl-2"
                    style={{ left: `${gapBarPct}%` }}
                  >
                    {collidingNow ? "COLLISION" : "A1 · Ritu"}
                  </span>
                </div>

                {/* Silence boundary line */}
                <div
                  className="pointer-events-none absolute inset-y-0 w-px border-l border-dashed border-ink/50"
                  style={{ left: `${gapBarPct}%` }}
                />
                {/* Live playhead */}
                {elapsedMs > 0 && (
                  <div
                    className="pointer-events-none absolute inset-y-0 w-[1.5px] bg-tally"
                    style={{ left: `${playheadPct}%` }}
                  />
                )}
              </div>

              <p
                className="text-[12.5px] text-ink-muted leading-relaxed pt-1 border-t border-line/70"
                style={{ fontFamily: "var(--font-indic)" }}
              >
                {(activeTake === "B" && fitText ? fitText : ORIGINAL_SCRIPT)
                  .replace(/<\/?[a-z]+>/gi, "")
                  .trim()}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!stemsReady}
                onClick={handleTogglePlay}
                className="btn-detent py-2.5 px-3.5 rounded-[5px] bg-ink text-[#09090a] font-semibold text-[12.5px] inline-flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-40 cursor-pointer"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                {isPlaying
                  ? "Stop Audition"
                  : activeTake === "B" && fitMs
                    ? "Play Locked Take"
                    : "Play Collision (8.40s)"}
              </button>

              <button
                type="button"
                disabled={isFitting}
                onClick={() => void handleLiveAutoFit()}
                className={`btn-detent py-2.5 px-3.5 rounded-[5px] bg-pass text-[#071510] font-semibold text-[12.5px] inline-flex items-center justify-center gap-2 hover:brightness-105 disabled:opacity-45 cursor-pointer ${
                  isFitting ? "scan-overlay" : ""
                }`}
              >
                {isFitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                {isFitting ? "Auto-Fitting Live..." : fitMs ? "Re-Run Live Auto-Fit" : "Fix Live · Auto-Fit 1.00×"}
              </button>
            </div>

            <p className={`font-mono text-[10.5px] leading-snug ${isError ? "text-fail" : "text-ink-muted"}`}>
              {status}
            </p>
          </div>
        </section>

        {/* Empirical Benchmark Section (Beta Testers evidence) */}
        <section className="border-t border-line/80 bg-[#0b0b0d]">
          <div className="max-w-[1160px] mx-auto px-5 py-12 grid grid-cols-1 lg:grid-cols-[1fr_1.2fr] gap-8 items-center">
            <div className="flex flex-col gap-2.5">
              <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-tally">
                Measured Expressive Timing Spread
              </span>
              <h2 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">
                Same film scene. Same 4.00s silence gap. 31% spread across Indian scripts.
              </h2>
              <p className="text-[13px] text-ink-muted leading-relaxed">
                Naive character-count math breaks on expressive Indian audio. Adding <span className="font-mono text-ink">&lt;whisper&gt;</span> stretches duration by +26.4%, and Tamil runs 1,040 ms longer than Marathi for the exact same beat. NETRA audits every language against the film&apos;s fixed gap and auto-fits only the colliding tracks.
              </p>
            </div>

            <div className="bg-panel border border-line rounded-[6px] p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between font-mono text-[10px] text-ink-faint">
                <span>MEASURED RIFF/WAV DURATION (1.00× PACE)</span>
                <span>FIXED GAP: 4.00s</span>
              </div>
              {SCRIPT_BENCHMARKS.map((row) => {
                const widthPct = Math.min(100, (row.ms / 4800) * 100);
                return (
                  <div key={row.code} className="grid grid-cols-[96px_1fr_76px] items-center gap-3">
                    <div className="font-mono text-[11px] text-ink">
                      {row.lang} <span className="text-ink-faint text-[9.5px]">{row.code.split("-")[0]}</span>
                    </div>
                    <div className="relative h-[22px] bg-well border border-line rounded-[3px] overflow-hidden">
                      <div
                        className={`h-full ${row.fits ? "bg-pass/25 border-r border-pass" : "hatch-collision border-r border-fail"}`}
                        style={{ width: `${widthPct}%` }}
                      />
                      <span className="absolute left-2 top-1/2 -translate-y-1/2 font-mono text-[10px] text-ink tabular-nums">
                        {(row.ms / 1000).toFixed(2)}s
                      </span>
                      <div
                        className="pointer-events-none absolute inset-y-0 w-px border-l border-dashed border-ink/55"
                        style={{ left: `${(4000 / 4800) * 100}%` }}
                      />
                    </div>
                    <div className={`font-mono text-[10.5px] text-right tabular-nums ${row.fits ? "text-pass" : "text-fail"}`}>
                      {row.fits ? <span className="inline-flex items-center gap-1"><Check className="w-3 h-3" />{row.pct}</span> : row.pct}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Built for Indian Production Houses Strip */}
        <section className="border-t border-line/80 max-w-[1160px] mx-auto px-5 py-12">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-panel border border-line rounded-[6px] p-4 flex flex-col gap-2">
              <ShieldCheck className="w-4 h-4 text-pass" />
              <h3 className="text-[13px] font-semibold text-ink">Air-Gapped Video Proxy</h3>
              <p className="text-[12px] text-ink-muted leading-relaxed">
                Drop unreleased .MP4 cuts locally. Audio is extracted in browser memory — 0 video bytes leave your workstation.
              </p>
            </div>
            <div className="bg-panel border border-line rounded-[6px] p-4 flex flex-col gap-2">
              <Scissors className="w-4 h-4 text-tally" />
              <h3 className="text-[13px] font-semibold text-ink">CBFC Ripple Re-Conform</h3>
              <p className="text-[12px] text-ink-muted leading-relaxed">
                Last-minute censor trims shrink silence windows automatically and re-fit only affected cues in seconds.
              </p>
            </div>
            <div className="bg-panel border border-line rounded-[6px] p-4 flex flex-col gap-2">
              <Globe2 className="w-4 h-4 text-ink" />
              <h3 className="text-[13px] font-semibold text-ink">Formal + Glossary Lock</h3>
              <p className="text-[12px] text-ink-muted leading-relaxed">
                Broadcast-formal translations across 6 Indian languages with character &amp; location names pinned verbatim.
              </p>
            </div>
            <div className="bg-panel border border-line rounded-[6px] p-4 flex flex-col gap-2">
              <Film className="w-4 h-4 text-ink" />
              <h3 className="text-[13px] font-semibold text-ink">48 kHz + Director QC PDF</h3>
              <p className="text-[12px] text-ink-muted leading-relaxed">
                Export -9 dB auto-ducked 48 kHz WAV masters, SMPTE 24/25/23.976 sidecars, and printable MIB-2026 sign-off sheets.
              </p>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
