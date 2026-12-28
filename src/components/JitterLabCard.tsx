"use client";

import { useEffect, useRef, useState } from "react";
import { Activity, AlertTriangle, Loader2, Play, ShieldAlert, Square } from "lucide-react";

interface JitterTake {
  run: number;
  durationMs: number;
  deltaMs: number;
  fits: boolean;
  effectiveCps: number;
  isTailSpike: boolean;
  audioBase64: string;
}

interface JitterResponse {
  gapMs: number;
  stats: { runs: number; minMs: number; maxMs: number; meanMs: number; stdDevMs: number; spreadMs: number; breachCount: number };
  takes: JitterTake[];
}

const BASELINE_N10 = [
  { run: 1, ms: 6240, spike: false }, { run: 2, ms: 5920, spike: false },
  { run: 3, ms: 5280, spike: false }, { run: 4, ms: 6000, spike: false },
  { run: 5, ms: 6240, spike: false }, { run: 6, ms: 5920, spike: false },
  { run: 7, ms: 9440, spike: true },  { run: 8, ms: 6240, spike: false },
  { run: 9, ms: 6080, spike: false }, { run: 10, ms: 6560, spike: false },
];

export function JitterLabCard({ hasApiKey, gapMs = 6000 }: { hasApiKey: boolean; gapMs?: number }) {
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState<JitterResponse | null>(null);
  const [playingRun, setPlayingRun] = useState<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const stopAudio = () => {
    if (audioRef.current) { audioRef.current.pause(); audioRef.current = null; }
    setPlayingRun(null);
  };

  useEffect(() => () => stopAudio(), []);

  const togglePlay = (t: JitterTake) => {
    if (playingRun === t.run) { stopAudio(); return; }
    stopAudio();
    const audio = new Audio(`data:audio/wav;base64,${t.audioBase64}`);
    audio.onended = () => setPlayingRun(null);
    audio.onerror = () => setPlayingRun(null);
    audioRef.current = audio;
    setPlayingRun(t.run);
    void audio.play().catch(() => setPlayingRun(null));
  };

  const runProbe = async () => {
    stopAudio();
    setIsRunning(true);
    setError(null);
    try {
      const res = await fetch("/api/jitter-probe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gapMs, runs: 4 }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Probe failed.");
      setLive(json as JitterResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Probe failed.");
    } finally {
      setIsRunning(false);
    }
  };

  const rulerGap = live?.gapMs ?? 6000;
  const maxMs = live ? Math.max(rulerGap * 1.35, live.stats.maxMs * 1.08) : 10000;
  const gapPct = Math.min(92, (rulerGap / maxMs) * 100);

  return (
    <section className="bg-panel border border-line rounded-[12px] p-5 flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-tally" />
            <h3 className="text-[14.5px] font-semibold text-ink">Stochastic TTS Variance &amp; Tail-Spike Lab</h3>
            <span className="px-2 py-0.5 rounded-full text-[10.5px] font-mono bg-well text-ink-muted">
              {live ? "LIVE 4× PROBE" : "VERIFIED n=10 BASELINE"}
            </span>
          </div>
          <p className="text-[12.5px] text-ink-muted mt-1 max-w-2xl">
            Identical <code className="font-mono text-ink">&lt;whisper&gt;</code> calls at <code className="font-mono text-ink">1.00×</code> drift across takes. Run 4 live takes to audition every dot against the actor wall and see NETRA&apos;s <span className="font-mono text-ink">&lt; 9.8 ch/s</span> Tail-Spike Guard.
          </p>
        </div>
        <button
          type="button"
          disabled={!hasApiKey || isRunning}
          onClick={() => void runProbe()}
          className="btn-detent px-3.5 py-2 rounded-[8px] text-[12.5px] font-medium bg-ink text-raised hover:opacity-90 disabled:opacity-45 inline-flex items-center gap-2 cursor-pointer"
        >
          {isRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Activity className="w-3.5 h-3.5" />}
          {isRunning ? "Sampling 4 takes..." : "Run 4× Live Variance Probe"}
        </button>
      </div>

      {error && (
        <div className="px-3 py-2 rounded-[8px] bg-fail/10 text-fail text-[12px] flex items-center gap-2">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" /><span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[12px]">
        <div className="bg-raised border border-line rounded-[8px] px-3 py-2">
          <div className="text-[10.5px] text-ink-faint uppercase">Min → Max</div>
          <div className="font-mono font-semibold text-ink mt-0.5 tabular-nums">
            {live ? `${(live.stats.minMs / 1000).toFixed(2)}s → ${(live.stats.maxMs / 1000).toFixed(2)}s` : "5.28s → 9.44s"}
          </div>
        </div>
        <div className="bg-raised border border-line rounded-[8px] px-3 py-2">
          <div className="text-[10.5px] text-ink-faint uppercase">Spread / σ</div>
          <div className="font-mono font-semibold text-ink mt-0.5 tabular-nums">
            {live ? `${live.stats.spreadMs} ms · σ ${live.stats.stdDevMs} ms` : "4160 ms · +84.4% peak"}
          </div>
        </div>
        <div className="bg-raised border border-line rounded-[8px] px-3 py-2">
          <div className="text-[10.5px] text-ink-faint uppercase">Actor Breaches</div>
          <div className="font-mono font-semibold text-fail mt-0.5 tabular-nums">
            {live ? `${live.stats.breachCount}/${live.stats.runs} over ${(rulerGap / 1000).toFixed(2)}s` : "6/10 over 6.00s"}
          </div>
        </div>
        <div className="bg-raised border border-line rounded-[8px] px-3 py-2">
          <div className="text-[10.5px] text-ink-faint uppercase">Same-Char Drift</div>
          <div className="font-mono font-semibold text-ink mt-0.5 tabular-nums">bn 6.48s vs te 8.00s</div>
          <div className="text-[10px] text-ink-faint">Both 85 chars (+1.52s)</div>
        </div>
      </div>

      <div className="bg-raised border border-line rounded-[10px] p-3.5">
        <div className="flex items-center justify-between text-[11px] text-ink-muted mb-2 font-mono">
          <span>0.00s</span>
          <span className="text-fail font-medium">Actor Dialogue Wall ({(rulerGap / 1000).toFixed(2)}s)</span>
          <span>{(maxMs / 1000).toFixed(1)}s</span>
        </div>
        <div className="relative h-12 rounded-[6px] bg-well border border-line/70 overflow-hidden">
          <div className="absolute top-0 bottom-0 right-0 bg-fail/10" style={{ left: `${gapPct}%` }} />
          <div className="absolute top-0 bottom-0 border-l-2 border-dashed border-fail/80 z-10" style={{ left: `${gapPct}%` }} />
          {live
            ? live.takes.map((t) => {
                const left = `${Math.min(97, Math.max(3, (t.durationMs / maxMs) * 100))}%`;
                const active = playingRun === t.run;
                return (
                  <button
                    key={t.run}
                    type="button"
                    onClick={() => togglePlay(t)}
                    title={`Take ${t.run}: ${(t.durationMs / 1000).toFixed(2)}s (${t.effectiveCps} ch/s) — Click to audition`}
                    className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 z-20 w-7 h-7 rounded-full flex items-center justify-center text-[10.5px] font-mono font-bold shadow cursor-pointer ${
                      active ? "ring-2 ring-ink bg-ink text-raised" : t.isTailSpike ? "bg-tally text-white" : t.fits ? "bg-pass text-white" : "bg-fail text-white"
                    }`}
                    style={{ left }}
                  >
                    {active ? <Square className="w-2.5 h-2.5 fill-current" /> : t.run}
                  </button>
                );
              })
            : BASELINE_N10.map((r) => (
                <div
                  key={r.run}
                  title={`Run #${r.run}: ${(r.ms / 1000).toFixed(2)}s${r.spike ? " (Tail spike caught by <9.8 ch/s guard)" : ""}`}
                  className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 z-20 rounded-full flex items-center justify-center font-mono text-[9.5px] font-bold ${
                    r.spike ? "w-6 h-6 bg-tally text-white ring-2 ring-tally/30" : r.ms <= 6000 ? "w-4 h-4 bg-pass/85 text-white" : "w-4 h-4 bg-fail/80 text-white"
                  }`}
                  style={{ left: `${Math.min(97, Math.max(3, (r.ms / maxMs) * 100))}%` }}
                >
                  {r.spike ? "!" : ""}
                </div>
              ))}
        </div>

        {live && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3">
            {live.takes.map((t) => {
              const active = playingRun === t.run;
              return (
                <button
                  key={t.run}
                  type="button"
                  onClick={() => togglePlay(t)}
                  className={`px-2.5 py-2 rounded-[8px] border text-left cursor-pointer ${active ? "border-ink bg-ink text-raised" : "border-line bg-panel hover:bg-well text-ink"}`}
                >
                  <div className="flex items-center justify-between text-[11.5px] font-medium">
                    <span className="inline-flex items-center gap-1">
                      {active ? <Square className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current" />} Take #{t.run}
                    </span>
                    <span className={`font-mono ${!active && (t.fits ? "text-pass" : "text-fail")}`}>{(t.durationMs / 1000).toFixed(2)}s</span>
                  </div>
                  <div className={`text-[10.5px] mt-0.5 flex items-center justify-between ${active ? "opacity-80" : "text-ink-muted"}`}>
                    <span>{t.effectiveCps} ch/s</span>
                    {t.isTailSpike ? <span className="inline-flex items-center gap-0.5 text-tally font-medium"><ShieldAlert className="w-3 h-3" /> Spike</span> : <span>{t.fits ? "Fits" : `+${(t.deltaMs / 1000).toFixed(2)}s`}</span>}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="bg-raised border border-line rounded-[10px] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px]">
        <div className="text-ink-muted">
          <span className="font-semibold text-ink">120-min feature × 11 Indian languages (MIB-2026 AD):</span> ~18k chars/lang @ ₹20/10k
        </div>
        <div className="flex items-center gap-2 font-mono text-[11.5px]">
          <span className="px-2 py-0.5 rounded bg-pass/15 text-pass font-semibold">₹396 TTS (11 langs)</span>
          <span className="text-ink-faint">vs</span>
          <span className="line-through text-ink-muted">₹5.5L manual booth</span>
        </div>
      </div>
    </section>
  );
}
