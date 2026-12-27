"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Check, Loader2, Pause, Play, RotateCcw, Upload, VolumeX, X } from "lucide-react";
import { InspectorRail } from "@/components/InspectorRail";
import { MultitrackTimeline } from "@/components/MultitrackTimeline";
import { StageMonitor } from "@/components/StageMonitor";
import { buildComplianceReceipt, buildSrt, buildVtt, downloadTextFile } from "@/lib/export";
import { VALID_LANG_SET, type IndicLangCode } from "@/lib/sarvam/markup";
import { SCENE_CUES } from "@/lib/scenes";
import {
  base64ToArrayBuffer,
  extractPeaks,
  formatTimecode,
  lintBeatClient,
  parseWavHeader,
} from "@/lib/wavPeaks";
import type { CueScene, SaarasCheck, SynthesisTelemetry, ViewMode, WavHeaderInfo } from "@/types/studio";

const MODES: { id: ViewMode; label: string; key: string }[] = [
  { id: "master", label: "Master", key: "1" },
  { id: "blindfold", label: "Blindfold", key: "2" },
  { id: "sdh", label: "SDH Mute", key: "3" },
  { id: "theater", label: "Theater", key: "4" },
];

async function fetchStemBuffer(sceneId: string, track: "ad" | "actor"): Promise<ArrayBuffer | null> {
  const urls = [`/demo/${sceneId}-${track}.wav`];
  if (sceneId === "varanasi-station") {
    urls.push(track === "ad" ? "/demo/ad-overflow.wav" : "/demo/actor-line.wav");
  }
  urls.push(`/api/demo-wav?scene=${encodeURIComponent(sceneId)}&track=${track}`);

  for (const url of urls) {
    try {
      const r = await fetch(url, { cache: "no-store" });
      if (r.ok) return await r.arrayBuffer();
    } catch {
      // try next candidate
    }
  }
  return null;
}

