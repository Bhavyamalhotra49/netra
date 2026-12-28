"use client";

import { useState } from "react";
import { AlertTriangle, Check, ChevronDown, ChevronRight, Loader2, Sparkles, X } from "lucide-react";
import { INDIC_LANGUAGES, type IndicLangCode } from "@/lib/sarvam/markup";
import { VERIFIED_SPEAKERS } from "@/lib/speakers";
import { ScriptFirewallBar } from "./ScriptFirewallBar";
import type { ClientLintState, FrameRate, SaarasCheck, SynthesisTelemetry, WavHeaderInfo } from "@/types/studio";

interface ComplianceItem {
  label: string;
  pass: boolean | null;
}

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
  fps: FrameRate;
  onChangeFps: (fps: FrameRate) => void;
  autoDuck: boolean;
  onChangeAutoDuck: (v: boolean) => void;
  glossaryText: string;
  onChangeGlossaryText: (v: string) => void;
  lint: ClientLintState;
  wavInfo: WavHeaderInfo | null;
  telemetry: SynthesisTelemetry;
  saarasCheck: SaarasCheck | null;
  complianceChecks: ComplianceItem[];
  isOverflow: boolean;
  isAutoFitting: boolean;
  isVerifyingAd: boolean;
  canVerifyAd: boolean;
  onVerifyAd: () => void;
  statusMessage: string;
  isError: boolean;
  isSynthesizing: boolean;
  hasApiKey: boolean;
  onSynthesize: () => void;
  onAutoFit: () => void;
}

const TONES = [
  { id: "none", label: "Neutral" },
  { id: "whisper", label: "Whisper" },
  { id: "sad", label: "Somber" },
  { id: "fear", label: "Tense" },
  { id: "happy", label: "Warm" },
] as const;

