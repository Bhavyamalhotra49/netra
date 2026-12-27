"use client";

import { AlertTriangle, Check, Download, Loader2 } from "lucide-react";
import { INDIC_LANGUAGES, type IndicLangCode } from "@/lib/sarvam/markup";
import { INLINE_TAGS, VERIFIED_SPEAKERS } from "@/lib/speakers";
import type { ClientLintState, SaarasCheck, SynthesisTelemetry, WavHeaderInfo } from "@/types/studio";

interface InspectorRailProps {
  adText: string;
  onChangeText: (val: string) => void;
  languageCode: IndicLangCode;
  targetLang: IndicLangCode;
  onChangeTargetLang: (lang: IndicLangCode) => void;
  isTranslating: boolean;
  onTranslate: () => void;
  speaker: string;
  onChangeSpeaker: (speakerId: string, lang: "hi-IN" | "en-IN") => void;
  gapMs: number;
  onChangeGapMs: (ms: number) => void;
  pace: number;
  onChangePace: (pace: number) => void;
  lint: ClientLintState;
  wavInfo: WavHeaderInfo | null;
  telemetry: SynthesisTelemetry;
  saarasCheck: SaarasCheck | null;
  isVerifyingAd: boolean;
  canVerifyAd: boolean;
  onVerifyAd: () => void;
  statusMessage: string;
  isError: boolean;
  isSynthesizing: boolean;
  hasApiKey: boolean;
  onSynthesize: () => void;
  onExport: (format: "srt" | "vtt" | "json") => void;
}

