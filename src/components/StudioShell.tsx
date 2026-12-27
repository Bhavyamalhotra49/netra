"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  Download,
  FileText,
  Film,
  Globe2,
  Loader2,
  Monitor,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Upload,
  Activity,
  Clapperboard,
  Layers,
  Music,
  VolumeX,
} from "lucide-react";
import { formatSmpte, parseGlossaryTerms } from "@/audio/broadcastCore.mjs";
import { applyCbfcCutToGap } from "@/audio/cbfcConform.mjs";
import { extractSilenceWindows } from "@/audio/srtGapExtractor.mjs";
import { DubMatrixPanel } from "@/components/DubMatrixPanel";
import { TelemetryLabPanel } from "@/components/TelemetryLabPanel";
import { InspectorRail } from "@/components/InspectorRail";
import { MultitrackTimeline } from "@/components/MultitrackTimeline";
import { PeakMeter } from "@/components/PeakMeter";
import { StageMonitor } from "@/components/StageMonitor";
import { buildComplianceReceipt, buildReelSrt, buildSrt, buildVtt, downloadTextFile } from "@/lib/export";
import { buildSarvamBenchmarkJson, openDirectorQcCertificate } from "@/lib/qcReport";
import { VALID_LANG_SET, type IndicLangCode } from "@/lib/sarvam/markup";
import { sanitizeErrorMessage } from "@/lib/sarvam/safeError";
import { FEATURE_REEL_CUES } from "@/lib/featureReel";
import { SCENE_CUES } from "@/lib/scenes";
import { downloadBlob, extractAudioWavFromMedia, renderMixdownWav } from "@/lib/wavMixdown";
import { base64ToArrayBuffer, extractPeaks, formatTimecode, lintBeatClient, parseWavHeader } from "@/lib/wavPeaks";
import type {
  AutoFitTrace,
  CueScene,
  DubMatrixRow,
  FrameRate,
  SaarasCheck,
  SynthesisTelemetry,
  TranslationRegister,
  ViewMode,
  DiagnosticProbeRow,
  ReelCueState,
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
  const [reelStates, setReelStates] = useState<Record<string, ReelCueState>>({});
  const [isMasteringReel, setIsMasteringReel] = useState(false);
  const [masterProgress, setMasterProgress] = useState("");
  const [probes, setProbes] = useState<DiagnosticProbeRow[]>([]);
  const [isProbing, setIsProbing] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [importedScenes, setImportedScenes] = useState<CueScene[]>([]);
  const [customScene, setCustomScene] = useState<CueScene | null>(null);
  const [activeSceneId, setActiveSceneId] = useState(SCENE_CUES[0].id);
  const [editedCopyByScene, setEditedCopyByScene] = useState<Record<string, { text: string; durationMs: number }>>({});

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
  const [videoName, setVideoName] = useState<string | null>(null);

  const [hasApiKey, setHasApiKey] = useState(false);
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [isAutoFitting, setIsAutoFitting] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [isAnalyzingClip, setIsAnalyzingClip] = useState(false);
  const [isVerifyingAd, setIsVerifyingAd] = useState(false);
  const [isExportingWav, setIsExportingWav] = useState(false);
  const [isDraftingReel, setIsDraftingReel] = useState(false);
  const [statusMessage, setStatusMessage] = useState("Ready");
  const [isError, setIsError] = useState(false);

  const [dubRows, setDubRows] = useState<DubMatrixRow[]>([]);
  const [isCompilingDubs, setIsCompilingDubs] = useState(false);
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
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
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
      if (ref.current) {
        try { ref.current.stop(); } catch { /* stopped */ }
        ref.current = null;
      }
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
      setStatusMessage("Uploaded clip active.");
      return;
    }

    if (!hasLocalAudio) {
      setStatusMessage("SRT cue loaded — click Synthesize Beat.");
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
        setAdPeaks(extractPeaks(decoded, 128)); setWavInfo(hdr);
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
    setStatusMessage(
      loadedAd ? "Stems loaded — press Play or Space to audition."
        : apiAvailable ? "Click Synthesize Beat to generate audio."
        : "Add SARVAM_API_KEY to enable live synthesis."
    );
  }, [ensureAudioGraph]);

  const startFrom = useCallback(async (offsetMs: number, overrideTotalMs?: number) => {
    stopSources();
    const { ctx, bus } = ensureAudioGraph();
    if (ctx.state === "suspended") await ctx.resume();
    const adBuf = adBufferRef.current, actorBuf = actorBufferRef.current;
    if (!adBuf && !actorBuf) {
      setIsError(true); setStatusMessage("No audio loaded yet."); return;
    }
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
      const level = mode === "theater" ? 0.005 : 0.008;
      bedGain.gain.setValueAtTime(level * 2.2, now); bedGain.gain.linearRampToValueAtTime(level, now + 0.2);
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
    setStatusMessage(slot === "A" ? `Take A · Original (${(target.wavInfo.durationMs / 1000).toFixed(2)}s)` : `Take B · Auto-Fit (${(target.wavInfo.durationMs / 1000).toFixed(2)}s)`);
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
      else if ((e.key === "a" || e.key === "A") && takeARef.current) switchTake("A");
      else if ((e.key === "b" || e.key === "B") && takeBRef.current) switchTake("B");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [resetPlayback, switchTake, togglePlay, workspaceTab]);

  const applyAudioBase64ToStage = useCallback(async (audioBase64: string, durationHintMs?: number) => {
    const ab = base64ToArrayBuffer(audioBase64);
    const { ctx } = ensureAudioGraph();
    const hdr = parseWavHeader(ab.slice(0));
    const decoded = await ctx.decodeAudioData(ab.slice(0));
    adRawBytesRef.current = ab.slice(0);
    adBufferRef.current = decoded;
    setAdPeaks(extractPeaks(decoded, 128));
    setWavInfo(
      hdr ?? {
        durationMs: durationHintMs ?? Math.round(decoded.duration * 1000),
        sampleRate: decoded.sampleRate,
        bitsPerSample: 16,
        channels: 1,
        byteSize: ab.byteLength,
      }
    );
  }, [ensureAudioGraph]);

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
      setStatusMessage("Song / Lyrics Lock Zone (MIB-2026 §3.2(iii)) — narration suppressed over vocals.");
      return;
    }

    if (mastered?.audioBase64) {
      actorBufferRef.current = null; setActorPeaks([]); setActorDurationMs(0);
      setIsError(false);
      setStatusMessage(`Loaded mastered cue (${(mastered.durationMs / 1000).toFixed(2)}s · ${mastered.status.toUpperCase()}).`);
      void applyAudioBase64ToStage(mastered.audioBase64, mastered.durationMs);
      return;
    }

    void loadSceneStems(next.id, hasApiKey, next.hasLocalAudio);
  };

  const handleLoadFeatureReel = () => {
    resetPlayback();
    setImportedScenes(FEATURE_REEL_CUES);
    setReelStates({
      "reel-04-song-lock": {
        status: "song-protected",
        text: FEATURE_REEL_CUES[3].adText,
        durationMs: 0,
        deltaMs: 0,
      },
    });
    const first = FEATURE_REEL_CUES[0];
    setActiveSceneId(first.id);
    setAdText(first.adText);
    setSpeaker(first.defaultSpeaker);
    setLanguageCode(first.languageCode);
    setTargetLang("en-IN");
    setGapMs(first.gapMs);
    setCbfcTrimAppliedMs(0);
    setPace(1.0);
    setWorkspaceTab("stage");
    void loadSceneStems(first.id, hasApiKey, false);
    setStatusMessage("Loaded 6-cue Indian feature reel (5 dialogue gaps + 1 Song Lock Zone). Click Master Entire Reel.");
  };

  const handleMasterEntireReel = async () => {
    if (!hasApiKey || isMasteringReel) return;
    resetPlayback();
    setIsMasteringReel(true);
    setIsError(false);

    let lockedCount = 0;
    let songCount = 0;

    for (let i = 0; i < allScenes.length; i++) {
      const c = allScenes[i];
      if (c.isSongLock) {
        songCount++;
        setReelStates((prev) => ({
          ...prev,
          [c.id]: { status: "song-protected", text: c.adText, durationMs: 0, deltaMs: 0 },
        }));
        continue;
      }

      setMasterProgress(`${i + 1}/${allScenes.length}`);
      setStatusMessage(`Mastering cue ${c.index} (${c.title})...`);
      setReelStates((prev) => ({
        ...prev,
        [c.id]: { status: "compiling", text: c.adText, durationMs: 0, deltaMs: 0 },
      }));

      try {
        const cueText = c.id === activeSceneId ? adText : (editedCopyByScene[c.id]?.text ?? c.adText);
        const synthRes = await fetch("/api/synthesize", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: cueText,
            speaker: c.defaultSpeaker,
            languageCode: c.languageCode,
            pace: 1.0,
            windowMs: c.gapMs,
          }),
        });
        const synthData = await synthRes.json();
        if (!synthRes.ok) throw new Error(synthData.error || "Synthesis failed.");

        let finalText = cueText;
        let finalB64 = synthData.audioBase64 as string;
        let finalDurationMs = Number(synthData.wav.durationMs);
        let finalPasses = 0;

        if (finalDurationMs > c.gapMs) {
          setStatusMessage(`Cue ${c.index} overflowed (${(finalDurationMs / 1000).toFixed(2)}s > ${(c.gapMs / 1000).toFixed(2)}s) — Auto-Fitting at 1.00×...`);
          const fitRes = await fetch("/api/autofit", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              text: cueText,
              speaker: c.defaultSpeaker,
              languageCode: c.languageCode,
              gapMs: c.gapMs,
              currentDurationMs: finalDurationMs,
            }),
          });
          const fitData = await fitRes.json();
          if (fitRes.ok && fitData.audioBase64) {
            finalText = fitData.finalText;
            finalB64 = fitData.audioBase64;
            finalDurationMs = Number(fitData.wav.durationMs);
            finalPasses = fitData.trace?.passes?.length ?? 1;
          }
        }

        const cueDelta = c.gapMs - finalDurationMs;
        const cueFits = cueDelta >= 0;
        if (cueFits) lockedCount++;

        rememberCue(c.id, finalText, finalDurationMs);
        setReelStates((prev) => ({
          ...prev,
          [c.id]: {
            status: cueFits ? "locked" : "overrun",
            text: finalText,
            durationMs: finalDurationMs,
            deltaMs: cueDelta,
            passes: finalPasses,
            audioBase64: finalB64,
          },
        }));

        if (c.id === activeSceneId) {
          setAdText(finalText);
          await applyAudioBase64ToStage(finalB64, finalDurationMs);
        }
      } catch (err) {
        setReelStates((prev) => ({
          ...prev,
          [c.id]: {
            status: "error",
            text: c.adText,
            durationMs: 0,
            deltaMs: 0,
            error: sanitizeErrorMessage(err, "Failed"),
          },
        }));
      }
    }

    setMasterProgress("");
    setIsMasteringReel(false);
    setStatusMessage(`Reel mastered: ${lockedCount} locked at 1.00×${songCount ? ` · ${songCount} song zone protected` : ""}.`);
  };

  const handleRunProbe = async () => {
    setIsProbing(true);
    setIsError(false);
    setStatusMessage("Running live 4-tag expressive diagnostic probe...");
    try {
      const res = await fetch("/api/probe", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Probe failed.");
      setProbes((data.rows || []) as DiagnosticProbeRow[]);
      setStatusMessage(`4-tag diagnostic probe finished in ${(data.totalLatencyMs / 1000).toFixed(1)}s.`);
    } catch (err) {
      setIsError(true);
      setStatusMessage(sanitizeErrorMessage(err, "Diagnostic probe failed."));
    } finally {
      setIsProbing(false);
    }
  };

  const handleLoadVideo = async (file: File) => {
    resetPlayback();
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    const nextUrl = URL.createObjectURL(file);
    setVideoUrl(nextUrl);
    setVideoName(file.name);
    setWorkspaceTab("stage");
    setIsError(false);

    if (!hasApiKey) {
      setStatusMessage(`Local proxy loaded: ${file.name} (0 video bytes uploaded).`);
      if (videoInputRef.current) videoInputRef.current.value = "";
      return;
    }

    setIsAnalyzingClip(true);
    setStatusMessage("Air-gapped proxy: extracting 16 kHz audio locally & scanning dialogue gaps...");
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
        id: "custom-upload", index: "MP4",
        title: file.name.replace(/\.[^.]+$/, "").slice(0, 22) || "Film Clip",
        slugline: `LOCAL PROXY · ${file.name.toUpperCase()}`, timeOfDay: "AIR-GAPPED",
        languageCode: detectedLang,
        defaultSpeaker: detectedLang === "en-IN" ? "simran_en_customer" : "ratan_hi_latenight_warm",
        gapMs: detectedGap,
        adText: detectedLang === "en-IN" ? "<whisper>In the quiet pause before speech begins, the frame holds steady.</whisper>" : "<whisper>संवाद शुरू होने से पहले के सन्नाटे में दृश्य स्थिर रहता है।</whisper>",
        tightAdText: detectedLang === "en-IN" ? "<whisper>The frame holds steady.</whisper>" : "<whisper>दृश्य स्थिर रहता है।</whisper>",
        actorName: "Film Track", actorCaption: data.transcript || "(No speech detected)",
        ambienceLabel: "local film proxy", hasLocalAudio: true,
      };

      customActorBufferRef.current = extracted.audioBuffer;
      adBufferRef.current = null; adRawBytesRef.current = null; actorBufferRef.current = extracted.audioBuffer;
      takeARef.current = null; takeBRef.current = null;
      setCustomScene(uploadedScene); setActiveSceneId("custom-upload"); setActiveTake(null); setAutoFitTrace(null);
      setAdText(uploadedScene.adText); setSpeaker(uploadedScene.defaultSpeaker);
      setLanguageCode(typeof data.languageCode === "string" && VALID_LANG_SET.has(data.languageCode) ? (data.languageCode as IndicLangCode) : detectedLang);
      setTargetLang(detectedLang === "hi-IN" ? "en-IN" : "hi-IN");
      setGapMs(detectedGap); setCbfcTrimAppliedMs(0); setPace(1.0);
      setAdPeaks([]); setWavInfo(null); setActorPeaks(extractPeaks(extracted.audioBuffer, 96)); setActorDurationMs(extracted.durationMs);
      setTelemetry({ latencyMs: data.latencyMs, requestId: data.requestId ?? null, warnings: [], source: "live" });
      setStatusMessage(`0 video bytes uploaded · detected ${(detectedGap / 1000).toFixed(2)}s gap (${data.words?.length ?? 0} words).`);
    } catch (err) {
      setStatusMessage(`Local proxy synced (${sanitizeErrorMessage(err, "gap scan skipped")}).`);
    } finally {
      setIsAnalyzingClip(false);
      if (videoInputRef.current) videoInputRef.current.value = "";
    }
  };

  const handleDraftReel = async () => {
    setIsDraftingReel(true); setIsError(false); setStatusMessage("Drafting MIB-2026 audio descriptions for reel...");
    try {
      const res = await fetch("/api/draft-reel", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          languageCode,
          gaps: allScenes.map((c) => ({ id: c.id, gapMs: c.gapMs, nextDialogue: c.actorCaption })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Reel draft failed.");
      let count = 0;
      for (const d of (data.drafts || []) as { id: string; adText: string | null }[]) {
        if (!d.adText) continue;
        count++;
        rememberCue(d.id, d.adText, 0);
        if (d.id === scene.id) setAdText(d.adText);
      }
      setStatusMessage(`Drafted ${count} MIB-2026 cues — click Synthesize Beat or Auto-Fit.`);
    } catch (err) {
      setIsError(true); setStatusMessage(sanitizeErrorMessage(err, "Reel draft failed."));
    } finally { setIsDraftingReel(false); }
  };

  const handleImportSrt = async (file: File) => {
    resetPlayback();
    try {
      const text = await file.text();
      const { cues, windows } = extractSilenceWindows(text, 2000, 250);
      if (windows.length === 0) { setIsError(true); setStatusMessage("No >=2s silence gaps found in subtitle file."); return; }
      const lang: "hi-IN" | "en-IN" = /[\u0900-\u097F]/.test(text) ? "hi-IN" : "en-IN";
      const reelScenes: CueScene[] = windows.slice(0, 12).map((w, idx) => ({
        id: `srt-gap-${idx + 1}`, index: String(idx + 1).padStart(2, "0"),
        title: `Gap ${idx + 1} · ${formatTimecode(w.startMs).slice(0, 8)}`,
        slugline: `${file.name.toUpperCase()} · ${formatTimecode(w.startMs)}`,
        timeOfDay: "SRT REEL", languageCode: lang,
        defaultSpeaker: lang === "en-IN" ? "simran_en_customer" : "ratan_hi_latenight_warm",
        gapMs: Math.min(12000, Math.max(2000, w.usableGapMs)), startMs: w.startMs,
        adText: lang === "en-IN" ? "<whisper>In the quiet pause before the next line, the camera holds on the scene.</whisper>" : "<whisper>अगले संवाद से पहले के सन्नाटे में कैमरा दृश्य पर ठहरता है।</whisper>",
        tightAdText: lang === "en-IN" ? "<whisper>The camera holds in silence.</whisper>" : "<whisper>सन्नाटे में कैमरा ठहरता है।</whisper>",
        actorName: "Dialogue", actorCaption: w.nextDialogue || w.prevDialogue || "(Dialogue entry)",
        ambienceLabel: "imported srt reel", hasLocalAudio: false,
      }));
      setImportedScenes(reelScenes); setActiveSceneId(reelScenes[0].id);
      setAdText(reelScenes[0].adText); setSpeaker(reelScenes[0].defaultSpeaker);
      setLanguageCode(lang); setTargetLang(lang === "hi-IN" ? "en-IN" : "hi-IN");
      setGapMs(reelScenes[0].gapMs); setCbfcTrimAppliedMs(0); setPace(1.0);
      await loadSceneStems(reelScenes[0].id, hasApiKey, false);
      setIsError(false); setStatusMessage(`Parsed ${cues.length} lines → ${reelScenes.length} silence gaps.`);
    } catch (err) {
      setIsError(true); setStatusMessage(sanitizeErrorMessage(err, "Failed to parse SRT/VTT."));
    } finally { if (srtInputRef.current) srtInputRef.current.value = ""; }
  };

  const handleImportClip = async (file: File) => {
    resetPlayback(); setIsAnalyzingClip(true); setIsError(false); setStatusMessage("Analyzing dialogue timestamps via Saaras...");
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
        slugline: `CUSTOM CLIP · ${file.name.toUpperCase()}`, timeOfDay: "UPLOAD", languageCode: detectedLang,
        defaultSpeaker: detectedLang === "en-IN" ? "simran_en_customer" : "ratan_hi_latenight_warm", gapMs: detectedGap,
        adText: detectedLang === "en-IN" ? "<whisper>In the brief silence before speech begins, the room holds still.</whisper>" : "<whisper>संवाद शुरू होने से पहले कमरे में गहरी ख़ामोशी छाई है।</whisper>",
        tightAdText: detectedLang === "en-IN" ? "<whisper>The room holds still.</whisper>" : "<whisper>कमरे में ख़ामोशी है।</whisper>",
        actorName: "Uploaded", actorCaption: data.transcript || "(No speech detected)", ambienceLabel: "imported mix", hasLocalAudio: true,
      };
      customActorBufferRef.current = decoded; adBufferRef.current = null; adRawBytesRef.current = null; actorBufferRef.current = decoded;
      takeARef.current = null; takeBRef.current = null;
      setCustomScene(uploadedScene); setActiveSceneId("custom-upload"); setActiveTake(null); setAutoFitTrace(null);
      setAdText(uploadedScene.adText); setSpeaker(uploadedScene.defaultSpeaker);
      setLanguageCode(typeof data.languageCode === "string" && VALID_LANG_SET.has(data.languageCode) ? (data.languageCode as IndicLangCode) : detectedLang);
      setTargetLang(detectedLang === "hi-IN" ? "en-IN" : "hi-IN"); setGapMs(detectedGap); setCbfcTrimAppliedMs(0); setPace(1.0);
      setAdPeaks([]); setWavInfo(null); setActorPeaks(extractPeaks(decoded, 96)); setActorDurationMs(clipDurationMs); setSaarasCheck(null);
      setTelemetry({ latencyMs: data.latencyMs, requestId: data.requestId ?? null, warnings: [], source: "live" });
      setStatusMessage(`Detected ${(detectedGap / 1000).toFixed(2)}s gap (${data.words?.length ?? 0} words).`);
    } catch (err) {
      setIsError(true); setStatusMessage(sanitizeErrorMessage(err, "Clip import failed."));
    } finally { setIsAnalyzingClip(false); if (fileInputRef.current) fileInputRef.current.value = ""; }
  };

  const handleCompileDubMatrix = async () => {
    resetPlayback(); setIsCompilingDubs(true); setIsError(false); setStatusMessage("Compiling 6 Indian dubs against fixed silence gap...");
    try {
      const res = await fetch("/api/dub-matrix", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: adText, sourceLanguageCode: languageCode, gapMs, register, glossary: parseGlossaryTerms(glossaryText) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Dub compilation failed.");
      const rows = ((data.rows || []) as DubMatrixRow[]).map((r) => (r.error ? { ...r, error: sanitizeErrorMessage(r.error) } : r));
      setDubRows(rows);
      const hits = rows.filter((r) => !r.error && !r.fits).length;
      setStatusMessage(`Compiled 6 languages in ${(data.totalLatencyMs / 1000).toFixed(1)}s · ${hits} collision${hits === 1 ? "" : "s"}.`);
    } catch (err) {
      setIsError(true); setStatusMessage(sanitizeErrorMessage(err, "Dub matrix failed."));
    } finally { setIsCompilingDubs(false); }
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
    } catch { setIsError(true); setStatusMessage(`Could not play ${row.languageCode} audio.`); }
  };

  const handleAutoFitDubRow = async (row: DubMatrixRow) => {
    setFittingDubLang(row.languageCode); setIsError(false); setStatusMessage(`Auto-fitting ${row.languageCode} to ${(gapMs / 1000).toFixed(2)}s...`);
    try {
      const res = await fetch("/api/autofit", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: row.text, speaker: row.speaker, languageCode: row.languageCode, gapMs, currentDurationMs: row.durationMs }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Auto-fit failed.");
      setDubRows((prev) => prev.map((r) => r.languageCode === row.languageCode ? { ...r, text: data.finalText, durationMs: data.wav.durationMs, deltaMs: data.fit.marginMs, fits: data.fit.fits, latencyMs: data.latencyMs, requestId: data.requestId ?? null, audioBase64: data.audioBase64, autoFitted: true, error: undefined } : r));
      setStatusMessage(`${row.languageCode}: ${(row.durationMs / 1000).toFixed(2)}s → ${(data.wav.durationMs / 1000).toFixed(2)}s.`);
    } catch (err) {
      setIsError(true); setStatusMessage(sanitizeErrorMessage(err, "Auto-fit failed."));
    } finally { setFittingDubLang(null); }
  };

  const handleAutoFitAllColliding = async () => {
    for (const row of dubRows.filter((r) => !r.error && !r.fits)) await handleAutoFitDubRow(row);
  };

  const handleAutoFit = async () => {
    resetPlayback(); setIsAutoFitting(true); setIsError(false); setSaarasCheck(null);
    if (adBufferRef.current && adRawBytesRef.current && wavInfo && !takeARef.current) {
      takeARef.current = { adText, pace, buffer: adBufferRef.current, rawBytes: adRawBytesRef.current.slice(0), peaks: [...adPeaks], wavInfo: { ...wavInfo }, telemetry: { ...telemetry } };
    }
    setStatusMessage("Compiling copy & re-measuring WAV at 1.00×...");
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
      setStatusMessage(data.fit?.fits ? `Locked at ${(data.wav.durationMs / 1000).toFixed(2)}s · A/B ready.` : `Shortened to ${(data.wav.durationMs / 1000).toFixed(2)}s.`);
    } catch (err) {
      setIsError(true); setStatusMessage(sanitizeErrorMessage(err, "Auto-fit failed."));
    } finally { setIsAutoFitting(false); }
  };

  const handleVerifyAd = async () => {
    const raw = adRawBytesRef.current;
    if (!raw) return;
    setIsVerifyingAd(true); setIsError(false); setStatusMessage("Verifying spoken clarity...");
    try {
      const fd = new FormData();
      fd.append("file", new Blob([raw], { type: "audio/wav" }), "ad-beat.wav");
      fd.append("languageCode", languageCode); fd.append("expectedText", adText);
      const res = await fetch("/api/analyze-clip", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Verification failed.");
      const score = data.recall ?? { percent: 0, matched: 0, total: 0 };
      setSaarasCheck({ percent: score.percent, matched: score.matched, total: score.total, heard: data.transcript || "", latencyMs: data.latencyMs, requestId: data.requestId ?? null });
      setStatusMessage(`Clarity verified: ${score.percent}% word recall.`);
    } catch (err) {
      setIsError(true); setStatusMessage(sanitizeErrorMessage(err, "Verification failed."));
    } finally { setIsVerifyingAd(false); }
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
      setTelemetry({ latencyMs: data.latencyMs, requestId: data.requestId ?? null, warnings: [], source: "live" });
      setStatusMessage(`Translated to ${targetLang}.`);
    } catch (err) { setIsError(true); setStatusMessage(sanitizeErrorMessage(err, "Translation failed.")); }
    finally { setIsTranslating(false); }
  };

  const handleSynthesize = async () => {
    resetPlayback(); setIsSynthesizing(true); setIsError(false); setSaarasCheck(null); setStatusMessage("Synthesizing narration...");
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
      setStatusMessage(`Synthesized ${(data.wav.durationMs / 1000).toFixed(2)}s (${data.latencyMs} ms).`);
    } catch (err) { setIsError(true); setStatusMessage(sanitizeErrorMessage(err, "Synthesis failed.")); }
    finally { setIsSynthesizing(false); }
  };

  const handleSimulateCbfcCut = () => {
    const res = applyCbfcCutToGap(gapMs, 1500, 2000);
    if (res.actualTrimMs === 0) return;
    setGapMs(res.nextGapMs);
    setCbfcTrimAppliedMs((prev) => prev + res.actualTrimMs);
    setIsError(false);
    setStatusMessage(`CBFC trim (-${(res.actualTrimMs / 1000).toFixed(2)}s) → gap shrunk to ${(res.nextGapMs / 1000).toFixed(2)}s.`);
  };

  const handleResetCbfcCut = () => {
    setGapMs(scene.gapMs);
    setCbfcTrimAppliedMs(0);
    setIsError(false);
    setStatusMessage(`Restored original ${(scene.gapMs / 1000).toFixed(2)}s gap.`);
  };

  const handleExport = async (format: "srt" | "vtt" | "json" | "wav" | "reel" | "qc" | "bench") => {
    setExportOpen(false);
    const base = `netra-${scene.id}-${languageCode.toLowerCase()}`;
    if (format === "qc") {
      openDirectorQcCertificate({
        scene, adText, languageCode, speaker, gapMs, fps, autoDuck, register,
        glossaryTerms: parseGlossaryTerms(glossaryText),
        wavInfo, saarasCheck, dubRows, cbfcTrimAppliedMs,
      });
      setIsError(false); setStatusMessage("Opened printable MIB-2026 Director QC Sheet.");
      return;
    }
    if (format === "bench") {
      downloadTextFile(`${base}-sarvam-benchmark.json`, buildSarvamBenchmarkJson({ scene, languageCode, gapMs, fps, register, wavInfo, saarasCheck, dubRows }), "application/json");
      setIsError(false); setStatusMessage("Exported cross-script timing benchmark JSON.");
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
      setIsError(false); setStatusMessage(`Exported full reel (${items.length} cues).`);
      return;
    }
    if (format === "wav") {
      setIsExportingWav(true); setIsError(false);
      try {
        const mix = await renderMixdownWav({ adBuffer: adBufferRef.current, actorBuffer: actorBufferRef.current, actorOffsetMs, mode, autoDuck, targetSampleRate: 48000 });
        downloadBlob(`${base}-mix.wav`, mix.blob);
        setStatusMessage(`Exported 48 kHz master · ${mix.approxLufs} LUFS · ${mix.peakDbfs} dBFS peak.`);
      } catch (err) { setIsError(true); setStatusMessage(sanitizeErrorMessage(err, "WAV export failed.")); }
      finally { setIsExportingWav(false); }
      return;
    }
    const payload = { scene, adText, languageCode, speaker, pace, gapMs, wavInfo, actorDurationMs, lint, telemetry };
    if (format === "srt") downloadTextFile(`${base}.srt`, buildSrt(payload), "text/plain;charset=utf-8");
    else if (format === "vtt") downloadTextFile(`${base}.vtt`, buildVtt(payload), "text/vtt;charset=utf-8");
    else downloadTextFile(`${base}.receipt.json`, buildComplianceReceipt(payload), "application/json");
    setIsError(false); setStatusMessage(`Exported ${base}.${format === "json" ? "receipt.json" : format}`);
  };

  const complianceChecks = [
    { label: "§2(v) Silence-gap fit", pass: adDurationMs > 0 ? fits : null },
    { label: "§3.2(i) Non-speech cues", pass: lint.hasNonSpeechCue },
    { label: "§3.2(vi) Mixed-case SDH", pass: lint.isMixedCase },
    { label: "Preflight tag hygiene", pass: lint.valid },
  ];
  const hasAB = Boolean(takeARef.current && takeBRef.current);

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-canvas text-ink lg:overflow-hidden">
      <header className="h-[48px] shrink-0 bg-panel border-b border-line px-4 flex items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-2.5 min-w-0 hover:opacity-90 transition-opacity" title="Back to NETRA Overview">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" className="shrink-0">
            <rect x="1" y="1" width="16" height="16" rx="3" fill="#18181b" stroke="#323238" />
            <circle cx="9" cy="9" r="4.2" fill="none" stroke="#d99b26" strokeWidth="1.4" />
            <circle cx="9" cy="9" r="1.2" fill="#d99b26" />
          </svg>
          <span className="font-semibold tracking-[-0.02em] text-[14px]">NETRA</span>
          <span className="hidden sm:inline font-mono text-[9.5px] tracking-[0.06em] text-tally bg-tally/10 border border-tally/30 px-1.5 py-0.5 rounded-[3px]">
            MIB-2026
          </span>
        </Link>

        <nav aria-label="Workspace" className="flex items-center bg-well border border-line rounded-[4px] p-0.5 text-[12px]">
          <button
            type="button"
            onClick={() => setWorkspaceTab("stage")}
            className={`btn-detent px-3 py-1 rounded-[3px] inline-flex items-center gap-1.5 cursor-pointer ${workspaceTab === "stage" ? "bg-raised text-ink border border-line-strong font-medium" : "text-ink-muted hover:text-ink border border-transparent"}`}
          >
            <Monitor className="w-3.5 h-3.5" /> Master Console
          </button>
          <button
            type="button"
            onClick={() => setWorkspaceTab("dubs")}
            className={`btn-detent px-3 py-1 rounded-[3px] inline-flex items-center gap-1.5 cursor-pointer ${workspaceTab === "dubs" ? "bg-raised text-tally border border-tally/40 font-medium" : "text-ink-muted hover:text-ink border border-transparent"}`}
          >
            <Globe2 className="w-3.5 h-3.5" /> Pan-India Dubs
          </button>
          <button
            type="button"
            onClick={() => setWorkspaceTab("lab")}
            className={`btn-detent px-3 py-1 rounded-[3px] inline-flex items-center gap-1.5 cursor-pointer ${workspaceTab === "lab" ? "bg-raised text-pass border border-pass/40 font-medium" : "text-ink-muted hover:text-ink border border-transparent"}`}
          >
            <Activity className="w-3.5 h-3.5" /> Telemetry Lab
          </button>
        </nav>

        <div className="flex items-center gap-2 relative">
          <span className="hidden md:inline-flex items-center gap-1.5 font-mono text-[10px] text-ink-muted px-2 py-1">
            <span className={`w-1.5 h-1.5 rounded-full ${isPlaying ? "bg-tally tally-live" : hasApiKey ? "bg-pass" : "bg-ink-faint"}`} />
            {isPlaying ? "ON AIR" : hasApiKey ? "LIVE" : "DEMO"}
          </span>

          <div className="relative">
            <button
              type="button"
              onClick={() => setExportOpen((v) => !v)}
              className="btn-detent h-[28px] px-2.5 rounded-[4px] bg-raised border border-line hover:border-line-strong text-[12px] text-ink inline-flex items-center gap-1.5 cursor-pointer"
            >
              {isExportingWav ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5 text-ink-muted" />}
              Export
              <ChevronDown className="w-3 h-3 text-ink-faint" />
            </button>
            {exportOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setExportOpen(false)} />
                <div className="absolute right-0 mt-1.5 w-[224px] z-40 bg-panel border border-line-strong rounded-[5px] shadow-2xl py-1 text-[12px]">
                  <button type="button" disabled={!wavInfo && !actorDurationMs} onClick={() => void handleExport("wav")} className="w-full text-left px-3 py-1.5 hover:bg-raised disabled:opacity-40 flex justify-between items-center cursor-pointer">
                    <span className="text-tally font-medium">48 kHz Master Mix</span><span className="font-mono text-[10px] text-ink-faint">.WAV</span>
                  </button>
                  <button type="button" onClick={() => void handleExport("qc")} className="w-full text-left px-3 py-1.5 hover:bg-raised flex justify-between items-center cursor-pointer">
                    <span className="text-pass font-medium">Director QC Sheet</span><span className="font-mono text-[10px] text-ink-faint">PDF</span>
                  </button>
                  <div className="my-1 h-px bg-line" />
                  <button type="button" onClick={() => void handleExport("srt")} className="w-full text-left px-3 py-1.5 hover:bg-raised flex justify-between items-center cursor-pointer">
                    <span>Current Scene</span><span className="font-mono text-[10px] text-ink-faint">.SRT</span>
                  </button>
                  <button type="button" onClick={() => void handleExport("vtt")} className="w-full text-left px-3 py-1.5 hover:bg-raised flex justify-between items-center cursor-pointer">
                    <span>Web Caption</span><span className="font-mono text-[10px] text-ink-faint">.VTT</span>
                  </button>
                  <button type="button" onClick={() => void handleExport("json")} className="w-full text-left px-3 py-1.5 hover:bg-raised flex justify-between items-center cursor-pointer">
                    <span>MIB-2026 Receipt</span><span className="font-mono text-[10px] text-ink-faint">.JSON</span>
                  </button>
                  <div className="my-1 h-px bg-line" />
                  <button type="button" onClick={() => void handleExport("reel")} className="w-full text-left px-3 py-1.5 hover:bg-raised flex justify-between items-center cursor-pointer">
                    <span>Full Reel ({allScenes.length} cues)</span><span className="font-mono text-[10px] text-ink-faint">.SRT</span>
                  </button>
                  <button type="button" onClick={() => void handleExport("bench")} className="w-full text-left px-3 py-1.5 hover:bg-raised flex justify-between items-center cursor-pointer">
                    <span>Timing Benchmark</span><span className="font-mono text-[10px] text-ink-faint">.JSON</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[216px_1fr_316px]">
        <aside className="hidden lg:flex flex-col justify-between bg-panel border-r border-line overflow-y-auto">
          <div className="p-3 flex flex-col gap-3">
            <div className="flex items-center justify-between px-1.5">
              <span className="text-[11px] font-medium text-ink-muted">
                {importedScenes.length ? `Imported Reel (${importedScenes.length})` : "Scene Reel"}
              </span>
              {importedScenes.length > 0 && (
                <button type="button" onClick={() => { setImportedScenes([]); handleSelectScene(SCENE_CUES[0].id); }} className="font-mono text-[10px] text-ink-faint hover:text-ink cursor-pointer">
                  Reset
                </button>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                disabled={!hasApiKey || isMasteringReel}
                onClick={() => void handleMasterEntireReel()}
                className={`btn-detent w-full px-2.5 py-1.5 rounded-[4px] bg-pass/15 border border-pass/45 text-pass hover:bg-pass/22 disabled:opacity-40 font-mono text-[10.5px] font-medium flex items-center justify-center gap-1.5 cursor-pointer ${isMasteringReel ? "scan-overlay" : ""}`}
                title="Batch synthesize & Auto-Fit every cue in this reel at 1.00× (skips Song Lock Zones)"
              >
                {isMasteringReel ? <Loader2 className="w-3 h-3 animate-spin" /> : <Layers className="w-3 h-3" />}
                {isMasteringReel ? `Mastering ${masterProgress}...` : `Master Reel (${allScenes.length})`}
              </button>
              {importedScenes.length === 0 && (
                <button
                  type="button"
                  onClick={handleLoadFeatureReel}
                  className="btn-detent w-full px-2.5 py-1.5 rounded-[4px] bg-well border border-line hover:border-tally/50 text-ink-muted hover:text-ink font-mono text-[10px] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Clapperboard className="w-3 h-3 text-tally" /> Load 6-Cue Film Reel
                </button>
              )}
            </div>

            <div className="flex flex-col gap-1">
              {allScenes.map((c) => {
                const active = c.id === activeSceneId;
                const st = reelStates[c.id]?.status ?? (c.isSongLock ? "song-protected" : "idle");
                return (
                  <button key={c.id} type="button" onClick={() => handleSelectScene(c.id)} className={`btn-detent relative w-full text-left px-2.5 py-2 rounded-[4px] border cursor-pointer ${active ? "bg-raised border-line-strong text-ink" : "bg-transparent border-transparent text-ink-muted hover:bg-raised/60 hover:text-ink"}`}>
                    <span aria-hidden="true" className={`absolute left-0 top-2 bottom-2 w-[2px] rounded-r bg-tally transition-opacity ${active ? "opacity-100" : "opacity-0"}`} />
                    <div className="flex items-center justify-between font-mono text-[9.5px] tabular-nums gap-1">
                      <span className={active ? "text-tally" : "text-ink-faint"}>{c.index} · {c.isSongLock ? "SONG" : c.languageCode}</span>
                      {st === "locked" ? (
                        <span className="text-pass">LOCKED</span>
                      ) : st === "compiling" ? (
                        <span className="text-tally">FIT...</span>
                      ) : st === "song-protected" ? (
                        <span className="text-tally">MUTED</span>
                      ) : st === "overrun" ? (
                        <span className="text-fail">OVER</span>
                      ) : (
                        <span className="text-ink-faint">{(c.gapMs / 1000).toFixed(2)}s</span>
                      )}
                    </div>
                    <div className="text-[12px] font-medium mt-0.5 truncate">{c.title}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-3 border-t border-line flex flex-col gap-1.5">
            <span className="font-mono text-[9.5px] uppercase tracking-[0.08em] text-ink-faint px-1 mb-0.5">Import Media</span>
            <input ref={fileInputRef} type="file" accept="audio/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleImportClip(f); }} />
            <input ref={srtInputRef} type="file" accept=".srt,.vtt,text/plain" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleImportSrt(f); }} />
            <input ref={videoInputRef} type="file" accept="video/mp4,video/webm,video/quicktime" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void handleLoadVideo(f); }} />

            <button type="button" onClick={() => videoInputRef.current?.click()} className="btn-detent w-full px-2.5 py-1.5 rounded-[4px] bg-raised/70 border border-line text-ink-muted hover:text-ink hover:border-line-strong text-[11.5px] flex items-center gap-2 cursor-pointer">
              <Film className="w-3.5 h-3.5 text-tally" /> {videoName ? "Swap Video Clip" : "Film Clip (.MP4)"}
            </button>
            <button type="button" disabled={!hasApiKey || isDraftingReel} onClick={() => void handleDraftReel()} className="btn-detent w-full px-2.5 py-1.5 rounded-[4px] bg-raised/70 border border-line text-ink-muted hover:text-ink hover:border-pass/50 disabled:opacity-40 text-[11.5px] flex items-center gap-2 cursor-pointer">
              {isDraftingReel ? <Loader2 className="w-3.5 h-3.5 animate-spin text-pass" /> : <Sparkles className="w-3.5 h-3.5 text-pass" />}
              {isDraftingReel ? "Drafting Reel..." : "Auto-Draft Reel AD"}
            </button>
            <button type="button" onClick={() => srtInputRef.current?.click()} className="btn-detent w-full px-2.5 py-1.5 rounded-[4px] bg-raised/70 border border-line text-ink-muted hover:text-ink hover:border-line-strong text-[11.5px] flex items-center gap-2 cursor-pointer">
              <FileText className="w-3.5 h-3.5 text-ink-faint" /> Dialogue .SRT / .VTT
            </button>
            <button type="button" disabled={!hasApiKey || isAnalyzingClip} onClick={() => fileInputRef.current?.click()} className={`btn-detent w-full px-2.5 py-1.5 rounded-[4px] bg-raised/70 border border-line text-ink-muted hover:text-ink hover:border-line-strong disabled:opacity-40 text-[11.5px] flex items-center gap-2 cursor-pointer ${isAnalyzingClip ? "scan-overlay" : ""}`}>
              {isAnalyzingClip ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5 text-ink-faint" />}
              {isAnalyzingClip ? "Scanning Audio..." : "Audio Clip (≤30s)"}
            </button>
          </div>
        </aside>

        <main className="flex flex-col min-w-0 min-h-0 bg-canvas">
          {workspaceTab === "lab" ? (
            <TelemetryLabPanel
              dubRows={dubRows}
              gapMs={gapMs}
              hasApiKey={hasApiKey}
              probes={probes}
              isProbing={isProbing}
              onRunProbe={() => void handleRunProbe()}
              onExportReport={() => {
                downloadTextFile(
                  `netra-${scene.id}-telemetry-lab.json`,
                  JSON.stringify(
                    {
                      benchmark: JSON.parse(buildSarvamBenchmarkJson({ scene, languageCode, gapMs, fps, register, wavInfo, saarasCheck, dubRows })),
                      expressiveProbes: probes,
                    },
                    null,
                    2
                  ),
                  "application/json"
                );
                setStatusMessage("Exported full Telemetry Lab diagnostic report JSON.");
              }}
            />
          ) : workspaceTab === "dubs" ? (
            <DubMatrixPanel
              gapMs={gapMs} rows={dubRows} register={register} glossaryCount={parseGlossaryTerms(glossaryText).length}
              isCompiling={isCompilingDubs} fittingLang={fittingDubLang} playingLang={playingDubLang} hasApiKey={hasApiKey}
              onChangeRegister={setRegister} onCompileMatrix={() => void handleCompileDubMatrix()}
              onPlayRow={(row) => void handlePlayDubRow(row)} onAutoFitRow={(row) => void handleAutoFitDubRow(row)}
              onAutoFitAllColliding={() => void handleAutoFitAllColliding()}
              onExportPack={() => {
                const report = {
                  standard: "MIB-2026-AD-DUB-MATRIX", scene: scene.title, fixedGapMs: gapMs,
                  exportedAt: new Date().toISOString(),
                  languages: dubRows.map(({ audioBase64: _audio, ...meta }) => meta),
                };
                downloadTextFile(`netra-${scene.id}-dub-pack.json`, JSON.stringify(report, null, 2), "application/json");
                setStatusMessage("Exported 6-language dub report.");
              }}
            />
          ) : (
            <>
              {scene.isSongLock && (
                <div className="shrink-0 px-4 py-2 bg-tally/12 border-b border-tally/35 flex items-center justify-between gap-2 font-mono text-[10.5px] text-tally">
                  <span className="inline-flex items-center gap-2">
                    <Music className="w-3.5 h-3.5 shrink-0" />
                    SONG / LYRICS LOCK ZONE — MIB-2026 §3.2(iii) suppresses AD over vocals (auto-skipped in Reel Master &amp; .SRT)
                  </span>
                </div>
              )}
              <StageMonitor
                scene={scene} mode={mode} onChangeMode={setMode} fps={fps} analyser={analyserNode}
                adText={adText} adPeaks={adPeaks} actorPeaks={actorPeaks} elapsedMs={elapsedMs} totalMs={totalMs}
                gapMs={gapMs} adDurationMs={adDurationMs} isPlaying={isPlaying}
                videoUrl={videoUrl} videoName={videoName}
                muteVideoElement={Boolean(videoUrl && actorStartsAtZero)}
                onPickVideo={() => videoInputRef.current?.click()}
              />

              <div className="h-[44px] shrink-0 bg-panel px-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <button type="button" onClick={togglePlay} className="btn-detent h-[28px] px-3.5 rounded-[4px] bg-ink text-[#09090a] font-medium text-[12px] flex items-center gap-1.5 hover:opacity-90 cursor-pointer shrink-0">
                    {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    {isPlaying ? "Pause" : "Play"}
                  </button>
                  <button type="button" onClick={resetPlayback} className="btn-detent h-[28px] w-[28px] rounded-[4px] bg-raised border border-line text-ink-muted hover:text-ink hover:border-line-strong flex items-center justify-center cursor-pointer shrink-0" aria-label="Return to zero">
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                  <span className="ml-1.5 font-mono text-[11.5px] text-ink-muted tabular-nums shrink-0">{formatSmpte(elapsedMs, fps)}</span>
                  <PeakMeter analyser={analyserNode} isPlaying={isPlaying} muted={mode === "sdh"} />
                  {mode === "sdh" && (
                    <span className="inline-flex items-center gap-1 ml-1 font-mono text-[10px] text-ink-faint border border-line px-1.5 py-0.5 rounded-[2px]">
                      <VolumeX className="w-3 h-3" /> MUTED
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {hasAB && (
                    <div className="inline-flex items-center bg-well border border-line rounded-[4px] p-0.5 font-mono text-[10.5px]">
                      <button type="button" onClick={() => switchTake("A")} className={`btn-detent px-2 py-0.5 rounded-[3px] cursor-pointer ${activeTake === "A" ? "bg-fail/20 text-fail border border-fail/40" : "text-ink-muted hover:text-ink border border-transparent"}`}>A · Before</button>
                      <button type="button" onClick={() => switchTake("B")} className={`btn-detent px-2 py-0.5 rounded-[3px] cursor-pointer ${activeTake === "B" ? "bg-pass/20 text-pass border border-pass/40" : "text-ink-muted hover:text-ink border border-transparent"}`}>B · After</button>
                    </div>
                  )}
                  <div className={`font-mono text-[10.5px] font-medium px-2.5 py-1 rounded-[3px] border tabular-nums transition-colors ${adDurationMs === 0 ? "border-line text-ink-faint bg-well" : fits ? "border-pass/45 text-pass bg-pass/10" : "border-fail/55 text-fail bg-fail/15"}`}>
                    {adDurationMs === 0 ? "NO AUDIO" : fits ? `LOCKED · +${(deltaMs / 1000).toFixed(2)}s` : `OVERRUN · +${(Math.abs(deltaMs) / 1000).toFixed(2)}s`}
                  </div>
                </div>
              </div>

              <MultitrackTimeline
                scene={scene} gapMs={gapMs} adDurationMs={adDurationMs} actorDurationMs={actorDurationMs} actorOffsetMs={actorOffsetMs}
                adPeaks={adPeaks} actorPeaks={actorPeaks} elapsedMs={elapsedMs} isPlaying={isPlaying}
                isAutoFitting={isAutoFitting} hasApiKey={hasApiKey} autoFitTrace={autoFitTrace}
                recommendedPace={recommendedPace} cbfcTrimAppliedMs={cbfcTrimAppliedMs}
                onSimulateCbfcCut={handleSimulateCbfcCut} onResetCbfcCut={handleResetCbfcCut}
                onSeek={handleSeek} onAutoFit={() => void handleAutoFit()}
                onApplyAutoPace={() => { setPace(recommendedPace); setIsError(false); setStatusMessage(`Pace set to ${recommendedPace.toFixed(2)}× — click Synthesize.`); }}
              />
            </>
          )}
        </main>

        <InspectorRail
          adText={adText} onChangeText={setAdText} languageCode={languageCode} targetLang={targetLang} onChangeTargetLang={setTargetLang}
          isTranslating={isTranslating} onTranslate={() => void handleTranslate()} speaker={speaker}
          onChangeSpeaker={(id, lang) => { setSpeaker(id); setLanguageCode(lang); setTargetLang(lang === "hi-IN" ? "en-IN" : "hi-IN"); }}
          gapMs={gapMs} onChangeGapMs={setGapMs} pace={pace} onChangePace={setPace} fps={fps} onChangeFps={setFps}
          autoDuck={autoDuck} onChangeAutoDuck={setAutoDuck} glossaryText={glossaryText} onChangeGlossaryText={setGlossaryText}
          lint={lint} wavInfo={wavInfo} telemetry={telemetry} saarasCheck={saarasCheck} complianceChecks={complianceChecks}
          isOverflow={isOverflow} isAutoFitting={isAutoFitting} isVerifyingAd={isVerifyingAd} canVerifyAd={Boolean(wavInfo)}
          onVerifyAd={() => void handleVerifyAd()} statusMessage={statusMessage} isError={isError}
          isSynthesizing={isSynthesizing} hasApiKey={hasApiKey && !scene.isSongLock} onSynthesize={() => void handleSynthesize()}
          onAutoFit={() => void handleAutoFit()}
        />
      </div>
    </div>
  );
}
