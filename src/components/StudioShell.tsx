"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  Clapperboard,
  Download,
  FileText,
  Film,
  Layers,
  Loader2,
  Music,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Upload,
} from "lucide-react";
import { formatSmpte, parseGlossaryTerms } from "@/audio/broadcastCore.mjs";
import { applyCbfcCutToGap } from "@/audio/cbfcConform.mjs";
import { extractSilenceWindows } from "@/audio/srtGapExtractor.mjs";
import { buildImscTtml } from "@/audio/ttmlExport.mjs";
import { buildMibConformanceReport, generateMibSdhVtt } from "@/audio/mibCompliancePack.mjs";
import { DubMatrixPanel } from "@/components/DubMatrixPanel";
import { InspectorRail } from "@/components/InspectorRail";
import { MultitrackTimeline } from "@/components/MultitrackTimeline";
import { PeakMeter } from "@/components/PeakMeter";
import { StageMonitor } from "@/components/StageMonitor";
import { TelemetryLabPanel } from "@/components/TelemetryLabPanel";
import { buildComplianceReceipt, buildReelSrt, buildSrt, buildVtt, downloadTextFile } from "@/lib/export";
import { FEATURE_REEL_CUES } from "@/lib/featureReel";
import { buildSarvamBenchmarkJson, openDirectorQcCertificate } from "@/lib/qcReport";
import { INDIC_LANGUAGES, VALID_LANG_SET, type IndicLangCode } from "@/lib/sarvam/markup";
import { sanitizeErrorMessage } from "@/lib/sarvam/safeError";
import { SCENE_CUES } from "@/lib/scenes";
import { downloadBlob, extractAudioWavFromMedia, renderMixdownWav } from "@/lib/wavMixdown";
import { base64ToArrayBuffer, extractPeaks, formatTimecode, lintBeatClient, parseWavHeader } from "@/lib/wavPeaks";
import type {
  AutoFitTrace,
  CueScene,
  DiagnosticProbeRow,
  DubMatrixRow,
  FrameRate,
  ReelCueState,
  SaarasCheck,
  SynthesisTelemetry,
  TranslationRegister,
  ViewMode,
  WavHeaderInfo,
} from "@/types/studio";

interface AudioTake {
  adText: string;
  pace: number;
  buffer: AudioBuffer;
  rawBytes: ArrayBuffer;
  peaks: number[];
  wavInfo: WavHeaderInfo;
  telemetry: SynthesisTelemetry;
}

async function fetchStemBuffer(sceneId: string, track: "ad" | "actor"): Promise<ArrayBuffer | null> {
  const urls = [`/demo/${sceneId}-${track}.wav`];
  if (sceneId === "varanasi-station") urls.push(track === "ad" ? "/demo/ad-overflow.wav" : "/demo/actor-line.wav");
  urls.push(`/api/demo-wav?scene=${encodeURIComponent(sceneId)}&track=${track}`);
  for (const url of urls) {
    try {
      const r = await fetch(url, { cache: "no-store" });
      if (r.ok) return await r.arrayBuffer();
    } catch { /* next */ }
  }
  return null;
}