export function StudioShell() {
  const [customScene, setCustomScene] = useState<CueScene | null>(null);
  const [activeSceneId, setActiveSceneId] = useState(SCENE_CUES[0].id);

  const allScenes = useMemo(
    () => (customScene ? [...SCENE_CUES, customScene] : SCENE_CUES),
    [customScene]
  );
  const scene = useMemo(
    () => allScenes.find((c) => c.id === activeSceneId) ?? SCENE_CUES[0],
    [activeSceneId, allScenes]
  );
  const actorStartsAtZero = activeSceneId === "custom-upload";

  const [mode, setMode] = useState<ViewMode>("master");
  const [adText, setAdText] = useState(scene.adText);
  const [speaker, setSpeaker] = useState(scene.defaultSpeaker);
  const [languageCode, setLanguageCode] = useState<IndicLangCode>(scene.languageCode);
  const [targetLang, setTargetLang] = useState<IndicLangCode>("en-IN");
  const [gapMs, setGapMs] = useState(scene.gapMs);
  const [pace, setPace] = useState(1.0);

  const [hasApiKey, setHasApiKey] = useState(false);
  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [isTightening, setIsTightening] = useState(false);
  const [isTranslating, setIsTranslating] = useState(false);
  const [isAnalyzingClip, setIsAnalyzingClip] = useState(false);
  const [isVerifyingAd, setIsVerifyingAd] = useState(false);
  const [statusMessage, setStatusMessage] = useState("Loading preview stems...");
  const [isError, setIsError] = useState(false);

  const [wavInfo, setWavInfo] = useState<WavHeaderInfo | null>(null);
  const [actorDurationMs, setActorDurationMs] = useState(0);
  const [adPeaks, setAdPeaks] = useState<number[]>([]);
  const [actorPeaks, setActorPeaks] = useState<number[]>([]);
  const [saarasCheck, setSaarasCheck] = useState<SaarasCheck | null>(null);
  const [telemetry, setTelemetry] = useState<SynthesisTelemetry>({
    latencyMs: null,
    requestId: null,
    warnings: [],
    source: "none",
  });

  const [isPlaying, setIsPlaying] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const adBufferRef = useRef<AudioBuffer | null>(null);
  const adRawBytesRef = useRef<ArrayBuffer | null>(null);
  const actorBufferRef = useRef<AudioBuffer | null>(null);
  const customActorBufferRef = useRef<AudioBuffer | null>(null);
  const adSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const actorSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const bedSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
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
  const recommendedPace =
    adDurationMs > 0 && adDurationMs > gapMs
      ? Number(Math.min(1.6, Math.max(1.05, adDurationMs / gapMs)).toFixed(2))
      : 1.0;

  const ensureAudioCtx = useCallback(() => {
    if (!audioCtxRef.current) {
      audioCtxRef.current = new (window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    }
    return audioCtxRef.current;
  }, []);

  const stopSources = useCallback(() => {
    [adSourceRef, actorSourceRef, bedSourceRef].forEach((ref) => {
      if (ref.current) {
        try {
          ref.current.stop();
        } catch {
          // already stopped
        }
        ref.current = null;
      }
    });
    cancelAnimationFrame(rafRef.current);
    setIsPlaying(false);
  }, []);

  const resetPlayback = useCallback(() => {
    stopSources();
    startOffsetRef.current = 0;
    setElapsedMs(0);
  }, [stopSources]);

  const loadSceneStems = useCallback(
    async (sceneId: string, apiAvailable: boolean) => {
      const seq = ++loadSeqRef.current;
      adBufferRef.current = null;
      adRawBytesRef.current = null;
      actorBufferRef.current = null;
      setAdPeaks([]);
      setActorPeaks([]);
      setWavInfo(null);
      setActorDurationMs(0);
      setSaarasCheck(null);
      setTelemetry({ latencyMs: null, requestId: null, warnings: [], source: "none" });
      setIsError(false);

      if (sceneId === "custom-upload") {
        const uploaded = customActorBufferRef.current;
        if (uploaded) {
          actorBufferRef.current = uploaded;
          setActorPeaks(extractPeaks(uploaded, 96));
          setActorDurationMs(Math.round(uploaded.duration * 1000));
        }
        setStatusMessage("Uploaded clip active — click Synthesize Beat to test AD fit.");
        return;
      }

      const [adBytes, actorBytes] = await Promise.all([
        fetchStemBuffer(sceneId, "ad"),
        fetchStemBuffer(sceneId, "actor"),
      ]);
      if (seq !== loadSeqRef.current) return;

      const ctx = ensureAudioCtx();
      let loadedAd = false;
      let loadedActor = false;

      if (adBytes) {
        try {
          const hdr = parseWavHeader(adBytes.slice(0));
          const decoded = await ctx.decodeAudioData(adBytes.slice(0));
          if (seq !== loadSeqRef.current) return;
          adRawBytesRef.current = adBytes.slice(0);
          adBufferRef.current = decoded;
          setAdPeaks(extractPeaks(decoded, 128));
          setWavInfo(hdr);
          setTelemetry({ latencyMs: null, requestId: null, warnings: [], source: "cache" });
          loadedAd = true;
        } catch {
          // leave empty
        }
      }

      if (actorBytes) {
        try {
          const decoded = await ctx.decodeAudioData(actorBytes.slice(0));
          if (seq !== loadSeqRef.current) return;
          actorBufferRef.current = decoded;
          setActorPeaks(extractPeaks(decoded, 52));
          setActorDurationMs(Math.round(decoded.duration * 1000));
          loadedActor = true;
        } catch {
          // leave empty
        }
      }

      if (loadedAd && loadedActor) {
        setStatusMessage("Loaded cached stems (0 credits spent).");
      } else if (loadedAd) {
        setStatusMessage("Loaded AD stem (no actor stem yet).");
      } else if (apiAvailable) {
        setStatusMessage("No stem cached — click Synthesize Beat.");
      } else {
        setStatusMessage("Add SARVAM_API_KEY in .env.local to synthesize.");
      }
    },
    [ensureAudioCtx]
  );

  const startFrom = useCallback(
    async (offsetMs: number) => {
      stopSources();
      const ctx = ensureAudioCtx();
      if (ctx.state === "suspended") await ctx.resume();

      const adBuf = adBufferRef.current;
      const actorBuf = actorBufferRef.current;
      if (!adBuf && !actorBuf) {
        setIsError(true);
        setStatusMessage("No audio loaded — click Synthesize Beat.");
        return;
      }

      const now = ctx.currentTime;
      const clampedOffset = Math.max(0, Math.min(offsetMs, totalMs));
      startOffsetRef.current = clampedOffset;
      startCtxTimeRef.current = now;

      if (mode !== "sdh" && !actorStartsAtZero) {
        const noiseLen = ctx.sampleRate * 2;
        const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
        const nd = noiseBuf.getChannelData(0);
        let last = 0;
        for (let i = 0; i < noiseLen; i++) {
          const w = Math.random() * 2 - 1;
          nd[i] = (last + 0.02 * w) / 1.02;
          last = nd[i];
          nd[i] *= 2.0;
        }
        const bed = ctx.createBufferSource();
        bed.buffer = noiseBuf;
        bed.loop = true;
        const filter = ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.value = mode === "theater" ? 320 : 620;
        const bedGain = ctx.createGain();
        const level = mode === "theater" ? 0.005 : 0.008;
        bedGain.gain.setValueAtTime(level * 2.2, now);
        bedGain.gain.linearRampToValueAtTime(level, now + 0.2);
        bed.connect(filter).connect(bedGain).connect(ctx.destination);
        bed.start(now);
        bedSourceRef.current = bed;
      }

      if (adBuf && clampedOffset < adBuf.duration * 1000) {
        const adGain = ctx.createGain();
        adGain.gain.value = mode === "sdh" ? 0 : 1.0;
        const src = ctx.createBufferSource();
        src.buffer = adBuf;
        src.connect(adGain).connect(ctx.destination);
        src.start(now, clampedOffset / 1000);
        adSourceRef.current = src;
      }

      if (actorBuf) {
        const actorStartMs = actorOffsetMs;
        const actorEndMs = actorStartMs + actorBuf.duration * 1000;
        if (clampedOffset < actorEndMs) {
          const actorGain = ctx.createGain();
          actorGain.gain.value = mode === "sdh" ? 0 : mode === "theater" ? 0.52 : 0.95;
          const src = ctx.createBufferSource();
          src.buffer = actorBuf;
          src.connect(actorGain).connect(ctx.destination);
          if (clampedOffset < actorStartMs) {
            src.start(now + (actorStartMs - clampedOffset) / 1000, 0);
          } else {
            src.start(now, (clampedOffset - actorStartMs) / 1000);
          }
          actorSourceRef.current = src;
        }
      }

      setIsPlaying(true);

      const tick = () => {
        const currentMs = startOffsetRef.current + (ctx.currentTime - startCtxTimeRef.current) * 1000;
        if (currentMs >= totalMs) {
          stopSources();
          startOffsetRef.current = 0;
          setElapsedMs(0);
          return;
        }
        setElapsedMs(currentMs);
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    },
    [actorOffsetMs, actorStartsAtZero, ensureAudioCtx, mode, stopSources, totalMs]
  );

  const togglePlay = useCallback(() => {
    if (isPlaying) {
      const ctx = audioCtxRef.current;
      const stoppedAt = ctx
        ? startOffsetRef.current + (ctx.currentTime - startCtxTimeRef.current) * 1000
        : elapsedMs;
      stopSources();
      startOffsetRef.current = Math.min(stoppedAt, totalMs);
      setElapsedMs(startOffsetRef.current);
      return;
    }
    void startFrom(elapsedMs >= totalMs - 40 ? 0 : elapsedMs);
  }, [elapsedMs, isPlaying, startFrom, stopSources, totalMs]);

  const handleSeek = useCallback(
    (ms: number) => {
      startOffsetRef.current = ms;
      setElapsedMs(ms);
      if (isPlaying) void startFrom(ms);
    },
    [isPlaying, startFrom]
  );

  useEffect(() => {
    let active = true;
    async function boot() {
      let apiAvailable = false;
      try {
        const r = await fetch("/api/health", { cache: "no-store" });
        const health = (await r.json()) as { hasApiKey: boolean };
        apiAvailable = Boolean(health.hasApiKey);
      } catch {
        apiAvailable = false;
      }
      if (!active) return;
      setHasApiKey(apiAvailable);
      await loadSceneStems(SCENE_CUES[0].id, apiAvailable);
    }
    void boot();
    return () => {
      active = false;
      stopSources();
    };
  }, [loadSceneStems, stopSources]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "TEXTAREA" || tag === "INPUT" || tag === "SELECT") return;
      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "r" || e.key === "R" || e.key === "Home") {
        resetPlayback();
      } else if (e.key === "1") setMode("master");
      else if (e.key === "2") setMode("blindfold");
      else if (e.key === "3") setMode("sdh");
      else if (e.key === "4") setMode("theater");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [resetPlayback, togglePlay]);

  const handleSelectScene = (sceneId: string) => {
    const next = allScenes.find((c) => c.id === sceneId);
    if (!next) return;
    resetPlayback();
    setActiveSceneId(next.id);
    setAdText(next.adText);
    setSpeaker(next.defaultSpeaker);
    setLanguageCode(next.languageCode);
    setTargetLang(next.languageCode === "hi-IN" ? "en-IN" : "hi-IN");
    setGapMs(next.gapMs);
    setPace(1.0);
    void loadSceneStems(next.id, hasApiKey);
  };

  const handleImportClip = async (file: File) => {
    resetPlayback();
    setIsAnalyzingClip(true);
    setIsError(false);
    setStatusMessage("Scanning dialogue timestamps via Saaras v4...");

    try {
      const rawBytes = await file.arrayBuffer();
      const decoded = await ensureAudioCtx().decodeAudioData(rawBytes.slice(0));
      const clipDurationMs = Math.round(decoded.duration * 1000);
      if (clipDurationMs > 31_000) {
        throw new Error("Clip exceeds 30s REST limit — trim to <=30s.");
      }

      const fd = new FormData();
      fd.append("file", file);
      fd.append("clipDurationMs", String(clipDurationMs));

      const res = await fetch("/api/analyze-clip", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Saaras clip analysis failed.");

      const detectedLang: "hi-IN" | "en-IN" =
        data.languageCode === "en-IN" ? "en-IN" : "hi-IN";
      const detectedGap = Number(data.analysis?.recommendedGapMs) || 4000;
      const cleanName = file.name.replace(/\.[^.]+$/, "").slice(0, 22) || "Uploaded Clip";

      const uploadedScene: CueScene = {
        id: "custom-upload",
        index: "04",
        title: cleanName,
        slugline: `CUSTOM CLIP · ${file.name.toUpperCase()}`,
        timeOfDay: "UPLOAD",
        languageCode: detectedLang,
        defaultSpeaker: detectedLang === "en-IN" ? "simran_en_customer" : "ratan_hi_latenight_warm",
        gapMs: detectedGap,
        adText:
          detectedLang === "en-IN"
            ? "<whisper>In the brief silence before speech begins, the room holds still.</whisper>"
            : "<whisper>संवाद शुरू होने से पहले कमरे में गहरी ख़ामोशी छाई है।</whisper>",
        tightAdText:
          detectedLang === "en-IN"
            ? "<whisper>The room holds still.</whisper>"
            : "<whisper>कमरे में ख़ामोशी है।</whisper>",
        actorName: "Uploaded",
        actorCaption: data.transcript || "(No speech detected in clip)",
        ambienceLabel: "imported mix",
        hasLocalAudio: true,
      };

      customActorBufferRef.current = decoded;
      adBufferRef.current = null;
      adRawBytesRef.current = null;
      actorBufferRef.current = decoded;

      setCustomScene(uploadedScene);
      setActiveSceneId("custom-upload");
      setAdText(uploadedScene.adText);
      setSpeaker(uploadedScene.defaultSpeaker);
      setLanguageCode(
        typeof data.languageCode === "string" && VALID_LANG_SET.has(data.languageCode)
          ? (data.languageCode as IndicLangCode)
          : detectedLang
      );
      setTargetLang(detectedLang === "hi-IN" ? "en-IN" : "hi-IN");
      setGapMs(detectedGap);
      setPace(1.0);
      setAdPeaks([]);
      setWavInfo(null);
      setActorPeaks(extractPeaks(decoded, 96));
      setActorDurationMs(clipDurationMs);
      setSaarasCheck(null);
      setTelemetry({
        latencyMs: data.latencyMs,
        requestId: data.requestId ?? null,
        warnings: [],
        source: "live",
      });
      setStatusMessage(
        `Saaras v4 · ${data.words?.length ?? 0} words · gap ${detectedGap} ms (${data.latencyMs} ms)`
      );
    } catch (err) {
      setIsError(true);
      setStatusMessage(err instanceof Error ? err.message : "Clip import failed.");
    } finally {
      setIsAnalyzingClip(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleVerifyAd = async () => {
    const raw = adRawBytesRef.current;
    if (!raw) return;
    setIsVerifyingAd(true);
    setIsError(false);
    setStatusMessage("Checking AD clarity via Saaras v4...");

    try {
      const fd = new FormData();
      fd.append("file", new Blob([raw], { type: "audio/wav" }), "ad-beat.wav");
      fd.append("languageCode", languageCode);
      fd.append("expectedText", adText);

      const res = await fetch("/api/analyze-clip", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Saaras verification failed.");

      const score = data.recall ?? { percent: 0, matched: 0, total: 0 };
      setSaarasCheck({
        percent: score.percent,
        matched: score.matched,
        total: score.total,
        heard: data.transcript || "",
        latencyMs: data.latencyMs,
        requestId: data.requestId ?? null,
      });
      setStatusMessage(
        `Saaras v4 heard ${score.percent}% (${score.matched}/${score.total} words · ${data.latencyMs} ms)`
      );
    } catch (err) {
      setIsError(true);
      setStatusMessage(err instanceof Error ? err.message : "Verification failed.");
    } finally {
      setIsVerifyingAd(false);
    }
  };

  const handleTighten = async () => {
    if (!hasApiKey) {
      setAdText(scene.tightAdText);
      setPace(1.0);
      setIsError(false);
      setStatusMessage("No API key — loaded local tight sample.");
      return;
    }

    setIsTightening(true);
    setIsError(false);
    setStatusMessage("Tightening copy via Sarvam 105B...");
    try {
      const res = await fetch("/api/tighten", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: adText,
          gapMs,
          measuredMs: adDurationMs,
          languageCode,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Tighten failed.");

      setAdText(data.tightenedText);
      setPace(1.0);
      setSaarasCheck(null);
      setTelemetry({
        latencyMs: data.latencyMs,
        requestId: data.requestId ?? null,
        warnings: [],
        source: "live",
      });
      setStatusMessage(
        `Tightened ${data.originalChars}→${data.newChars} chars (${data.latencyMs} ms) — click Synthesize Beat.`
      );
    } catch (err) {
      setIsError(true);
      setStatusMessage(err instanceof Error ? err.message : "Tighten failed.");
    } finally {
      setIsTightening(false);
    }
  };

  const handleTranslate = async () => {
    setIsTranslating(true);
    setIsError(false);
    setStatusMessage(`Translating to ${targetLang} via Mayura...`);
    try {
      const res = await fetch("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: adText,
          sourceLanguageCode: languageCode,
          targetLanguageCode: targetLang,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Translation failed.");

      setAdText(data.translatedText);
      setLanguageCode(targetLang);
      setSaarasCheck(null);
      setTelemetry({
        latencyMs: data.latencyMs,
        requestId: data.requestId ?? null,
        warnings: [],
        source: "live",
      });
      setStatusMessage(`Translated to ${targetLang} (${data.latencyMs} ms).`);
    } catch (err) {
      setIsError(true);
      setStatusMessage(err instanceof Error ? err.message : "Translation failed.");
    } finally {
      setIsTranslating(false);
    }
  };

  const handleSynthesize = async () => {
    resetPlayback();
    setIsSynthesizing(true);
    setIsError(false);
    setSaarasCheck(null);
    setStatusMessage("Calling Sarvam's latest TTS model...");

    try {
      const res = await fetch("/api/synthesize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: adText,
          speaker,
          languageCode,
          pace,
          windowMs: gapMs,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Synthesis request failed.");

      const ab = base64ToArrayBuffer(data.audioBase64);
      adRawBytesRef.current = ab.slice(0);
      const decoded = await ensureAudioCtx().decodeAudioData(ab.slice(0));
      adBufferRef.current = decoded;
      setAdPeaks(extractPeaks(decoded, 128));
      setWavInfo({
        durationMs: data.wav.durationMs,
        sampleRate: data.wav.sampleRate,
        bitsPerSample: data.wav.bitsPerSample,
        channels: data.wav.channels,
        byteSize: data.bytes,
      });
      setTelemetry({
        latencyMs: data.latencyMs,
        requestId: data.requestId,
        warnings: data.warnings,
        source: "live",
      });
      setStatusMessage(`200 OK · ${data.latencyMs} ms · ${data.bytes.toLocaleString()} bytes`);
    } catch (err) {
      setIsError(true);
      setStatusMessage(err instanceof Error ? err.message : "Synthesis failed.");
    } finally {
      setIsSynthesizing(false);
    }
  };

  const handleExport = (format: "srt" | "vtt" | "json") => {
    const payload = {
      scene,
      adText,
      languageCode,
      speaker,
      pace,
      gapMs,
      wavInfo,
      actorDurationMs,
      lint,
      telemetry,
    };
    const base = `netra-${scene.id}-${languageCode.toLowerCase()}`;
    if (format === "srt") {
      downloadTextFile(`${base}.srt`, buildSrt(payload), "text/plain;charset=utf-8");
    } else if (format === "vtt") {
      downloadTextFile(`${base}.vtt`, buildVtt(payload), "text/vtt;charset=utf-8");
    } else {
      downloadTextFile(`${base}.receipt.json`, buildComplianceReceipt(payload), "application/json");
    }
    setIsError(false);
    setStatusMessage(`Exported ${base}.${format === "json" ? "receipt.json" : format}`);
  };

  const complianceChecks = [
    { label: "§2(v) Silence-gap fit", pass: adDurationMs > 0 ? fits : null },
    { label: "§3.2(i) Non-speech cues", pass: lint.hasNonSpeechCue },
    { label: "§3.2(vi) Mixed-case SDH", pass: lint.isMixedCase },
    { label: "Preflight tag hygiene", pass: lint.valid },
  ];

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-canvas text-ink lg:overflow-hidden">
      <header className="h-[46px] shrink-0 bg-panel border-b border-line px-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" className="shrink-0">
            <rect x="1" y="1" width="16" height="16" rx="2.5" fill="#18181b" stroke="#323238" />
            <circle cx="9" cy="9" r="4.2" fill="none" stroke="#d99b26" strokeWidth="1.4" />
            <circle cx="9" cy="9" r="1.2" fill="#d99b26" />
          </svg>
          <span className="font-semibold tracking-[-0.02em] text-[13.5px]">NETRA</span>
          <span className="text-ink-faint">/</span>
          <span className="text-ink-muted text-[12.5px] truncate">AD Console</span>
          <span className="hidden sm:inline font-mono text-[9.5px] tracking-[0.08em] text-tally border border-tally/35 px-1.5 py-0.5 rounded-[2px]">
            MIB-2026
          </span>
        </div>

        <nav
          aria-label="Monitor mode"
          className="flex items-center bg-well border border-line rounded-[3px] p-0.5 gap-0.5"
        >
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`px-2.5 py-1 text-[11.5px] font-medium rounded-[2px] cursor-pointer transition-colors ${
                mode === m.id
                  ? "bg-raised text-ink border border-line-strong"
                  : "text-ink-muted hover:text-ink border border-transparent"
              }`}
              title={`Shortcut: ${m.key}`}
            >
              {m.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-3">
          <span className="hidden md:inline font-mono text-[10px] text-ink-faint">
            Powered by Sarvam AI
          </span>
          <span className="font-mono text-[10px] tracking-[0.06em] px-2 py-0.5 border border-line rounded-[2px] bg-well text-ink-muted tabular-nums">
            {hasApiKey ? "API READY" : "DEMO STEMS"}
          </span>
        </div>
      </header>

      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[216px_1fr_316px]">
        <aside className="hidden lg:flex flex-col justify-between bg-panel border-r border-line overflow-y-auto">
          <div className="p-3 flex flex-col gap-4">
            <section>
              <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-faint px-1.5 mb-2">
                Scene Cues
              </div>
              <div className="flex flex-col gap-0.5">
                {allScenes.map((c) => {
                  const active = c.id === activeSceneId;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => handleSelectScene(c.id)}
                      className={`w-full text-left px-2 py-2 rounded-[3px] border cursor-pointer transition-colors ${
                        active
                          ? "bg-raised border-line-strong text-ink"
                          : "bg-transparent border-transparent text-ink-muted hover:bg-raised/60 hover:text-ink"
                      }`}
                    >
                      <div className="flex items-center justify-between font-mono text-[10px] tabular-nums">
                        <span className={active ? "text-tally" : "text-ink-faint"}>
                          {c.index} · {c.languageCode.toUpperCase()}
                        </span>
                        <span className="text-ink-faint">{(c.gapMs / 1000).toFixed(2)}s</span>
                      </div>
                      <div className="text-[12.5px] font-medium mt-0.5 truncate">{c.title}</div>
                    </button>
                  );
                })}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleImportClip(f);
                }}
              />
              <button
                type="button"
                disabled={!hasApiKey || isAnalyzingClip}
                onClick={() => fileInputRef.current?.click()}
                className="mt-2 w-full px-2 py-1.5 rounded-[3px] border border-dashed border-line-strong text-ink-muted hover:text-ink hover:border-tally/50 disabled:opacity-40 disabled:cursor-not-allowed font-mono text-[10px] flex items-center justify-center gap-1.5 cursor-pointer"
                title="Upload a <=30s audio clip; Saaras v4 detects the silence gap automatically"
              >
                {isAnalyzingClip ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Upload className="w-3 h-3" />
                )}
                {isAnalyzingClip ? "Scanning clip..." : "Import Clip (Saaras)"}
              </button>
            </section>

            <div className="h-px bg-line" />

            <section className="px-1.5">
              <div className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-faint mb-2.5">
                MIB 06.02.2026 Checks
              </div>
              <ul className="flex flex-col gap-2 font-mono text-[10.5px]">
                {complianceChecks.map((item) => (
                  <li key={item.label} className="flex items-center justify-between gap-2">
                    <span className="text-ink-muted truncate">{item.label}</span>
                    {item.pass === null ? (
                      <span className="text-ink-faint">—</span>
                    ) : item.pass ? (
                      <Check className="w-3.5 h-3.5 text-pass shrink-0" />
                    ) : (
                      <X className="w-3.5 h-3.5 text-fail shrink-0" />
                    )}
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <div className="px-4 py-3 pb-10 lg:pb-3 border-t border-line font-mono text-[9.5px] text-ink-faint leading-relaxed">
            Preview master only. Check final stems on studio monitors before release.
          </div>
        </aside>

        <main className="flex flex-col min-w-0 min-h-0 bg-canvas">
          <StageMonitor
            scene={scene}
            mode={mode}
            adText={adText}
            adPeaks={adPeaks}
            actorPeaks={actorPeaks}
            elapsedMs={elapsedMs}
            totalMs={totalMs}
            gapMs={gapMs}
            adDurationMs={adDurationMs}
            isPlaying={isPlaying}
          />

          <div className="h-[42px] shrink-0 bg-panel px-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={togglePlay}
                className="h-[26px] px-3 rounded-[3px] bg-ink text-[#09090a] font-medium text-[12px] flex items-center gap-1.5 hover:opacity-90 cursor-pointer shrink-0"
              >
                {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                {isPlaying ? "Pause" : "Play"}
              </button>
              <button
                type="button"
                onClick={resetPlayback}
                className="h-[26px] w-[26px] rounded-[3px] bg-raised border border-line text-ink-muted hover:text-ink hover:border-line-strong flex items-center justify-center cursor-pointer shrink-0"
                aria-label="Return to zero"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
              <span className="ml-2 font-mono text-[11px] text-ink-muted tabular-nums shrink-0">
                {formatTimecode(elapsedMs)}
              </span>
              <span className="hidden xl:inline ml-2 pl-2 border-l border-line font-mono text-[9.5px] text-ink-faint whitespace-nowrap">
                Space play · R zero · 1–4 mode
              </span>
              {mode === "sdh" && (
                <span className="inline-flex items-center gap-1 ml-1 font-mono text-[10px] text-ink-faint border border-line px-1.5 py-0.5 rounded-[2px] shrink-0">
                  <VolumeX className="w-3 h-3" /> MUTED
                </span>
              )}
            </div>

            <div
              className={`font-mono text-[10.5px] font-medium px-2.5 py-0.5 rounded-[2px] border tabular-nums shrink-0 ${
                adDurationMs === 0
                  ? "border-line text-ink-faint bg-well"
                  : fits
                    ? "border-pass/45 text-pass bg-pass/10"
                    : "border-fail/55 text-fail bg-fail/15"
              }`}
            >
              {adDurationMs === 0
                ? "AWAITING AUDIO"
                : fits
                  ? `LOCKED · +${deltaMs} ms`
                  : `COLLISION · +${Math.abs(deltaMs)} ms`}
            </div>
          </div>

          <MultitrackTimeline
            scene={scene}
            gapMs={gapMs}
            adDurationMs={adDurationMs}
            actorDurationMs={actorDurationMs}
            actorOffsetMs={actorOffsetMs}
            adPeaks={adPeaks}
            actorPeaks={actorPeaks}
            elapsedMs={elapsedMs}
            isPlaying={isPlaying}
            isTightening={isTightening}
            recommendedPace={recommendedPace}
            onSeek={handleSeek}
            onTightenCopy={() => void handleTighten()}
            onApplyAutoPace={() => {
              setPace(recommendedPace);
              setIsError(false);
              setStatusMessage(`Pace set to ${recommendedPace.toFixed(2)}× — click Synthesize Beat.`);
            }}
          />
        </main>

        <InspectorRail
          adText={adText}
          onChangeText={setAdText}
          languageCode={languageCode}
          targetLang={targetLang}
          onChangeTargetLang={setTargetLang}
          isTranslating={isTranslating}
          onTranslate={() => void handleTranslate()}
          speaker={speaker}
          onChangeSpeaker={(id, lang) => {
            setSpeaker(id);
            setLanguageCode(lang);
            setTargetLang(lang === "hi-IN" ? "en-IN" : "hi-IN");
          }}
          gapMs={gapMs}
          onChangeGapMs={setGapMs}
          pace={pace}
          onChangePace={setPace}
          lint={lint}
          wavInfo={wavInfo}
          telemetry={telemetry}
          saarasCheck={saarasCheck}
          isVerifyingAd={isVerifyingAd}
          canVerifyAd={Boolean(wavInfo)}
          onVerifyAd={() => void handleVerifyAd()}
          statusMessage={statusMessage}
          isError={isError}
          isSynthesizing={isSynthesizing}
          hasApiKey={hasApiKey}
          onSynthesize={() => void handleSynthesize()}
          onExport={handleExport}
        />
      </div>
    </div>
  );
}