export function InspectorRail({
  adText, onChangeText, languageCode, targetLang, onChangeTargetLang, isTranslating, onTranslate,
  speaker, onChangeSpeaker, gapMs, onChangeGapMs, pace, onChangePace, fps, onChangeFps,
  autoDuck, onChangeAutoDuck, glossaryText, onChangeGlossaryText,
  lint, wavInfo, saarasCheck, complianceChecks, isOverflow, isAutoFitting,
  isVerifyingAd, canVerifyAd, onVerifyAd, statusMessage, isError, isSynthesizing, hasApiKey, onSynthesize, onAutoFit,
}: InspectorRailProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);

  const activeToneMatch = adText.trim().match(/^<(whisper|sad|fear|happy)>([\s\S]*?)<\/\1>$/i);
  const activeTone = activeToneMatch ? activeToneMatch[1].toLowerCase() : "none";
  const plainBody = activeToneMatch ? activeToneMatch[2] : adText.replace(/^<[a-z]+>|<\/[a-z]+>$/gi, "");
  const allChecksPass = complianceChecks.every((c) => c.pass !== false);

  const applyTone = (toneId: string) => {
    const clean = plainBody.trim();
    if (toneId === "none") onChangeText(clean);
    else onChangeText(`<${toneId}>${clean}</${toneId}>`);
  };

  const handlePlainEdit = (val: string) => {
    if (activeTone === "none") onChangeText(val);
    else onChangeText(`<${activeTone}>${val}</${activeTone}>`);
  };

  const insertCue = (cue: "[SIGH]" | "[LAUGH]") => {
    handlePlainEdit(`${plainBody.trimEnd()} ${cue}`.trim());
  };

  return (
    <aside className="bg-panel border-t lg:border-t-0 lg:border-l border-line flex flex-col justify-between overflow-y-auto">
      <div className="p-5 flex flex-col gap-5">
        {/* Script section */}
        <section className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <label htmlFor="ad-script-box" className="text-[12.5px] font-semibold text-ink">
              Narration Script
            </label>
            <span className={`font-mono text-[11px] tabular-nums ${lint.charCount > 500 ? "text-fail" : "text-ink-faint"}`}>
              {lint.charCount} chars
            </span>
          </div>

          <div className="flex flex-wrap gap-1">
            {TONES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => applyTone(t.id)}
                className={`btn-detent px-2.5 py-1 text-[11.5px] font-medium rounded-full cursor-pointer ${
                  activeTone === t.id
                    ? "bg-ink text-white"
                    : "bg-well text-ink-muted hover:text-ink"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <textarea
            id="ad-script-box"
            value={plainBody}
            onChange={(e) => handlePlainEdit(e.target.value)}
            spellCheck={false}
            rows={4}
            className="w-full resize-y bg-raised text-ink border border-line focus:border-ink focus:outline-none rounded-[8px] px-3.5 py-2.5 text-[14px] leading-relaxed transition-colors"
            style={{ fontFamily: "var(--font-indic)" }}
          />
          <ScriptFirewallBar adText={adText} languageCode={languageCode} onApplyText={onChangeText} />

          <div className="flex items-center justify-between gap-2">
            <div className="flex gap-1.5">
              <button type="button" onClick={() => insertCue("[SIGH]")} className="btn-detent px-2 py-0.5 text-[11px] text-ink-muted bg-well hover:text-ink rounded-full cursor-pointer">+ Sigh</button>
              <button type="button" onClick={() => insertCue("[LAUGH]")} className="btn-detent px-2 py-0.5 text-[11px] text-ink-muted bg-well hover:text-ink rounded-full cursor-pointer">+ Laugh</button>
            </div>
            {!lint.valid && (
              <span className="inline-flex items-center gap-1 text-[11px] text-fail truncate">
                <AlertTriangle className="w-3 h-3 shrink-0" /> {lint.issues[0]}
              </span>
            )}
          </div>
        </section>

        {/* Voice & Gap */}
        <section className="flex flex-col gap-4 pt-4 border-t border-line">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="speaker-select" className="text-[12px] font-medium text-ink-muted">Narrator Voice</label>
            <select
              id="speaker-select"
              value={speaker}
              onChange={(e) => {
                const chosen = VERIFIED_SPEAKERS.find((s) => s.id === e.target.value);
                if (chosen) onChangeSpeaker(chosen.id, chosen.languageCode);
              }}
              className="w-full bg-raised text-ink border border-line focus:border-ink focus:outline-none rounded-[7px] px-3 py-2 text-[13px]"
            >
              {VERIFIED_SPEAKERS.map((s) => (
                <option key={s.id} value={s.id}>{s.label}</option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex justify-between items-baseline">
              <span className="text-[12px] font-medium text-ink-muted">Available Silence Gap</span>
              <span className="font-mono text-[12px] text-ink font-medium tabular-nums">{(gapMs / 1000).toFixed(2)}s</span>
            </div>
            <input type="range" className="studio-slider" min={2000} max={12000} step={250} value={gapMs} onChange={(e) => onChangeGapMs(Number(e.target.value))} />
          </div>
        </section>

        {/* Primary Action */}
        <section className="flex flex-col gap-2.5 pt-2">
          {isOverflow ? (
            <button
              type="button"
              disabled={!hasApiKey || isAutoFitting || isSynthesizing}
              onClick={onAutoFit}
              className={`btn-detent w-full py-2.5 px-4 rounded-full bg-tally text-white font-medium text-[13.5px] flex items-center justify-center gap-2 hover:brightness-105 disabled:opacity-45 cursor-pointer ${
                isAutoFitting ? "scan-overlay" : ""
              }`}
            >
              {isAutoFitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {isAutoFitting ? "Fitting to Silence Gap..." : "Auto-Fit Script (1.00×)"}
            </button>
          ) : (
            <button
              type="button"
              disabled={isSynthesizing || isAutoFitting || !lint.valid || !hasApiKey}
              onClick={onSynthesize}
              className={`btn-detent w-full py-2.5 px-4 rounded-full bg-ink text-white font-medium text-[13.5px] flex items-center justify-center gap-2 hover:opacity-90 disabled:opacity-45 cursor-pointer ${
                isSynthesizing ? "scan-overlay" : ""
              }`}
            >
              {isSynthesizing && <Loader2 className="w-4 h-4 animate-spin" />}
              {isSynthesizing ? "Generating Audio..." : "Generate Audio"}
            </button>
          )}

          <div className="flex items-center justify-between gap-2 text-[12px]">
            {isOverflow && (
              <button
                type="button"
                disabled={isSynthesizing || isAutoFitting || !lint.valid || !hasApiKey}
                onClick={onSynthesize}
                className="text-ink-muted hover:text-ink font-medium disabled:opacity-40 cursor-pointer"
              >
                {isSynthesizing ? "Generating..." : "Regenerate as-is"}
              </button>
            )}
            <button
              type="button"
              disabled={!hasApiKey || !canVerifyAd || isVerifyingAd}
              onClick={onVerifyAd}
              className="text-ink-muted hover:text-ink font-medium disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer ml-auto"
            >
              {isVerifyingAd && <Loader2 className="w-3 h-3 animate-spin" />}
              {saarasCheck ? `Clarity: ${saarasCheck.percent}%` : "Verify Clarity"}
            </button>
          </div>

          {statusMessage && (
            <p className={`text-[12px] leading-snug ${isError ? "text-fail" : "text-ink-muted"}`}>
              {statusMessage}
            </p>
          )}
        </section>

        {/* Progressive-disclosure Studio Settings (keeps power features accessible with zero visual noise) */}
        <section className="pt-3 border-t border-line">
          <button
            type="button"
            onClick={() => setSettingsOpen((v) => !v)}
            className="w-full flex items-center justify-between text-[12.5px] font-medium text-ink-muted hover:text-ink cursor-pointer"
          >
            <span className="inline-flex items-center gap-1.5">
              {settingsOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              Studio &amp; Broadcast Settings
            </span>
            <span className={`w-2 h-2 rounded-full ${allChecksPass ? "bg-pass" : "bg-fail"}`} title={allChecksPass ? "MIB-2026 compliant" : "Check timing"} />
          </button>

          {settingsOpen && (
            <div className="mt-4 flex flex-col gap-4 text-[12px]">
              <div className="flex flex-col gap-1">
                <div className="flex justify-between">
                  <span className="text-ink-muted">Speaking Pace</span>
                  <span className="font-mono text-ink tabular-nums">{pace.toFixed(2)}×</span>
                </div>
                <input type="range" className="studio-slider" min={0.5} max={1.6} step={0.05} value={pace} onChange={(e) => onChangePace(Number(e.target.value))} />
              </div>

              <div className="flex items-center justify-between">
                <span className="text-ink-muted">Auto-Duck Film (-9 dB)</span>
                <button
                  type="button"
                  onClick={() => onChangeAutoDuck(!autoDuck)}
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium cursor-pointer ${autoDuck ? "bg-pass/12 text-pass" : "bg-well text-ink-faint"}`}
                >
                  {autoDuck ? "Enabled" : "Off"}
                </button>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-ink-muted">Frame Rate (SMPTE)</span>
                <div className="grid grid-cols-3 bg-well rounded-full p-0.5 font-mono text-[11px]">
                  {([24, 25, 23.976] as FrameRate[]).map((r) => (
                    <button key={r} type="button" onClick={() => onChangeFps(r)} className={`py-1 rounded-full cursor-pointer ${fps === r ? "bg-panel text-ink shadow-xs font-medium" : "text-ink-muted"}`}>
                      {r === 24 ? "24p" : r === 25 ? "25p" : "23.976"}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-ink-muted">Locked Proper Nouns</span>
                <input
                  type="text"
                  value={glossaryText}
                  onChange={(e) => onChangeGlossaryText(e.target.value)}
                  placeholder="Varanasi, Ritu"
                  className="w-full bg-raised border border-line rounded-[6px] px-2.5 py-1.5 text-[12px] text-ink focus:border-ink focus:outline-none"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-ink-muted">Translate This Beat</span>
                <div className="flex gap-1.5">
                  <select aria-label="Target language" value={targetLang} onChange={(e) => onChangeTargetLang(e.target.value as IndicLangCode)} className="flex-1 min-w-0 bg-raised border border-line rounded-[6px] px-2 py-1.5 text-[12px]">
                    {INDIC_LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
                  </select>
                  <button type="button" disabled={!hasApiKey || isTranslating || targetLang === languageCode || !adText.trim()} onClick={onTranslate} className="px-3 py-1.5 rounded-[6px] bg-well hover:bg-line text-ink font-medium disabled:opacity-40 cursor-pointer">
                    {isTranslating ? "..." : "Go"}
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-1.5 pt-2 border-t border-line">
                <span className="text-ink-muted font-medium">MIB-2026 Compliance</span>
                {complianceChecks.map((c) => (
                  <div key={c.label} className="flex items-center justify-between text-[11.5px]">
                    <span className="text-ink-muted">{c.label}</span>
                    {c.pass === null ? <span className="text-ink-faint">—</span> : c.pass ? <Check className="w-3.5 h-3.5 text-pass" /> : <X className="w-3.5 h-3.5 text-fail" />}
                  </div>
                ))}
                {wavInfo && (
                  <div className="text-[11px] font-mono text-ink-faint pt-1">
                    {wavInfo.sampleRate} Hz stem · 48 kHz export
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </aside>
  );
}