export function StudioShell() {
  const [workspaceTab, setWorkspaceTab] = useState<"stage" | "dubs" | "lab">("stage");
  const [importOpen, setImportOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  const [importedScenes, setImportedScenes] = useState<CueScene[]>([]);
  const [customScene, setCustomScene] = useState<CueScene | null>(null);
  const [activeSceneId, setActiveSceneId] = useState(SCENE_CUES[0].id);
  const [editedCopyByScene, setEditedCopyByScene] = useState<Record<string, { text: string; durationMs: number }>>({});
  const [reelStates, setReelStates] = useState<Record<string, ReelCueState>>({});
  const [isMasteringReel, setIsMasteringReel] = useState(false);
  const [masterProgress, setMasterProgress] = useState("");
  const [probes, setProbes] = useState<DiagnosticProbeRow[]>([]);
  const [isProbing, setIsProbing] = useState(false);

  const allScenes = useMemo(() => {
    const base = importedScenes.length > 0 ? importedScenes : SCENE_CUES;
    return customScene ? [...base, customScene] : base;
  }, [customScene, importedScenes]);

  const scene = useMemo(() => allScenes.find((c) => c.id === activeSceneId) ?? allScenes[0], [activeSceneId, allScenes]);
  const actorStartsAtZero = activeSceneId === "custom-upload";

  const [mode, setMode] = useState<ViewMode>("master");
  const [adText, setAdText] = useState(scene.adText);
  const [speaker, setSpeaker] = useState(scene.defaultSpeaker);
  const [languageCode, setLanguageCode] = useState<IndicLangCode>(scene.languageCode);
  const [targetLang, setTargetLang] = useState<IndicLangCode>("en-IN");
  const [gapMs, setGapMs] = useState(scene.gapMs);
  const [pace, setPace] = useState(1.0);
  const [fps, setFps] = useState<FrameRate>(24);
  const [autoDuck, setAutoDuck] = useState(true);
  const [register, setRegister] = useState<TranslationRegister>("formal");
  const [glossaryText, setGlossaryText] = useState("Varanasi, Ritu");
  const [cbfcTrimAppliedMs, setCbfcTrimAppliedMs] = useState(0);

  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const bundledVideoUrl =
    activeSceneId === "varanasi-station" || activeSceneId === "reel-01-varanasi"
      ? "/demo/varanasi-station.mp4"
      : null;
  const effectiveVideoUrl = videoUrl ?? bundledVideoUrl;
  const [videoName, setVideoName] = useState<string | null>(null);

  const [hasApiKey, setHasApiKey] = useState(false);
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [isAutoFitting, setIsAutoFitting] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [isAnalyzingClip, setIsAnalyzingClip] = useState(false);
  const [isVerifyingAd, setIsVerifyingAd] = useState(false);
  const [isExportingWav, setIsExportingWav] = useState(false);
  const [isDraftingReel, setIsDraftingReel] = useState(false);
  const [isDescribingFrame, setIsDescribingFrame] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [isError, setIsError] = useState(false);

  const [dubRows, setDubRows] = useState<DubMatrixRow[]>([]);
  const [isCompilingDubs, setIsCompilingDubs] = useState(false);
  const [dubScope, setDubScope] = useState<"core6" | "all11">("all11");
  const [dubProgress, setDubProgress] = useState("");
  const [retryingDubLang, setRetryingDubLang] = useState<string | null>(null);
  const [fittingDubLang, setFittingDubLang] = useState<string | null>(null);
  const [playingDubLang, setPlayingDubLang] = useState<string | null>(null);

  const [wavInfo, setWavInfo] = useState<WavHeaderInfo | null>(null);
  const [actorDurationMs, setActorDurationMs] = useState(0);
  const [adPeaks, setAdPeaks] = useState<number[]>([]);
  const [actorPeaks, setActorPeaks] = useState<number[]>([]);
  const [saarasCheck, setSaarasCheck] = useState<SaarasCheck | null>(null);
  const [autoFitTrace, setAutoFitTrace] = useState<AutoFitTrace | null>(null);
  const [activeTake, setActiveTake] = useState<"A" | "B" | null>(null);
  const [telemetry, setTelemetry] = useState<SynthesisTelemetry>({ latencyMs: null, requestId: null, warnings: [], source: "none" });
  const [isPlaying, setIsPlaying] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [analyserNode, setAnalyserNode] = useState<AnalyserNode | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const masterBusRef = useRef<GainNode | null>(null);
  const adBufferRef = useRef<AudioBuffer | null>(null);
  const adRawBytesRef = useRef<ArrayBuffer | null>(null);
  const actorBufferRef = useRef<AudioBuffer | null>(null);
  const customActorBufferRef = useRef<AudioBuffer | null>(null);
  const takeARef = useRef<AudioTake | null>(null);
  const takeBRef = useRef<AudioTake | null>(null);
  const adSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const actorSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const bedSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const dubSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const srtInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const startOffsetRef = useRef(0);
  const startCtxTimeRef = useRef(0);
  const rafRef = useRef(0);
  const loadSeqRef = useRef(0);

  const lint = useMemo(() => lintBeatClient(adText), [adText]);
  const adDurationMs = wavInfo?.durationMs ?? 0;
  const actorOffsetMs = actorStartsAtZero ? 0 : gapMs;
  const totalMs = Math.max(adDurationMs, actorOffsetMs + (actorDurationMs || 2200), gapMs + 1500);
  const deltaMs = adDurationMs > 0 ? gapMs - adDurationMs : 0;
  const fits = adDurationMs === 0 || deltaMs >= 0;
  const isOverflow = adDurationMs > 0 && deltaMs < 0;
  const recommendedPace = adDurationMs > 0 && adDurationMs > gapMs ? Number(Math.min(1.6, Math.max(1.05, adDurationMs / gapMs)).toFixed(2)) : 1.0;

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("tab") === "dubs") setWorkspaceTab("dubs");
    else if (params.get("tab") === "lab") setWorkspaceTab("lab");
  }, []);

  useEffect(() => {
    return () => { if (videoUrl) URL.revokeObjectURL(videoUrl); };
  }, [videoUrl]);

  const rememberCue = useCallback((sceneId: string, text: string, durationMs: number) => {
    setEditedCopyByScene((prev) => ({ ...prev, [sceneId]: { text, durationMs } }));
  }, []);

  const ensureAudioGraph = useCallback(() => {
    if (!audioCtxRef.current) {
      const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      const master = ctx.createGain();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      master.connect(analyser);
      analyser.connect(ctx.destination);
      audioCtxRef.current = ctx;
      masterBusRef.current = master;
      setAnalyserNode(analyser);
    }
    return { ctx: audioCtxRef.current, bus: masterBusRef.current! };
  }, []);

  const stopSources = useCallback(() => {
    [adSourceRef, actorSourceRef, bedSourceRef, dubSourceRef].forEach((ref) => {
      if (ref.current) { try { ref.current.stop(); } catch { /* stopped */ } ref.current = null; }
    });
    cancelAnimationFrame(rafRef.current);
    setIsPlaying(false);
    setPlayingDubLang(null);
  }, []);

  const resetPlayback = useCallback(() => {
    stopSources();
    startOffsetRef.current = 0;
    setElapsedMs(0);
  }, [stopSources]);

  const applyAudioBase64ToStage = useCallback(async (audioBase64: string, durationHintMs?: number) => {
    const ab = base64ToArrayBuffer(audioBase64);
    const { ctx } = ensureAudioGraph();
    const hdr = parseWavHeader(ab.slice(0));
    const decoded = await ctx.decodeAudioData(ab.slice(0));
    adRawBytesRef.current = ab.slice(0); adBufferRef.current = decoded;
    setAdPeaks(extractPeaks(decoded, 128));
    setWavInfo(hdr ?? { durationMs: durationHintMs ?? Math.round(decoded.duration * 1000), sampleRate: decoded.sampleRate, bitsPerSample: 16, channels: 1, byteSize: ab.byteLength });
  }, [ensureAudioGraph]);

  const loadSceneStems = useCallback(async (sceneId: string, apiAvailable: boolean, hasLocalAudio: boolean) => {
    const seq = ++loadSeqRef.current;
    adBufferRef.current = null; adRawBytesRef.current = null; actorBufferRef.current = null;
    takeARef.current = null; takeBRef.current = null;
    setActiveTake(null); setAutoFitTrace(null); setAdPeaks([]); setActorPeaks([]);
    setWavInfo(null); setActorDurationMs(0); setSaarasCheck(null); setDubRows([]);
    setTelemetry({ latencyMs: null, requestId: null, warnings: [], source: "none" });
    setIsError(false);

    if (sceneId === "custom-upload") {
      const uploaded = customActorBufferRef.current;
      if (uploaded) {
        actorBufferRef.current = uploaded;
        setActorPeaks(extractPeaks(uploaded, 96));
        setActorDurationMs(Math.round(uploaded.duration * 1000));
      }
      setStatusMessage("Uploaded clip ready.");
      return;
    }

    if (!hasLocalAudio) {
      setStatusMessage("Click Generate Audio to render this cue.");
      return;
    }

    const [adBytes, actorBytes] = await Promise.all([fetchStemBuffer(sceneId, "ad"), fetchStemBuffer(sceneId, "actor")]);
    if (seq !== loadSeqRef.current) return;
    const { ctx } = ensureAudioGraph();
    let loadedAd = false;

    if (adBytes) {
      try {
        const hdr = parseWavHeader(adBytes.slice(0));
        const decoded = await ctx.decodeAudioData(adBytes.slice(0));
        if (seq !== loadSeqRef.current) return;
        adRawBytesRef.current = adBytes.slice(0); adBufferRef.current = decoded;
        setAdPeaks(extractPeaks(decoded, 128));
        setWavInfo(hdr ?? { durationMs: Math.round(decoded.duration * 1000), sampleRate: decoded.sampleRate, bitsPerSample: 16, channels: 1, byteSize: adBytes.byteLength });
        setTelemetry({ latencyMs: null, requestId: null, warnings: [], source: "cache" });
        loadedAd = true;
      } catch { /* empty */ }
    }
    if (actorBytes) {
      try {
        const decoded = await ctx.decodeAudioData(actorBytes.slice(0));
        if (seq !== loadSeqRef.current) return;
        actorBufferRef.current = decoded;
        setActorPeaks(extractPeaks(decoded, 52));
        setActorDurationMs(Math.round(decoded.duration * 1000));
      } catch { /* empty */ }
    }
    setStatusMessage(loadedAd ? "Press Play (Space) to audition." : apiAvailable ? "Click Generate Audio to begin." : "Add API key to enable live generation.");
  }, [ensureAudioGraph]);

  const startFrom = useCallback(async (offsetMs: number, overrideTotalMs?: number) => {
    stopSources();
    const { ctx, bus } = ensureAudioGraph();
    if (ctx.state === "suspended") await ctx.resume();
    const adBuf = adBufferRef.current, actorBuf = actorBufferRef.current;
    if (!adBuf && !actorBuf) { setIsError(true); setStatusMessage("No audio loaded yet."); return; }
    const effectiveTotal = overrideTotalMs ?? totalMs;
    const now = ctx.currentTime;
    const clampedOffset = Math.max(0, Math.min(offsetMs, effectiveTotal));
    startOffsetRef.current = clampedOffset; startCtxTimeRef.current = now;

    if (mode !== "sdh" && !actorStartsAtZero) {
      const noiseLen = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
      const nd = noiseBuf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < noiseLen; i++) {
        const w = Math.random() * 2 - 1;
        nd[i] = ((last + 0.02 * w) / 1.02) * 2.0; last = nd[i] / 2.0;
      }
      const bed = ctx.createBufferSource(); bed.buffer = noiseBuf; bed.loop = true;
      const filter = ctx.createBiquadFilter(); filter.type = "lowpass"; filter.frequency.value = mode === "theater" ? 320 : 620;
      const bedGain = ctx.createGain();
      bedGain.gain.value = mode === "theater" ? 0.005 : 0.008;
      bed.connect(filter).connect(bedGain).connect(bus); bed.start(now); bedSourceRef.current = bed;
    }

    if (adBuf && clampedOffset < adBuf.duration * 1000) {
      const adGain = ctx.createGain(); adGain.gain.value = mode === "sdh" ? 0 : 1.0;
      const src = ctx.createBufferSource(); src.buffer = adBuf;
      src.connect(adGain).connect(bus); src.start(now, clampedOffset / 1000); adSourceRef.current = src;
    }
    if (actorBuf) {
      const actorStartMs = actorOffsetMs;
      if (clampedOffset < actorStartMs + actorBuf.duration * 1000) {
        const actorGain = ctx.createGain();
        const baseActorGain = mode === "sdh" ? 0 : mode === "theater" ? 0.52 : 0.95;
        if (autoDuck && adBuf && mode !== "sdh" && actorStartMs < adBuf.duration * 1000 && clampedOffset < adBuf.duration * 1000) {
          const duckGain = baseActorGain * 0.355;
          const releaseInSec = Math.max(0, (adBuf.duration * 1000 - clampedOffset) / 1000);
          actorGain.gain.setValueAtTime(duckGain, now);
          actorGain.gain.setValueAtTime(duckGain, now + releaseInSec);
          actorGain.gain.linearRampToValueAtTime(baseActorGain, now + releaseInSec + 0.16);
        } else {
          actorGain.gain.value = baseActorGain;
        }
        const src = ctx.createBufferSource(); src.buffer = actorBuf;
        src.connect(actorGain).connect(bus);
        if (clampedOffset < actorStartMs) src.start(now + (actorStartMs - clampedOffset) / 1000, 0);
        else src.start(now, (clampedOffset - actorStartMs) / 1000);
        actorSourceRef.current = src;
      }
    }

    setIsPlaying(true);
    const tick = () => {
      const currentMs = startOffsetRef.current + (ctx.currentTime - startCtxTimeRef.current) * 1000;
      if (currentMs >= effectiveTotal) { stopSources(); startOffsetRef.current = 0; setElapsedMs(0); return; }
      setElapsedMs(currentMs);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [actorOffsetMs, actorStartsAtZero, autoDuck, ensureAudioGraph, mode, stopSources, totalMs]);

  const togglePlay = useCallback(() => {
    if (isPlaying) {
      const ctx = audioCtxRef.current;
      const stoppedAt = ctx ? startOffsetRef.current + (ctx.currentTime - startCtxTimeRef.current) * 1000 : elapsedMs;
      stopSources(); startOffsetRef.current = Math.min(stoppedAt, totalMs); setElapsedMs(startOffsetRef.current);
      return;
    }
    void startFrom(elapsedMs >= totalMs - 40 ? 0 : elapsedMs);
  }, [elapsedMs, isPlaying, startFrom, stopSources, totalMs]);

  const handleSeek = useCallback((ms: number) => {
    startOffsetRef.current = ms; setElapsedMs(ms);
    if (isPlaying) void startFrom(ms);
  }, [isPlaying, startFrom]);

  const switchTake = useCallback((slot: "A" | "B") => {
    const target = slot === "A" ? takeARef.current : takeBRef.current;
    if (!target) return;
    const wasPlaying = isPlaying;
    stopSources();
    adBufferRef.current = target.buffer; adRawBytesRef.current = target.rawBytes;
    setAdPeaks(target.peaks); setWavInfo(target.wavInfo); setAdText(target.adText);
    setPace(target.pace); setTelemetry(target.telemetry); setSaarasCheck(null); setActiveTake(slot);
    startOffsetRef.current = 0; setElapsedMs(0); setIsError(false);
    setStatusMessage(slot === "A" ? `Before (${(target.wavInfo.durationMs / 1000).toFixed(2)}s)` : `After (${(target.wavInfo.durationMs / 1000).toFixed(2)}s)`);
    if (wasPlaying) void startFrom(0, Math.max(target.wavInfo.durationMs, actorOffsetMs + (actorDurationMs || 2200), gapMs + 1500));
  }, [actorDurationMs, actorOffsetMs, gapMs, isPlaying, startFrom, stopSources]);

  useEffect(() => {
    let active = true;
    (async () => {
      let apiAvailable = false;
      try { apiAvailable = Boolean(((await (await fetch("/api/health", { cache: "no-store" })).json()) as { hasApiKey: boolean }).hasApiKey); } catch { /* false */ }
      if (!active) return;
      setHasApiKey(apiAvailable);
      await loadSceneStems(SCENE_CUES[0].id, apiAvailable, true);
    })();
    return () => { active = false; stopSources(); };
  }, [loadSceneStems, stopSources]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "TEXTAREA" || tag === "INPUT" || tag === "SELECT") return;
      if (e.code === "Space" && workspaceTab === "stage") { e.preventDefault(); togglePlay(); }
      else if (e.key === "r" || e.key === "R" || e.key === "Home") resetPlayback();
      else if (e.key === "1") setMode("master");
      else if (e.key === "2") setMode("blindfold");
      else if (e.key === "3") setMode("sdh");
      else if (e.key === "4") setMode("theater");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [resetPlayback, togglePlay, workspaceTab]);

  const handleSelectScene = (sceneId: string) => {
    const next = allScenes.find((c) => c.id === sceneId);
    if (!next) return;
    resetPlayback();
    const saved = editedCopyByScene[next.id];
    const mastered = reelStates[next.id];
    setActiveSceneId(next.id);
    setAdText(mastered?.text ?? saved?.text ?? next.adText);
    setSpeaker(next.defaultSpeaker);
    setLanguageCode(next.languageCode);
    setTargetLang(next.languageCode === "hi-IN" ? "en-IN" : "hi-IN");
    setGapMs(next.gapMs);
    setCbfcTrimAppliedMs(0);
    setPace(1.0);

    if (next.isSongLock) {
      adBufferRef.current = null; adRawBytesRef.current = null; actorBufferRef.current = null;
      setAdPeaks([]); setActorPeaks([]); setWavInfo(null); setActorDurationMs(0);
      setIsError(false);
      setStatusMessage("Song & lyrics active — narration suppressed per MIB-2026.");
      return;
    }
    if (mastered?.audioBase64) {
      actorBufferRef.current = null; setActorPeaks([]); setActorDurationMs(0);
      setIsError(false); setStatusMessage(`Loaded mastered cue (${(mastered.durationMs / 1000).toFixed(2)}s).`);
      void applyAudioBase64ToStage(mastered.audioBase64, mastered.durationMs);
      return;
    }
    void loadSceneStems(next.id, hasApiKey, next.hasLocalAudio);
  };

  const handleLoadFeatureReel = () => {
    setImportOpen(false); resetPlayback();
    setImportedScenes(FEATURE_REEL_CUES);
    setReelStates({ "reel-04-song-lock": { status: "song-protected", text: FEATURE_REEL_CUES[3].adText, durationMs: 0, deltaMs: 0 } });
    const first = FEATURE_REEL_CUES[0];
    setActiveSceneId(first.id); setAdText(first.adText); setSpeaker(first.defaultSpeaker);
    setLanguageCode(first.languageCode); setTargetLang("en-IN"); setGapMs(first.gapMs); setCbfcTrimAppliedMs(0); setPace(1.0);
    setWorkspaceTab("stage");
    void loadSceneStems(first.id, hasApiKey, false);
    setStatusMessage("Loaded 6-cue film reel (5 gaps + 1 song lock).");
  };

  const handleMasterEntireReel = async () => {
    if (!hasApiKey || isMasteringReel) return;
    resetPlayback(); setIsMasteringReel(true); setIsError(false);
    let lockedCount = 0, songCount = 0;

    for (let i = 0; i < allScenes.length; i++) {
      const c = allScenes[i];
      if (c.isSongLock) {
        songCount++;
        setReelStates((prev) => ({ ...prev, [c.id]: { status: "song-protected", text: c.adText, durationMs: 0, deltaMs: 0 } }));
        continue;
      }
      setMasterProgress(`${i + 1}/${allScenes.length}`);
      setStatusMessage(`Mastering ${c.title}...`);
      setReelStates((prev) => ({ ...prev, [c.id]: { status: "compiling", text: c.adText, durationMs: 0, deltaMs: 0 } }));

      try {
        const cueText = c.id === activeSceneId ? adText : (editedCopyByScene[c.id]?.text ?? c.adText);
        const synthRes = await fetch("/api/synthesize", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: cueText, speaker: c.defaultSpeaker, languageCode: c.languageCode, pace: 1.0, windowMs: c.gapMs }),
        });
        const synthData = await synthRes.json();
        if (!synthRes.ok) throw new Error(synthData.error || "Synthesis failed.");

        let finalText = cueText, finalB64 = synthData.audioBase64 as string, finalDurationMs = Number(synthData.wav.durationMs), finalPasses = 0;
        if (finalDurationMs > c.gapMs) {
          const fitRes = await fetch("/api/autofit", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: cueText, speaker: c.defaultSpeaker, languageCode: c.languageCode, gapMs: c.gapMs, currentDurationMs: finalDurationMs }),
          });
          const fitData = await fitRes.json();
          if (fitRes.ok && fitData.audioBase64) {
            finalText = fitData.finalText; finalB64 = fitData.audioBase64;
            finalDurationMs = Number(fitData.wav.durationMs); finalPasses = fitData.trace?.passes?.length ?? 1;
          }
        }
        const cueDelta = c.gapMs - finalDurationMs;
        if (cueDelta >= 0) lockedCount++;
        rememberCue(c.id, finalText, finalDurationMs);
        setReelStates((prev) => ({ ...prev, [c.id]: { status: cueDelta >= 0 ? "locked" : "overrun", text: finalText, durationMs: finalDurationMs, deltaMs: cueDelta, passes: finalPasses, audioBase64: finalB64 } }));
        if (c.id === activeSceneId) { setAdText(finalText); await applyAudioBase64ToStage(finalB64, finalDurationMs); }
      } catch (err) {
        setReelStates((prev) => ({ ...prev, [c.id]: { status: "error", text: c.adText, durationMs: 0, deltaMs: 0, error: sanitizeErrorMessage(err) } }));
      }
    }
    setMasterProgress(""); setIsMasteringReel(false);
    setStatusMessage(`Reel ready: ${lockedCount} fitted${songCount ? ` · ${songCount} song protected` : ""}.`);
  };

  const handleLoadVideo = async (file: File) => {
    setImportOpen(false); resetPlayback();
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    setVideoUrl(URL.createObjectURL(file)); setVideoName(file.name); setWorkspaceTab("stage"); setIsError(false);

    if (!hasApiKey) {
      setStatusMessage(`Loaded ${file.name} locally (0 bytes uploaded).`);
      if (videoInputRef.current) videoInputRef.current.value = "";
      return;
    }
    setIsAnalyzingClip(true); setStatusMessage("Extracting audio locally & scanning dialogue gaps...");
    try {
      const { ctx } = ensureAudioGraph();
      const extracted = await extractAudioWavFromMedia(file, ctx, 30);
      const fd = new FormData();
      fd.append("file", extracted.wavBlob, "proxy-audio.wav");
      fd.append("clipDurationMs", String(Math.min(30000, extracted.durationMs)));
      const res = await fetch("/api/analyze-clip", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gap scan failed.");
      const detectedLang: "hi-IN" | "en-IN" = data.languageCode === "en-IN" ? "en-IN" : "hi-IN";
      const detectedGap = Number(data.analysis?.recommendedGapMs) || 4000;
      const uploadedScene: CueScene = {
        id: "custom-upload", index: "MP4", title: file.name.replace(/\.[^.]+$/, "").slice(0, 22) || "Film Clip",
        slugline: file.name, timeOfDay: "LOCAL", languageCode: detectedLang,
        defaultSpeaker: detectedLang === "en-IN" ? "simran_en_customer" : "ratan_hi_latenight_warm", gapMs: detectedGap,
        adText: detectedLang === "en-IN" ? "<whisper>In the quiet pause before speech begins, the frame holds steady.</whisper>" : "<whisper>संवाद शुरू होने से पहले के सन्नाटे में दृश्य स्थिर रहता है।</whisper>",
        tightAdText: detectedLang === "en-IN" ? "<whisper>The frame holds steady.</whisper>" : "<whisper>दृश्य स्थिर रहता है।</whisper>",
        actorName: "Film Track", actorCaption: data.transcript || "(No speech detected)", ambienceLabel: "local", hasLocalAudio: true,
      };
      customActorBufferRef.current = extracted.audioBuffer; adBufferRef.current = null; adRawBytesRef.current = null; actorBufferRef.current = extracted.audioBuffer;
      takeARef.current = null; takeBRef.current = null;
      setCustomScene(uploadedScene); setActiveSceneId("custom-upload"); setActiveTake(null); setAutoFitTrace(null);
      setAdText(uploadedScene.adText); setSpeaker(uploadedScene.defaultSpeaker);
      setLanguageCode(typeof data.languageCode === "string" && VALID_LANG_SET.has(data.languageCode) ? (data.languageCode as IndicLangCode) : detectedLang);
      setTargetLang(detectedLang === "hi-IN" ? "en-IN" : "hi-IN"); setGapMs(detectedGap); setCbfcTrimAppliedMs(0); setPace(1.0);
      setAdPeaks([]); setWavInfo(null); setActorPeaks(extractPeaks(extracted.audioBuffer, 96)); setActorDurationMs(extracted.durationMs);
      setStatusMessage(`Detected ${(detectedGap / 1000).toFixed(2)}s gap locally (0 video bytes uploaded).`);
    } catch (err) {
      setStatusMessage(`Loaded video locally (${sanitizeErrorMessage(err, "gap scan skipped")}).`);
    } finally { setIsAnalyzingClip(false); if (videoInputRef.current) videoInputRef.current.value = ""; }
  };

  const handleDescribeFrame = async (imageDataUrl: string) => {
    setIsDescribingFrame(true);
    setIsError(false);
    setStatusMessage("Reading video frame locally & drafting visual Audio Description...");
    try {
      const toneMatch = adText.trim().match(/^<(whisper|sad|fear|happy)>/i);
      const tone = toneMatch ? toneMatch[1].toLowerCase() : "whisper";
      const res = await fetch("/api/describe-frame", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageDataUrl,
          languageCode: languageCode === "en-IN" ? "en-IN" : "hi-IN",
          gapMs,
          tone,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Frame description failed.");
      setAdText(data.adText);
      setSaarasCheck(null);
      setStatusMessage(`Visual AD drafted from frame (${data.latencyMs} ms) — click Generate Audio.`);
    } catch (err) {
      setIsError(true);
      setStatusMessage(sanitizeErrorMessage(err, "Could not describe frame."));
    } finally {
      setIsDescribingFrame(false);
    }
  };

  const handleDraftReel = async () => {
    setImportOpen(false); setIsDraftingReel(true); setIsError(false); setStatusMessage("Drafting narration scripts for reel...");
    try {
      const res = await fetch("/api/draft-reel", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ languageCode, gaps: allScenes.filter((c) => !c.isSongLock).map((c) => ({ id: c.id, gapMs: c.gapMs, nextDialogue: c.actorCaption })) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Reel draft failed.");
      let count = 0;
      for (const d of (data.drafts || []) as { id: string; adText: string | null }[]) {
        if (!d.adText) continue;
        count++; rememberCue(d.id, d.adText, 0);
        if (d.id === scene.id) setAdText(d.adText);
      }
      setStatusMessage(`Drafted ${count} narration scripts.`);
    } catch (err) { setIsError(true); setStatusMessage(sanitizeErrorMessage(err, "Reel draft failed.")); }
    finally { setIsDraftingReel(false); }
  };

  const handleImportSrt = async (file: File) => {
    setImportOpen(false); resetPlayback();
    try {
      const text = await file.text();
      const { cues, windows } = extractSilenceWindows(text, 2000, 250);
      if (windows.length === 0) { setIsError(true); setStatusMessage("No >=2s silence gaps found."); return; }
      const lang: "hi-IN" | "en-IN" = /[\u0900-\u097F]/.test(text) ? "hi-IN" : "en-IN";
      const reelScenes: CueScene[] = windows.slice(0, 12).map((w, idx) => ({
        id: `srt-gap-${idx + 1}`, index: String(idx + 1).padStart(2, "0"),
        title: `Gap ${idx + 1} · ${formatTimecode(w.startMs).slice(0, 8)}`, slugline: file.name, timeOfDay: "SRT",
        languageCode: lang, defaultSpeaker: lang === "en-IN" ? "simran_en_customer" : "ratan_hi_latenight_warm",
        gapMs: Math.min(12000, Math.max(2000, w.usableGapMs)), startMs: w.startMs,
        adText: lang === "en-IN" ? "<whisper>In the quiet pause before the next line, the camera holds on the scene.</whisper>" : "<whisper>अगले संवाद से पहले के सन्नाटे में कैमरा दृश्य पर ठहरता है।</whisper>",
        tightAdText: lang === "en-IN" ? "<whisper>The camera holds in silence.</whisper>" : "<whisper>सन्नाटे में कैमरा ठहरता है।</whisper>",
        actorName: "Dialogue", actorCaption: w.nextDialogue || w.prevDialogue || "(Dialogue)", ambienceLabel: "srt", hasLocalAudio: false,
      }));
      setImportedScenes(reelScenes); setReelStates({}); setActiveSceneId(reelScenes[0].id);
      setAdText(reelScenes[0].adText); setSpeaker(reelScenes[0].defaultSpeaker); setLanguageCode(lang);
      setTargetLang(lang === "hi-IN" ? "en-IN" : "hi-IN"); setGapMs(reelScenes[0].gapMs); setCbfcTrimAppliedMs(0); setPace(1.0);
      await loadSceneStems(reelScenes[0].id, hasApiKey, false);
      setStatusMessage(`Imported ${reelScenes.length} silence gaps from ${cues.length} dialogue lines.`);
    } catch (err) { setIsError(true); setStatusMessage(sanitizeErrorMessage(err, "Failed to parse SRT/VTT.")); }
    finally { if (srtInputRef.current) srtInputRef.current.value = ""; }
  };

  const handleImportClip = async (file: File) => {
    setImportOpen(false); resetPlayback(); setIsAnalyzingClip(true); setIsError(false); setStatusMessage("Scanning dialogue timestamps...");
    try {
      const { ctx } = ensureAudioGraph();
      const decoded = await ctx.decodeAudioData((await file.arrayBuffer()).slice(0));
      const clipDurationMs = Math.round(decoded.duration * 1000);
      if (clipDurationMs > 31_000) throw new Error("Clip exceeds 30s limit.");
      const fd = new FormData(); fd.append("file", file); fd.append("clipDurationMs", String(clipDurationMs));
      const res = await fetch("/api/analyze-clip", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Clip analysis failed.");
      const detectedLang: "hi-IN" | "en-IN" = data.languageCode === "en-IN" ? "en-IN" : "hi-IN";
      const detectedGap = Number(data.analysis?.recommendedGapMs) || 4000;
      const uploadedScene: CueScene = {
        id: "custom-upload", index: "WAV", title: file.name.replace(/\.[^.]+$/, "").slice(0, 22) || "Uploaded Clip",
        slugline: file.name, timeOfDay: "AUDIO", languageCode: detectedLang,
        defaultSpeaker: detectedLang === "en-IN" ? "simran_en_customer" : "ratan_hi_latenight_warm", gapMs: detectedGap,
        adText: detectedLang === "en-IN" ? "<whisper>In the brief silence before speech begins, the room holds still.</whisper>" : "<whisper>संवाद शुरू होने से पहले कमरे में गहरी ख़ामोशी छाई है।</whisper>",
        tightAdText: detectedLang === "en-IN" ? "<whisper>The room holds still.</whisper>" : "<whisper>कमरे में ख़ामोशी है।</whisper>",
        actorName: "Uploaded", actorCaption: data.transcript || "(No speech detected)", ambienceLabel: "upload", hasLocalAudio: true,
      };
      customActorBufferRef.current = decoded; adBufferRef.current = null; adRawBytesRef.current = null; actorBufferRef.current = decoded;
      takeARef.current = null; takeBRef.current = null;
      setCustomScene(uploadedScene); setActiveSceneId("custom-upload"); setActiveTake(null); setAutoFitTrace(null);
      setAdText(uploadedScene.adText); setSpeaker(uploadedScene.defaultSpeaker);
      setLanguageCode(typeof data.languageCode === "string" && VALID_LANG_SET.has(data.languageCode) ? (data.languageCode as IndicLangCode) : detectedLang);
      setTargetLang(detectedLang === "hi-IN" ? "en-IN" : "hi-IN"); setGapMs(detectedGap); setCbfcTrimAppliedMs(0); setPace(1.0);
      setAdPeaks([]); setWavInfo(null); setActorPeaks(extractPeaks(decoded, 96)); setActorDurationMs(clipDurationMs);
      setStatusMessage(`Detected ${(detectedGap / 1000).toFixed(2)}s gap.`);
    } catch (err) { setIsError(true); setStatusMessage(sanitizeErrorMessage(err, "Clip import failed.")); }
    finally { setIsAnalyzingClip(false); if (fileInputRef.current) fileInputRef.current.value = ""; }
  };

  const withDubExpansion = (rows: DubMatrixRow[], sourceLang: string): DubMatrixRow[] => {
    const baseline = rows.find((r) => r.languageCode === sourceLang && r.durationMs > 0)?.durationMs ?? 0;
    return rows.map((r) => ({
      ...r,
      expansionPct:
        baseline > 0 && r.durationMs > 0
          ? Number((((r.durationMs - baseline) / baseline) * 100).toFixed(1))
          : null,
    }));
  };

  const handleCompileDubMatrix = async () => {
    resetPlayback();
    const core6 = ["hi-IN", "ta-IN", "te-IN", "bn-IN", "mr-IN", "en-IN"];
    const baseList = dubScope === "core6" ? core6 : INDIC_LANGUAGES.map((l) => l.code);
    const orderedTargets = Array.from(new Set([languageCode, ...baseList])).slice(0, dubScope === "core6" ? 6 : 11);
    const glossary = parseGlossaryTerms(glossaryText);
    const startedAt = Date.now();

    setIsCompilingDubs(true);
    setIsError(false);
    setDubRows([]);
    let accumulated: DubMatrixRow[] = [];
    let baselineMs = 0;

    try {
      for (let i = 0; i < orderedTargets.length; i += 2) {
        const chunk = orderedTargets.slice(i, i + 2);
        const doneCount = Math.min(orderedTargets.length, i + chunk.length);
        setDubProgress(`${doneCount}/${orderedTargets.length}`);
        setStatusMessage(`Compiling ${chunk.join(", ")} (${doneCount}/${orderedTargets.length})...`);

        try {
          const res = await fetch("/api/dub-matrix", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              text: adText,
              sourceLanguageCode: languageCode,
              gapMs,
              register,
              glossary,
              targets: chunk,
              baselineMs,
            }),
          });
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Batch failed.");
          const batchRows = ((data.rows || []) as DubMatrixRow[]).map((r) =>
            r.error ? { ...r, error: sanitizeErrorMessage(r.error) } : r
          );
          accumulated = [...accumulated, ...batchRows];
        } catch (err) {
          const msg = sanitizeErrorMessage(err, "Batch failed.");
          for (const lang of chunk) {
            accumulated = [
              ...accumulated,
              {
                languageCode: lang,
                label: INDIC_LANGUAGES.find((l) => l.code === lang)?.label ?? lang,
                speaker: lang === "en-IN" ? "simran_en_customer" : "ratan_hi_latenight_warm",
                text: "",
                durationMs: 0,
                deltaMs: 0,
                fits: false,
                latencyMs: 0,
                requestId: null,
                audioBase64: "",
                error: msg,
              },
            ];
          }
        }

        const foundBase = accumulated.find((r) => r.languageCode === languageCode && r.durationMs > 0)?.durationMs ?? 0;
        if (foundBase > 0) baselineMs = foundBase;
        setDubRows(withDubExpansion(accumulated, languageCode));

        if (i + 2 < orderedTargets.length) {
          await new Promise((r) => setTimeout(r, 250));
        }
      }

      const okCount = accumulated.filter((r) => !r.error).length;
      setStatusMessage(`Compiled ${okCount}/${orderedTargets.length} languages in ${((Date.now() - startedAt) / 1000).toFixed(1)}s.`);
    } finally {
      setDubProgress("");
      setIsCompilingDubs(false);
    }
  };

  const handleRetryDubRow = async (lang: string) => {
    setRetryingDubLang(lang);
    setIsError(false);
    try {
      const baselineMs = dubRows.find((r) => r.languageCode === languageCode && r.durationMs > 0)?.durationMs ?? 0;
      const res = await fetch("/api/dub-matrix", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: adText,
          sourceLanguageCode: languageCode,
          gapMs,
          register,
          glossary: parseGlossaryTerms(glossaryText),
          targets: [lang],
          baselineMs,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Retry failed.");
      const fresh = ((data.rows || []) as DubMatrixRow[])[0];
      if (!fresh) throw new Error("Empty response.");
      const clean = fresh.error ? { ...fresh, error: sanitizeErrorMessage(fresh.error) } : fresh;
      setDubRows((prev) => withDubExpansion(prev.map((r) => (r.languageCode === lang ? clean : r)), languageCode));
    } catch (err) {
      setIsError(true);
      setStatusMessage(sanitizeErrorMessage(err, "Retry failed."));
    } finally {
      setRetryingDubLang(null);
    }
  };

  const handlePlayDubRow = async (row: DubMatrixRow) => {
    if (playingDubLang === row.languageCode) { stopSources(); return; }
    stopSources();
    if (!row.audioBase64) return;
    try {
      const { ctx, bus } = ensureAudioGraph();
      if (ctx.state === "suspended") await ctx.resume();
      const decoded = await ctx.decodeAudioData(base64ToArrayBuffer(row.audioBase64));
      const src = ctx.createBufferSource(); src.buffer = decoded; src.connect(bus);
      src.onended = () => { dubSourceRef.current = null; setPlayingDubLang(null); setIsPlaying(false); };
      dubSourceRef.current = src; setPlayingDubLang(row.languageCode); setIsPlaying(true); src.start(ctx.currentTime);
    } catch { setIsError(true); setStatusMessage(`Could not play ${row.languageCode}.`); }
  };

  const handleAutoFitDubRow = async (row: DubMatrixRow) => {
    setFittingDubLang(row.languageCode); setIsError(false);
    try {
      const res = await fetch("/api/autofit", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: row.text, speaker: row.speaker, languageCode: row.languageCode, gapMs, currentDurationMs: row.durationMs }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Auto-fit failed.");
      setDubRows((prev) => prev.map((r) => r.languageCode === row.languageCode ? { ...r, text: data.finalText, durationMs: data.wav.durationMs, deltaMs: data.fit.marginMs, fits: data.fit.fits, latencyMs: data.latencyMs, requestId: data.requestId ?? null, audioBase64: data.audioBase64, autoFitted: true, error: undefined } : r));
    } catch (err) { setIsError(true); setStatusMessage(sanitizeErrorMessage(err, "Auto-fit failed.")); }
    finally { setFittingDubLang(null); }
  };

  const handleAutoFitAllColliding = async () => {
    for (const row of dubRows.filter((r) => !r.error && !r.fits)) await handleAutoFitDubRow(row);
  };

  const handleRunProbe = async () => {
    setIsProbing(true); setIsError(false);
    try {
      const res = await fetch("/api/probe", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Probe failed.");
      setProbes((data.rows || []) as DiagnosticProbeRow[]);
    } catch (err) { setIsError(true); setStatusMessage(sanitizeErrorMessage(err, "Probe failed.")); }
    finally { setIsProbing(false); }
  };

  const handleAutoFit = async () => {
    resetPlayback(); setIsAutoFitting(true); setIsError(false); setSaarasCheck(null);
    if (adBufferRef.current && adRawBytesRef.current && wavInfo && !takeARef.current) {
      takeARef.current = { adText, pace, buffer: adBufferRef.current, rawBytes: adRawBytesRef.current.slice(0), peaks: [...adPeaks], wavInfo: { ...wavInfo }, telemetry: { ...telemetry } };
    }
    setStatusMessage("Fitting script & measuring WAV at 1.00×...");
    try {
      const res = await fetch("/api/autofit", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: adText, speaker, languageCode, gapMs, currentDurationMs: adDurationMs }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Auto-fit failed.");
      const ab = base64ToArrayBuffer(data.audioBase64);
      const { ctx } = ensureAudioGraph();
      const decoded = await ctx.decodeAudioData(ab.slice(0));
      const newPeaks = extractPeaks(decoded, 128);
      const newWavInfo: WavHeaderInfo = { durationMs: data.wav.durationMs, sampleRate: data.wav.sampleRate, bitsPerSample: data.wav.bitsPerSample, channels: data.wav.channels, byteSize: data.bytes };
      const newTelemetry: SynthesisTelemetry = { latencyMs: data.latencyMs, requestId: data.requestId ?? null, warnings: data.warnings ?? [], source: "live" };
      adRawBytesRef.current = ab.slice(0); adBufferRef.current = decoded;
      takeBRef.current = { adText: data.finalText, pace: 1.0, buffer: decoded, rawBytes: ab.slice(0), peaks: newPeaks, wavInfo: newWavInfo, telemetry: newTelemetry };
      setAdText(data.finalText); setPace(1.0); setAdPeaks(newPeaks); setWavInfo(newWavInfo); setTelemetry(newTelemetry);
      setAutoFitTrace(data.trace as AutoFitTrace); setActiveTake(takeARef.current ? "B" : null);
      rememberCue(scene.id, data.finalText, data.wav.durationMs);
      setReelStates((prev) => ({ ...prev, [scene.id]: { status: data.fit?.fits ? "locked" : "overrun", text: data.finalText, durationMs: data.wav.durationMs, deltaMs: gapMs - data.wav.durationMs, audioBase64: data.audioBase64 } }));
      setStatusMessage(data.fit?.fits ? `Fits cleanly at ${(data.wav.durationMs / 1000).toFixed(2)}s.` : `Shortened to ${(data.wav.durationMs / 1000).toFixed(2)}s.`);
    } catch (err) { setIsError(true); setStatusMessage(sanitizeErrorMessage(err, "Auto-fit failed.")); }
    finally { setIsAutoFitting(false); }
  };

  const handleVerifyAd = async () => {
    const raw = adRawBytesRef.current;
    if (!raw) return;
    setIsVerifyingAd(true); setIsError(false); setStatusMessage("Checking spoken clarity...");
    try {
      const fd = new FormData();
      fd.append("file", new Blob([raw], { type: "audio/wav" }), "ad-beat.wav");
      fd.append("languageCode", languageCode); fd.append("expectedText", adText);
      const res = await fetch("/api/analyze-clip", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Verification failed.");
      const score = data.recall ?? { percent: 0, matched: 0, total: 0 };
      setSaarasCheck({ percent: score.percent, matched: score.matched, total: score.total, heard: data.transcript || "", latencyMs: data.latencyMs, requestId: data.requestId ?? null });
      setStatusMessage(`Clarity: ${score.percent}% word recall.`);
    } catch (err) { setIsError(true); setStatusMessage(sanitizeErrorMessage(err, "Verification failed.")); }
    finally { setIsVerifyingAd(false); }
  };

  const handleTranslate = async () => {
    setIsTranslating(true); setIsError(false); setStatusMessage(`Translating to ${targetLang}...`);
    try {
      const res = await fetch("/api/translate", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: adText, sourceLanguageCode: languageCode, targetLanguageCode: targetLang, register, glossary: parseGlossaryTerms(glossaryText) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Translation failed.");
      setAdText(data.translatedText); setLanguageCode(targetLang); setSaarasCheck(null);
      setStatusMessage(`Translated to ${targetLang}.`);
    } catch (err) { setIsError(true); setStatusMessage(sanitizeErrorMessage(err, "Translation failed.")); }
    finally { setIsTranslating(false); }
  };

  const handleSynthesize = async () => {
    resetPlayback(); setIsSynthesizing(true); setIsError(false); setSaarasCheck(null); setStatusMessage("Generating narration...");
    try {
      const res = await fetch("/api/synthesize", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: adText, speaker, languageCode, pace, windowMs: gapMs }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Synthesis failed.");
      const ab = base64ToArrayBuffer(data.audioBase64);
      const { ctx } = ensureAudioGraph();
      const decoded = await ctx.decodeAudioData(ab.slice(0));
      adRawBytesRef.current = ab.slice(0); adBufferRef.current = decoded;
      setAdPeaks(extractPeaks(decoded, 128));
      setWavInfo({ durationMs: data.wav.durationMs, sampleRate: data.wav.sampleRate, bitsPerSample: data.wav.bitsPerSample, channels: data.wav.channels, byteSize: data.bytes });
      setTelemetry({ latencyMs: data.latencyMs, requestId: data.requestId, warnings: data.warnings, source: "live" });
      rememberCue(scene.id, adText, data.wav.durationMs);
      setStatusMessage(`Generated ${(data.wav.durationMs / 1000).toFixed(2)}s audio.`);
    } catch (err) { setIsError(true); setStatusMessage(sanitizeErrorMessage(err, "Synthesis failed.")); }
    finally { setIsSynthesizing(false); }
  };

  const handleSimulateCbfcCut = () => {
    const res = applyCbfcCutToGap(gapMs, 1500, 2000);
    if (res.actualTrimMs === 0) return;
    setGapMs(res.nextGapMs); setCbfcTrimAppliedMs((prev) => prev + res.actualTrimMs);
    setIsError(false); setStatusMessage(`CBFC cut shortened gap to ${(res.nextGapMs / 1000).toFixed(2)}s.`);
  };

  const handleResetCbfcCut = () => {
    setGapMs(scene.gapMs); setCbfcTrimAppliedMs(0); setIsError(false);
    setStatusMessage(`Restored ${(scene.gapMs / 1000).toFixed(2)}s gap.`);
  };

  const handleExport = async (format: "srt" | "vtt" | "ttml" | "json" | "wav" | "reel" | "qc" | "bench" | "mib") => {
    setExportOpen(false);
    if (format === "mib") {
      const mibBase = `netra-${scene.id}-mib2026`;
      const meta = scene as unknown as Record<string, string | undefined>;
      const cueInput = {
        id: scene.id,
        title: scene.title,
        languageCode,
        gapMs,
        durationMs: wavInfo?.durationMs ?? adDurationMs,
        adText: adText,
        pace: 1.0,
        ambienceLabel: meta.ambienceLabel || "ambient room tone",
        actorName: meta.actorName || "Actor",
        actorCaption: meta.actorCaption || "",
      };
      downloadTextFile(`${mibBase}-sdh-clause32.vtt`, generateMibSdhVtt([cueInput]), "text/vtt;charset=utf-8");
      downloadTextFile(
        `${mibBase}-clause51.acr.json`,
        JSON.stringify(buildMibConformanceReport({ title: scene.title, fps, languagesTested: Math.max(11, dubRows.filter((r) => r.durationMs > 0).length), cues: [cueInput] }), null, 2),
        "application/json"
      );
      setStatusMessage("Exported MIB-2026 Dual Pack: Clause 3.2 SDH (.VTT) + Clause 5.1 ACR (.JSON).");
      return;
    }
    const base = `netra-${scene.id}-${languageCode.toLowerCase()}`;
    if (format === "qc") {
      openDirectorQcCertificate({ scene, adText, languageCode, speaker, gapMs, fps, autoDuck, register, glossaryTerms: parseGlossaryTerms(glossaryText), wavInfo, saarasCheck, dubRows, cbfcTrimAppliedMs });
      return;
    }
    if (format === "bench") {
      downloadTextFile(`${base}-benchmark.json`, buildSarvamBenchmarkJson({ scene, languageCode, gapMs, fps, register, wavInfo, saarasCheck, dubRows }), "application/json");
      return;
    }
    if (format === "ttml") {
      let cursorMs = 0;
      const items = allScenes.map((c) => {
        const saved = editedCopyByScene[c.id];
        const text = c.id === scene.id ? adText : (saved?.text ?? c.adText);
        const durationMs = c.id === scene.id ? (adDurationMs || c.gapMs) : (saved?.durationMs ?? c.gapMs);
        const startMs = c.startMs ?? cursorMs;
        cursorMs = startMs + Math.max(durationMs, c.gapMs) + 3000;
        return { startMs, durationMs, text, isSongLock: c.isSongLock };
      });
      const xml = buildImscTtml({ cues: items, languageCode, fps, title: scene.title });
      downloadTextFile(`${base}-imsc1.ttml`, xml, "application/ttml+xml;charset=utf-8");
      setStatusMessage(`Exported OTT IMSC1 master (${fps}p) → ${base}-imsc1.ttml`);
      return;
    }
    if (format === "reel") {
      let cursorMs = 0;
      const items = allScenes.filter((c) => !c.isSongLock).map((c) => {
        const saved = editedCopyByScene[c.id];
        const text = c.id === scene.id ? adText : (saved?.text ?? c.adText);
        const durationMs = c.id === scene.id ? (adDurationMs || c.gapMs) : (saved?.durationMs ?? c.gapMs);
        const startMs = c.startMs ?? cursorMs;
        cursorMs = startMs + Math.max(durationMs, c.gapMs) + 3000;
        return { startMs, durationMs, text };
      });
      downloadTextFile("netra-full-reel-ad.srt", buildReelSrt(items), "text/plain;charset=utf-8");
      setStatusMessage(`Exported ${items.length} cues to .SRT.`);
      return;
    }
    if (format === "wav") {
      setIsExportingWav(true); setIsError(false);
      try {
        const mix = await renderMixdownWav({ adBuffer: adBufferRef.current, actorBuffer: actorBufferRef.current, actorOffsetMs, mode, autoDuck, targetSampleRate: 48000 });
        downloadBlob(`${base}-mix.wav`, mix.blob);
        setStatusMessage(`Exported 48 kHz master (${mix.approxLufs} LUFS).`);
      } catch (err) { setIsError(true); setStatusMessage(sanitizeErrorMessage(err, "WAV export failed.")); }
      finally { setIsExportingWav(false); }
      return;
    }
    const payload = { scene, adText, languageCode, speaker, pace, gapMs, wavInfo, actorDurationMs, lint, telemetry };
    if (format === "srt") downloadTextFile(`${base}.srt`, buildSrt(payload), "text/plain;charset=utf-8");
    else if (format === "vtt") downloadTextFile(`${base}.vtt`, buildVtt(payload), "text/vtt;charset=utf-8");
    else downloadTextFile(`${base}.receipt.json`, buildComplianceReceipt(payload), "application/json");
  };

  const complianceChecks = [
    { label: "§2(v) Silence-gap fit", pass: adDurationMs > 0 ? fits : null },
    { label: "§3.2(i) Expressive cues", pass: lint.hasNonSpeechCue },
    { label: "§3.2(vi) Mixed-case SDH", pass: lint.isMixedCase },
    { label: "Tag syntax check", pass: lint.valid },
  ];
  const hasAB = Boolean(takeARef.current && takeBRef.current);

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-canvas text-ink lg:overflow-hidden">
      {/* Hidden file pickers */}
      <input ref={fileInputRef} type="file" accept="audio/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleImportClip(f); }} />
      <input ref={srtInputRef} type="file" accept=".srt,.vtt,text/plain" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleImportSrt(f); }} />
      <input ref={videoInputRef} type="file" accept="video/mp4,video/webm,video/quicktime" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleLoadVideo(f); }} />

      {/* Clean single top bar */}
      <header className="h-[54px] shrink-0 bg-panel border-b border-line px-5 flex items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-2.5 hover:opacity-80 transition-opacity">
          <span className="w-2.5 h-2.5 rounded-full bg-tally" />
          <span className="font-semibold tracking-[-0.02em] text-[15px]">NETRA</span>
        </Link>

        <nav aria-label="Workspace" className="flex items-center gap-1 h-full">
          {([
            ["stage", "Studio"],
            ["dubs", "Languages"],
            ["lab", "Diagnostics"],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setWorkspaceTab(id)}
              className={`h-full px-3.5 text-[13px] font-medium border-b-2 transition-colors cursor-pointer ${
                workspaceTab === id ? "border-ink text-ink" : "border-transparent text-ink-muted hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          {/* Unified Import menu (replaces 5 sidebar buttons) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => { setImportOpen((v) => !v); setExportOpen(false); }}
              className="btn-detent h-[32px] px-3 rounded-full bg-well hover:bg-line text-[12.5px] font-medium text-ink inline-flex items-center gap-1.5 cursor-pointer"
            >
              {isAnalyzingClip || isDraftingReel ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              Import
            </button>
            {importOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setImportOpen(false)} />
                <div className="absolute right-0 mt-2 w-[236px] z-40 bg-panel border border-line rounded-[10px] shadow-xl py-1.5 text-[12.5px]">
                  <button type="button" onClick={() => { setImportOpen(false); videoInputRef.current?.click(); }} className="w-full text-left px-3.5 py-2 hover:bg-well flex items-center gap-2.5 cursor-pointer">
                    <Film className="w-4 h-4 text-tally" /> Film Clip (.MP4 · Local)
                  </button>
                  <button type="button" onClick={() => { setImportOpen(false); srtInputRef.current?.click(); }} className="w-full text-left px-3.5 py-2 hover:bg-well flex items-center gap-2.5 cursor-pointer">
                    <FileText className="w-4 h-4 text-ink-muted" /> Dialogue Subtitles (.SRT)
                  </button>
                  <button type="button" disabled={!hasApiKey} onClick={() => { setImportOpen(false); fileInputRef.current?.click(); }} className="w-full text-left px-3.5 py-2 hover:bg-well disabled:opacity-40 flex items-center gap-2.5 cursor-pointer">
                    <Upload className="w-4 h-4 text-ink-muted" /> Audio Clip (≤30s)
                  </button>
                  <div className="my-1 h-px bg-line" />
                  <button type="button" onClick={handleLoadFeatureReel} className="w-full text-left px-3.5 py-2 hover:bg-well flex items-center gap-2.5 cursor-pointer">
                    <Clapperboard className="w-4 h-4 text-ink-muted" /> Load 6-Cue Feature Reel
                  </button>
                  <button type="button" disabled={!hasApiKey || isDraftingReel} onClick={() => void handleDraftReel()} className="w-full text-left px-3.5 py-2 hover:bg-well disabled:opacity-40 flex items-center gap-2.5 cursor-pointer">
                    <Sparkles className="w-4 h-4 text-pass" /> Auto-Draft Reel Scripts
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Unified Export menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => { setExportOpen((v) => !v); setImportOpen(false); }}
              className="btn-detent h-[32px] px-3.5 rounded-full bg-ink text-white text-[12.5px] font-medium inline-flex items-center gap-1.5 hover:opacity-90 cursor-pointer"
            >
              {isExportingWav ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
              Export
              <ChevronDown className="w-3 h-3 opacity-75" />
            </button>
            {exportOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setExportOpen(false)} />
                <div className="absolute right-0 mt-2 w-[230px] z-40 bg-panel border border-line rounded-[10px] shadow-xl py-1.5 text-[12.5px]">
                  <button type="button" disabled={!wavInfo && !actorDurationMs} onClick={() => void handleExport("wav")} className="w-full text-left px-3.5 py-2 hover:bg-well disabled:opacity-40 flex justify-between items-center cursor-pointer">
                    <span className="font-medium text-ink">Master Audio (48 kHz)</span><span className="font-mono text-[10.5px] text-ink-faint">.WAV</span>
                  </button>
                  <button type="button" onClick={() => void handleExport("qc")} className="w-full text-left px-3.5 py-2 hover:bg-well flex justify-between items-center cursor-pointer">
                    <span className="font-medium text-pass">Director Sign-Off</span><span className="font-mono text-[10.5px] text-ink-faint">PDF</span>
                  </button>
                  <div className="my-1 h-px bg-line" />
                  <button type="button" onClick={() => void handleExport("mib")} className="w-full text-left px-3.5 py-2 hover:bg-well flex justify-between items-center cursor-pointer">
                    <span className="font-medium text-tally">MIB-2026 Dual Pack</span><span className="font-mono text-[10.5px] text-ink-faint">SDH+ACR</span>
                  </button>
                  <button type="button" onClick={() => void handleExport("ttml")} className="w-full text-left px-3.5 py-2 hover:bg-well flex justify-between items-center cursor-pointer">
                    <span className="font-medium text-ink">OTT Master (IMSC1)</span><span className="font-mono text-[10.5px] text-ink-faint">.TTML</span>
                  </button>
                  <button type="button" onClick={() => void handleExport("reel")} className="w-full text-left px-3.5 py-2 hover:bg-well flex justify-between items-center cursor-pointer">
                    <span>Full Reel ({allScenes.filter((c) => !c.isSongLock).length} cues)</span><span className="font-mono text-[10.5px] text-ink-faint">.SRT</span>
                  </button>
                  <button type="button" onClick={() => void handleExport("vtt")} className="w-full text-left px-3.5 py-2 hover:bg-well flex justify-between items-center cursor-pointer">
                    <span>Web Captions</span><span className="font-mono text-[10.5px] text-ink-faint">.VTT</span>
                  </button>
                  <button type="button" onClick={() => void handleExport("json")} className="w-full text-left px-3.5 py-2 hover:bg-well flex justify-between items-center cursor-pointer">
                    <span>Compliance Receipt</span><span className="font-mono text-[10.5px] text-ink-faint">.JSON</span>
                  </button>
                  <button type="button" onClick={() => void handleExport("bench")} className="w-full text-left px-3.5 py-2 hover:bg-well flex justify-between items-center cursor-pointer">
                    <span>Timing Benchmark</span><span className="font-mono text-[10.5px] text-ink-faint">.JSON</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[216px_1fr_328px]">
        {/* Calm Left Scene List */}
        <aside className="hidden lg:flex flex-col justify-between bg-panel border-r border-line overflow-y-auto">
          <div className="p-3.5 flex flex-col gap-2">
            <div className="flex items-center justify-between px-2 pb-1">
              <span className="text-[11.5px] font-semibold text-ink-muted">
                {importedScenes.length ? `Reel (${importedScenes.length})` : "Scenes"}
              </span>
              {importedScenes.length > 0 && (
                <button type="button" onClick={() => { setImportedScenes([]); setReelStates({}); handleSelectScene(SCENE_CUES[0].id); }} className="text-[11px] text-ink-faint hover:text-ink cursor-pointer">
                  Reset
                </button>
              )}
            </div>

            <div className="flex flex-col gap-1">
              {allScenes.map((c) => {
                const active = c.id === activeSceneId;
                const st = reelStates[c.id]?.status ?? (c.isSongLock ? "song-protected" : "idle");
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleSelectScene(c.id)}
                    className={`btn-detent w-full text-left px-3 py-2.5 rounded-[8px] cursor-pointer transition-colors ${
                      active ? "bg-well text-ink" : "text-ink-muted hover:bg-raised hover:text-ink"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-[13px] truncate ${active ? "font-semibold" : "font-medium"}`}>{c.title}</span>
                      {st === "locked" ? (
                        <span className="w-2 h-2 rounded-full bg-pass shrink-0" title="Fits silence gap" />
                      ) : st === "compiling" ? (
                        <Loader2 className="w-3 h-3 animate-spin text-tally shrink-0" />
                      ) : st === "song-protected" ? (
                        <Music className="w-3 h-3 text-tally shrink-0" />
                      ) : st === "overrun" ? (
                        <span className="w-2 h-2 rounded-full bg-fail shrink-0" title="Overlaps actor" />
                      ) : null}
                    </div>
                    <div className="font-mono text-[10.5px] text-ink-faint mt-0.5 tabular-nums">
                      {c.isSongLock ? "Song protected" : `${(c.gapMs / 1000).toFixed(2)}s gap · ${c.languageCode.split("-")[0].toUpperCase()}`}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-3.5 border-t border-line">
            <button
              type="button"
              disabled={!hasApiKey || isMasteringReel}
              onClick={() => void handleMasterEntireReel()}
              className="btn-detent w-full py-2 px-3 rounded-full bg-well hover:bg-line text-ink text-[12px] font-medium disabled:opacity-40 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {isMasteringReel ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Layers className="w-3.5 h-3.5 text-ink-muted" />}
              {isMasteringReel ? `Mastering ${masterProgress}...` : `Master All (${allScenes.length})`}
            </button>
          </div>
        </aside>

        {/* Center Workspace */}
        <main className="flex flex-col min-w-0 min-h-0 bg-canvas">
          {workspaceTab === "lab" ? (
            <TelemetryLabPanel
              dubRows={dubRows} gapMs={gapMs} hasApiKey={hasApiKey} probes={probes} isProbing={isProbing}
              onRunProbe={() => void handleRunProbe()}
              onExportReport={() => {
                downloadTextFile(`netra-${scene.id}-diagnostics.json`, JSON.stringify({ benchmark: JSON.parse(buildSarvamBenchmarkJson({ scene, languageCode, gapMs, fps, register, wavInfo, saarasCheck, dubRows })), expressiveProbes: probes }, null, 2), "application/json");
              }}
            />
          ) : workspaceTab === "dubs" ? (
            <DubMatrixPanel
              gapMs={gapMs} rows={dubRows} register={register} dubScope={dubScope} compileProgress={dubProgress}
              glossaryCount={parseGlossaryTerms(glossaryText).length}
              isCompiling={isCompilingDubs} fittingLang={fittingDubLang} retryingLang={retryingDubLang}
              playingLang={playingDubLang} hasApiKey={hasApiKey}
              onChangeRegister={setRegister} onChangeDubScope={setDubScope}
              onCompileMatrix={() => void handleCompileDubMatrix()}
              onPlayRow={(row) => void handlePlayDubRow(row)} onRetryRow={(lang) => void handleRetryDubRow(lang)}
              onAutoFitRow={(row) => void handleAutoFitDubRow(row)}
              onAutoFitAllColliding={() => void handleAutoFitAllColliding()}
              onExportPack={() => {
                downloadTextFile(`netra-${scene.id}-dubs.json`, JSON.stringify({ scene: scene.title, fixedGapMs: gapMs, languages: dubRows.map(({ audioBase64: _a, ...m }) => m) }, null, 2), "application/json");
              }}
            />
          ) : (
            <>
              {scene.isSongLock && (
                <div className="shrink-0 px-5 py-2 bg-tally/10 border-b border-tally/25 text-[12px] text-tally font-medium flex items-center gap-2">
                  <Music className="w-3.5 h-3.5 shrink-0" />
                  Song &amp; lyrics active — narration is suppressed here per MIB-2026 guidelines.
                </div>
              )}

              <StageMonitor
                scene={scene} mode={mode} onChangeMode={setMode} fps={fps} analyser={analyserNode}
                adText={adText} adPeaks={adPeaks} actorPeaks={actorPeaks} elapsedMs={elapsedMs} totalMs={totalMs}
                gapMs={gapMs} adDurationMs={adDurationMs} isPlaying={isPlaying}
                videoUrl={effectiveVideoUrl} videoName={videoName}
                muteVideoElement={Boolean((!videoUrl && bundledVideoUrl) || (videoUrl && actorStartsAtZero))}
                hasApiKey={hasApiKey}
                isDescribingFrame={isDescribingFrame}
                onPickVideo={() => videoInputRef.current?.click()}
                onDropVideo={(f) => void handleLoadVideo(f)}
                onDescribeFrame={(dataUrl) => void handleDescribeFrame(dataUrl)}
              />

              {/* Clean slim transport bar */}
              <div className="h-[48px] shrink-0 bg-panel border-t border-line px-5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={togglePlay}
                    className="btn-detent h-[32px] px-4 rounded-full bg-ink text-white font-medium text-[12.5px] inline-flex items-center gap-1.5 hover:opacity-90 cursor-pointer shrink-0"
                  >
                    {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                    {isPlaying ? "Pause" : "Play"}
                  </button>
                  <button
                    type="button"
                    onClick={resetPlayback}
                    className="btn-detent h-[32px] w-[32px] rounded-full bg-well hover:bg-line text-ink-muted hover:text-ink flex items-center justify-center cursor-pointer shrink-0"
                    aria-label="Restart"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono text-[12px] text-ink-muted tabular-nums ml-1">{formatSmpte(elapsedMs, fps)}</span>
                  <PeakMeter analyser={analyserNode} isPlaying={isPlaying} muted={mode === "sdh"} />
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  {hasAB && (
                    <div className="inline-flex bg-well rounded-full p-0.5 text-[11.5px] font-medium">
                      <button type="button" onClick={() => switchTake("A")} className={`px-2.5 py-0.5 rounded-full cursor-pointer ${activeTake === "A" ? "bg-panel text-fail shadow-xs" : "text-ink-muted hover:text-ink"}`}>Before</button>
                      <button type="button" onClick={() => switchTake("B")} className={`px-2.5 py-0.5 rounded-full cursor-pointer ${activeTake === "B" ? "bg-panel text-pass shadow-xs" : "text-ink-muted hover:text-ink"}`}>After</button>
                    </div>
                  )}
                  <span
                    className={`text-[12px] font-medium px-3 py-1 rounded-full tabular-nums ${
                      adDurationMs === 0 ? "bg-well text-ink-faint" : fits ? "bg-pass/12 text-pass" : "bg-fail/12 text-fail"
                    }`}
                  >
                    {adDurationMs === 0 ? "No audio" : fits ? `Fits · +${(deltaMs / 1000).toFixed(2)}s` : `Overlaps by ${(Math.abs(deltaMs) / 1000).toFixed(2)}s`}
                  </span>
                </div>
              </div>

              <MultitrackTimeline
                scene={scene} gapMs={gapMs} adDurationMs={adDurationMs} actorDurationMs={actorDurationMs} actorOffsetMs={actorOffsetMs}
                adPeaks={adPeaks} actorPeaks={actorPeaks} elapsedMs={elapsedMs} isPlaying={isPlaying}
                isAutoFitting={isAutoFitting} hasApiKey={hasApiKey} autoFitTrace={autoFitTrace}
                recommendedPace={recommendedPace} cbfcTrimAppliedMs={cbfcTrimAppliedMs}
                onSimulateCbfcCut={handleSimulateCbfcCut} onResetCbfcCut={handleResetCbfcCut}
                onSeek={handleSeek} onAutoFit={() => void handleAutoFit()}
                onApplyAutoPace={() => { setPace(recommendedPace); setStatusMessage(`Pace set to ${recommendedPace.toFixed(2)}×.`); }}
              />
            </>
          )}
        </main>

        {/* Clean Right Script Panel */}
        <InspectorRail
          adText={adText} onChangeText={setAdText} languageCode={languageCode} targetLang={targetLang} onChangeTargetLang={setTargetLang}
          isTranslating={isTranslating} onTranslate={() => void handleTranslate()} speaker={speaker}
          onChangeSpeaker={(id, lang) => { setSpeaker(id); setLanguageCode(lang); setTargetLang(lang === "hi-IN" ? "en-IN" : "hi-IN"); }}
          gapMs={gapMs} onChangeGapMs={setGapMs} pace={pace} onChangePace={setPace} fps={fps} onChangeFps={setFps}
          autoDuck={autoDuck} onChangeAutoDuck={setAutoDuck} glossaryText={glossaryText} onChangeGlossaryText={setGlossaryText}
          lint={lint} wavInfo={wavInfo} telemetry={telemetry} saarasCheck={saarasCheck} complianceChecks={complianceChecks}
          isOverflow={isOverflow} isAutoFitting={isAutoFitting} isVerifyingAd={isVerifyingAd} canVerifyAd={Boolean(wavInfo)}
          onVerifyAd={() => void handleVerifyAd()} statusMessage={statusMessage} isError={isError}
          isSynthesizing={isSynthesizing} hasApiKey={hasApiKey && !scene.isSongLock}
          onSynthesize={() => void handleSynthesize()} onAutoFit={() => void handleAutoFit()}
        />
      </div>
    </div>
  );
}