export function InspectorRail({
  adText,
  onChangeText,
  languageCode,
  targetLang,
  onChangeTargetLang,
  isTranslating,
  onTranslate,
  speaker,
  onChangeSpeaker,
  gapMs,
  onChangeGapMs,
  pace,
  onChangePace,
  lint,
  wavInfo,
  telemetry,
  saarasCheck,
  isVerifyingAd,
  canVerifyAd,
  onVerifyAd,
  statusMessage,
  isError,
  isSynthesizing,
  hasApiKey,
  onSynthesize,
  onExport,
}: InspectorRailProps) {
  const deltaMs = wavInfo ? gapMs - wavInfo.durationMs : null;
  const paceWarning = pace > 1.2 && /<whisper>/i.test(adText);
  const selectedPersona = VERIFIED_SPEAKERS.find((s) => s.id === speaker);
  const localeMismatch = selectedPersona && selectedPersona.languageCode !== languageCode;

  const reqDisplay =
    telemetry.source === "live"
      ? telemetry.requestId ?? "not returned"
      : telemetry.source === "cache"
        ? "cached stem"
        : "—";

  const handleTagClick = (kind: "wrap" | "insert", value: string) => {
    if (kind === "wrap") {
      const stripped = adText.replace(/^<[a-z]+>|<\/[a-z]+>$/gi, "");
      onChangeText(`<${value}>${stripped}</${value}>`);
    } else if (/<\/[a-z]+>$/i.test(adText)) {
      onChangeText(adText.replace(/<\/([a-z]+)>$/i, `${value}</$1>`));
    } else {
      onChangeText(`${adText}${value}`);
    }
  };

  return (
    <aside className="bg-panel border-t lg:border-t-0 lg:border-l border-line flex flex-col justify-between overflow-y-auto">
      <div className="p-4 flex flex-col gap-5">
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-faint">
              Beat Script · {languageCode}
            </span>
            <span
              className={`font-mono text-[10.5px] tabular-nums ${
                lint.charCount > 500 ? "text-fail" : "text-ink-muted"
              }`}
            >
              {lint.charCount} / 500
            </span>
          </div>

          <textarea
            value={adText}
            onChange={(e) => onChangeText(e.target.value)}
            spellCheck={false}
            rows={4}
            className="w-full resize-y bg-well text-ink border border-line focus:border-tally/70 focus:outline-none rounded-[3px] px-2.5 py-2 text-[13px] leading-relaxed"
            style={{ fontFamily: "var(--font-indic)" }}
          />

          <div className="flex flex-wrap gap-1">
            {INLINE_TAGS.map((tag) => (
              <button
                key={tag.label}
                type="button"
                onClick={() => handleTagClick(tag.kind, tag.value)}
                className="px-1.5 py-0.5 font-mono text-[10px] text-ink-muted bg-raised border border-line hover:border-line-strong hover:text-tally rounded-[2px] cursor-pointer"
              >
                {tag.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 pt-1">
            <select
              aria-label="Target language"
              value={targetLang}
              onChange={(e) => onChangeTargetLang(e.target.value as IndicLangCode)}
              className="flex-1 min-w-0 bg-well text-ink-muted border border-line focus:border-tally/70 focus:outline-none rounded-[3px] px-2 py-1 font-mono text-[10.5px]"
            >
              {INDIC_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!hasApiKey || isTranslating || targetLang === languageCode || !adText.trim()}
              onClick={onTranslate}
              className="px-2.5 py-1 font-mono text-[10.5px] bg-raised border border-line text-ink hover:border-line-strong disabled:opacity-45 disabled:cursor-not-allowed rounded-[3px] inline-flex items-center gap-1 shrink-0 cursor-pointer"
            >
              {isTranslating && <Loader2 className="w-3 h-3 animate-spin" />}
              Translate
            </button>
          </div>

          <div className="flex items-start gap-1.5 font-mono text-[10.5px]">
            {lint.valid ? (
              <>
                <Check className="w-3.5 h-3.5 text-pass shrink-0 mt-[1px]" />
                <span className="text-ink-muted">Preflight pass · native markup valid</span>
              </>
            ) : (
              <>
                <AlertTriangle className="w-3.5 h-3.5 text-fail shrink-0 mt-[1px]" />
                <span className="text-fail">{lint.issues[0]}</span>
              </>
            )}
          </div>
        </section>

        <div className="h-px bg-line" />

        <section className="flex flex-col gap-3.5">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="speaker-select"
              className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-faint"
            >
              Voice Persona
            </label>
            <select
              id="speaker-select"
              value={speaker}
              onChange={(e) => {
                const chosen = VERIFIED_SPEAKERS.find((s) => s.id === e.target.value);
                if (chosen) onChangeSpeaker(chosen.id, chosen.languageCode);
              }}
              className="w-full bg-well text-ink border border-line focus:border-tally/70 focus:outline-none rounded-[3px] px-2 py-1.5 font-mono text-[11px]"
            >
              {VERIFIED_SPEAKERS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label} ({s.languageCode})
                </option>
              ))}
            </select>
            {localeMismatch && (
              <span className="font-mono text-[10px] text-ink-faint leading-snug">
                Script is {languageCode}; speaker preset is {selectedPersona.languageCode}. Check accent before export.
              </span>
            )}
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex justify-between items-baseline">
              <span className="text-[12px] text-ink-muted">Silence Gap Budget</span>
              <span className="font-mono text-[11px] text-ink tabular-nums">{gapMs} ms</span>
            </div>
            <input
              type="range"
              className="studio-slider"
              min={2000}
              max={12000}
              step={250}
              value={gapMs}
              onChange={(e) => onChangeGapMs(Number(e.target.value))}
            />
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex justify-between items-baseline">
              <span className="text-[12px] text-ink-muted">Synthesis Pace</span>
              <span className="font-mono text-[11px] text-ink tabular-nums">{pace.toFixed(2)}×</span>
            </div>
            <input
              type="range"
              className="studio-slider"
              min={0.5}
              max={1.6}
              step={0.05}
              value={pace}
              onChange={(e) => onChangePace(Number(e.target.value))}
            />
            {paceWarning && (
              <span className="font-mono text-[10px] text-tally">
                Note: &gt;1.20× can rush whispered pauses; prefer tightening copy.
              </span>
            )}
          </div>
        </section>

        <section className="flex flex-col gap-2">
          <div className="grid grid-cols-[1fr_auto] gap-1.5">
            <button
              type="button"
              disabled={isSynthesizing || !lint.valid || !hasApiKey}
              onClick={onSynthesize}
              className="py-2 px-3 rounded-[3px] bg-tally text-[#09090a] font-medium text-[12.5px] flex items-center justify-center gap-2 hover:brightness-105 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-[filter]"
            >
              {isSynthesizing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {isSynthesizing ? "Synthesizing..." : "Synthesize Beat"}
            </button>
            <button
              type="button"
              disabled={!hasApiKey || !canVerifyAd || isVerifyingAd}
              onClick={onVerifyAd}
              title="Run synthesized AD through Saaras v4 to verify word intelligibility"
              className="py-2 px-2.5 rounded-[3px] bg-raised border border-line text-ink-muted hover:text-ink hover:border-line-strong disabled:opacity-40 disabled:cursor-not-allowed font-mono text-[10.5px] flex items-center gap-1 cursor-pointer"
            >
              {isVerifyingAd && <Loader2 className="w-3 h-3 animate-spin" />}
              Verify
            </button>
          </div>
          <p className={`font-mono text-[10.5px] min-h-[16px] ${isError ? "text-fail" : "text-ink-muted"}`}>
            {statusMessage}
          </p>
        </section>

        <div className="h-px bg-line" />

        <section className="flex flex-col gap-2">
          <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-faint">
            Telemetry
          </span>
          <dl className="divide-y divide-line border border-line rounded-[3px] bg-well font-mono text-[11px]">
            <div className="flex justify-between px-2.5 py-1.5">
              <dt className="text-ink-faint">Clock Delta</dt>
              <dd
                className={`tabular-nums ${
                  deltaMs === null ? "text-ink-muted" : deltaMs >= 0 ? "text-pass" : "text-fail"
                }`}
              >
                {deltaMs === null ? "—" : `${deltaMs >= 0 ? "+" : ""}${deltaMs} ms`}
              </dd>
            </div>
            <div className="flex justify-between px-2.5 py-1.5">
              <dt className="text-ink-faint">PCM Format</dt>
              <dd className="text-ink tabular-nums">
                {wavInfo ? `${wavInfo.sampleRate} Hz · ${wavInfo.bitsPerSample}b` : "—"}
              </dd>
            </div>
            <div className="flex justify-between px-2.5 py-1.5">
              <dt className="text-ink-faint">Latency</dt>
              <dd className="text-ink tabular-nums">
                {telemetry.latencyMs !== null
                  ? `${telemetry.latencyMs} ms`
                  : telemetry.source === "cache"
                    ? "local cache"
                    : "—"}
              </dd>
            </div>
            <div className="flex justify-between px-2.5 py-1.5">
              <dt className="text-ink-faint">Saaras ASR</dt>
              <dd
                className={`tabular-nums ${
                  !saarasCheck
                    ? "text-ink-muted"
                    : saarasCheck.percent >= 80
                      ? "text-pass"
                      : "text-tally"
                }`}
                title={saarasCheck ? `Heard: ${saarasCheck.heard}` : "Click Verify to check AD clarity"}
              >
                {saarasCheck ? `${saarasCheck.percent}% (${saarasCheck.matched}/${saarasCheck.total})` : "—"}
              </dd>
            </div>
            <div className="flex justify-between px-2.5 py-1.5">
              <dt className="text-ink-faint">Warnings</dt>
              <dd className="text-ink">{telemetry.source === "none" ? "—" : JSON.stringify(telemetry.warnings)}</dd>
            </div>
            <div className="flex justify-between gap-3 px-2.5 py-1.5">
              <dt className="text-ink-faint shrink-0">Request ID</dt>
              <dd className="text-ink-muted truncate" title={telemetry.requestId ?? reqDisplay}>
                {reqDisplay}
              </dd>
            </div>
          </dl>
        </section>

        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-faint">
              Export Sidecar
            </span>
            <Download className="w-3 h-3 text-ink-faint" />
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {(["srt", "vtt", "json"] as const).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => onExport(fmt)}
                className="py-1.5 font-mono text-[10.5px] uppercase tracking-[0.04em] bg-raised border border-line text-ink-muted hover:text-ink hover:border-line-strong rounded-[3px] cursor-pointer"
              >
                .{fmt}
              </button>
            ))}
          </div>
        </section>
      </div>

      <div className="px-4 py-3 border-t border-line font-sans text-[10.5px] leading-relaxed text-ink-faint">
        Synthesized speech is AI-generated using Sarvam&apos;s latest TTS model. Stateless server routes — no audio stored.
      </div>
    </aside>
  );
}
