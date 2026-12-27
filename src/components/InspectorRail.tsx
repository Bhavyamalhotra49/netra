"use client";

import { useState } from "react";
import { AlertTriangle, Check, Loader2, Sparkles, X } from "lucide-react";
import { INDIC_LANGUAGES, type IndicLangCode } from "@/lib/sarvam/markup";
import { INLINE_TAGS, VERIFIED_SPEAKERS } from "@/lib/speakers";
import type { ClientLintState, SaarasCheck, SynthesisTelemetry, WavHeaderInfo } from "@/types/studio";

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

function cleanTagLabel(raw: string): string {
  const inner = raw.replace(/^<|>$/g, "").replace(/^\[|\]$/g, "");
  return inner.charAt(0).toUpperCase() + inner.slice(1).toLowerCase();
}

export function InspectorRail({
  adText, onChangeText, languageCode, targetLang, onChangeTargetLang, isTranslating, onTranslate,
  speaker, onChangeSpeaker, gapMs, onChangeGapMs, pace, onChangePace, lint, wavInfo, telemetry,
  saarasCheck, complianceChecks, isOverflow, isAutoFitting, isVerifyingAd, canVerifyAd, onVerifyAd,
  statusMessage, isError, isSynthesizing, hasApiKey, onSynthesize, onAutoFit,
}: InspectorRailProps) {
  const [tab, setTab] = useState<"editor" | "details">("editor");
  const deltaMs = wavInfo ? gapMs - wavInfo.durationMs : null;
  const paceWarning = pace > 1.2 && /<whisper>/i.test(adText);
  const allChecksPass = complianceChecks.every((c) => c.pass !== false);

  const reqDisplay =
    telemetry.source === "live" ? telemetry.requestId ?? "—"
      : telemetry.source === "cache" ? "local stem" : "—";

  const handleTagClick = (kind: "wrap" | "insert", value: string) => {
    if (kind === "wrap") {
      onChangeText(`<${value}>${adText.replace(/^<[a-z]+>|<\/[a-z]+>$/gi, "")}</${value}>`);
    } else if (/<\/[a-z]+>$/i.test(adText)) {
      onChangeText(adText.replace(/<\/([a-z]+)>$/i, `${value}</$1>`));
    } else {
      onChangeText(`${adText}${value}`);
    }
  };

  return (
    <aside className="bg-panel border-t lg:border-t-0 lg:border-l border-line flex flex-col justify-between overflow-y-auto">
      <div className="flex flex-col">
        <div className="px-4 pt-3 pb-2.5 border-b border-line flex items-center justify-between">
          <div className="grid grid-cols-2 bg-well border border-line rounded-[3px] p-0.5 w-full font-mono text-[10.5px]">
            <button
              type="button"
              onClick={() => setTab("editor")}
              className={`btn-detent py-1 rounded-[2px] cursor-pointer ${
                tab === "editor" ? "bg-raised text-ink border border-line-strong" : "text-ink-muted hover:text-ink border border-transparent"
              }`}
            >
              Editor
            </button>
            <button
              type="button"
              onClick={() => setTab("details")}
              className={`btn-detent py-1 rounded-[2px] cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                tab === "details" ? "bg-raised text-ink border border-line-strong" : "text-ink-muted hover:text-ink border border-transparent"
              }`}
            >
              Details
              <span className={`w-1.5 h-1.5 rounded-full ${allChecksPass ? "bg-pass" : "bg-fail"}`} />
            </button>
          </div>
        </div>

        {tab === "editor" ? (
          <div className="p-4 flex flex-col gap-5">
            <section className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-ink-muted">
                  Description Script · <span className="font-mono text-ink-faint">{languageCode}</span>
                </span>
                <span className={`font-mono text-[10.5px] tabular-nums ${lint.charCount > 500 ? "text-fail" : "text-ink-faint"}`}>
                  {lint.charCount}/500
                </span>
              </div>

              <textarea
                value={adText}
                onChange={(e) => onChangeText(e.target.value)}
                spellCheck={false}
                rows={4}
                className="w-full resize-y bg-well text-ink border border-line focus:border-tally/70 focus:outline-none rounded-[4px] px-3 py-2.5 text-[13.5px] leading-relaxed transition-colors"
                style={{ fontFamily: "var(--font-indic)" }}
              />

              <div className="flex flex-wrap gap-1.5">
                {INLINE_TAGS.map((tag) => (
                  <button
                    key={tag.label}
                    type="button"
                    onClick={() => handleTagClick(tag.kind, tag.value)}
                    title={`Apply ${tag.label}`}
                    className="btn-detent px-2 py-0.5 text-[11px] text-ink-muted bg-raised border border-line hover:border-line-strong hover:text-ink rounded-[3px] cursor-pointer"
                  >
                    {tag.kind === "insert" ? `+ ${cleanTagLabel(tag.label)}` : cleanTagLabel(tag.label)}
                  </button>
                ))}
              </div>

              {!lint.valid && (
                <div className="flex items-start gap-1.5 font-mono text-[10.5px] text-fail pt-0.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-[1px]" />
                  <span>{lint.issues[0]}</span>
                </div>
              )}
            </section>

            <section className="flex flex-col gap-4 pt-3 border-t border-line">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="speaker-select" className="text-[11px] font-medium text-ink-muted">
                  Narrator Voice
                </label>
                <select
                  id="speaker-select"
                  value={speaker}
                  onChange={(e) => {
                    const chosen = VERIFIED_SPEAKERS.find((s) => s.id === e.target.value);
                    if (chosen) onChangeSpeaker(chosen.id, chosen.languageCode);
                  }}
                  className="w-full bg-well text-ink border border-line focus:border-tally/70 focus:outline-none rounded-[4px] px-2.5 py-2 text-[12px]"
                >
                  {VERIFIED_SPEAKERS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label} ({s.languageCode})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex justify-between items-baseline">
                  <span className="text-[11.5px] text-ink-muted">Silence Gap Budget</span>
                  <span className="font-mono text-[11px] text-ink tabular-nums">{(gapMs / 1000).toFixed(2)}s</span>
                </div>
                <input type="range" className="studio-slider" min={2000} max={12000} step={250} value={gapMs} onChange={(e) => onChangeGapMs(Number(e.target.value))} />
              </div>

              <div className="flex flex-col gap-1">
                <div className="flex justify-between items-baseline">
                  <span className="text-[11.5px] text-ink-muted">Speaking Pace</span>
                  <span className="font-mono text-[11px] text-ink tabular-nums">{pace.toFixed(2)}×</span>
                </div>
                <input type="range" className="studio-slider" min={0.5} max={1.6} step={0.05} value={pace} onChange={(e) => onChangePace(Number(e.target.value))} />
                {paceWarning && (
                  <span className="font-mono text-[10px] text-tally">
                    Above 1.20× compresses whispers — Auto-Fit keeps 1.00×.
                  </span>
                )}
              </div>
            </section>

            <section className="flex flex-col gap-2 pt-3 border-t border-line">
              {isOverflow && (
                <button
                  type="button"
                  disabled={!hasApiKey || isAutoFitting || isSynthesizing}
                  onClick={onAutoFit}
                  className={`btn-detent w-full py-2.5 px-3 rounded-[4px] bg-pass text-[#071510] font-semibold text-[12.5px] flex items-center justify-center gap-2 hover:brightness-105 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
                    isAutoFitting ? "scan-overlay" : ""
                  }`}
                >
                  {isAutoFitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                  {isAutoFitting ? "Auto-Fitting to Gap..." : "Auto-Fit to Silence Gap (1.00×)"}
                </button>
              )}

              <div className="grid grid-cols-[1fr_auto] gap-2">
                <button
                  type="button"
                  disabled={isSynthesizing || isAutoFitting || !lint.valid || !hasApiKey}
                  onClick={onSynthesize}
                  className={`btn-detent py-2 px-3 rounded-[4px] font-medium text-[12.5px] flex items-center justify-center gap-2 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
                    isOverflow
                      ? "bg-raised border border-line text-ink hover:border-line-strong"
                      : "bg-tally text-[#09090a] hover:brightness-105"
                  } ${isSynthesizing ? "scan-overlay" : ""}`}
                >
                  {isSynthesizing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {isSynthesizing ? "Synthesizing..." : "Synthesize Beat"}
                </button>

                <button
                  type="button"
                  disabled={!hasApiKey || !canVerifyAd || isVerifyingAd}
                  onClick={onVerifyAd}
                  title="Check spoken clarity round-trip via Saaras v4"
                  className="btn-detent py-2 px-3 rounded-[4px] bg-raised border border-line text-ink-muted hover:text-ink hover:border-line-strong disabled:opacity-40 disabled:cursor-not-allowed text-[12px] flex items-center gap-1.5 cursor-pointer"
                >
                  {isVerifyingAd && <Loader2 className="w-3 h-3 animate-spin" />}
                  Verify
                </button>
              </div>

              {saarasCheck && (
                <div className="flex items-center justify-between px-2.5 py-1.5 rounded-[3px] bg-well border border-line font-mono text-[10.5px]">
                  <span className="text-ink-muted">Saaras Clarity</span>
                  <span className={saarasCheck.percent >= 80 ? "text-pass" : "text-tally"}>
                    {saarasCheck.percent}% ({saarasCheck.matched}/{saarasCheck.total} words)
                  </span>
                </div>
              )}

              <p className={`font-mono text-[10.5px] leading-snug min-h-[16px] ${isError ? "text-fail" : "text-ink-muted"}`}>
                {statusMessage}
              </p>
            </section>
          </div>
        ) : (
          <div className="p-4 flex flex-col gap-5">
            <section className="flex flex-col gap-2">
              <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-faint">
                Translate Beat (Mayura)
              </span>
              <div className="flex items-center gap-1.5">
                <select
                  aria-label="Target language"
                  value={targetLang}
                  onChange={(e) => onChangeTargetLang(e.target.value as IndicLangCode)}
                  className="flex-1 min-w-0 bg-well text-ink border border-line rounded-[4px] px-2.5 py-1.5 text-[12px]"
                >
                  {INDIC_LANGUAGES.map((lang) => (
                    <option key={lang.code} value={lang.code}>{lang.label}</option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!hasApiKey || isTranslating || targetLang === languageCode || !adText.trim()}
                  onClick={onTranslate}
                  className="btn-detent px-3 py-1.5 text-[12px] bg-raised border border-line text-ink hover:border-line-strong disabled:opacity-45 rounded-[4px] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {isTranslating && <Loader2 className="w-3 h-3 animate-spin" />}
                  Translate
                </button>
              </div>
            </section>

            <section className="flex flex-col gap-2 pt-3 border-t border-line">
              <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-faint">
                MIB-2026 Compliance
              </span>
              <ul className="divide-y divide-line border border-line rounded-[4px] bg-well font-mono text-[11px]">
                {complianceChecks.map((item) => (
                  <li key={item.label} className="flex items-center justify-between px-3 py-2">
                    <span className="text-ink-muted">{item.label}</span>
                    {item.pass === null ? (
                      <span className="text-ink-faint">—</span>
                    ) : item.pass ? (
                      <Check className="w-3.5 h-3.5 text-pass" />
                    ) : (
                      <X className="w-3.5 h-3.5 text-fail" />
                    )}
                  </li>
                ))}
              </ul>
            </section>

            <section className="flex flex-col gap-2 pt-3 border-t border-line">
              <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-ink-faint">
                WAV &amp; API Telemetry
              </span>
              <dl className="divide-y divide-line border border-line rounded-[4px] bg-well font-mono text-[11px]">
                <div className="flex justify-between px-3 py-1.5">
                  <dt className="text-ink-faint">Clock Delta</dt>
                  <dd className={`tabular-nums ${deltaMs === null ? "text-ink-muted" : deltaMs >= 0 ? "text-pass" : "text-fail"}`}>
                    {deltaMs === null ? "—" : `${deltaMs >= 0 ? "+" : ""}${deltaMs} ms`}
                  </dd>
                </div>
                <div className="flex justify-between px-3 py-1.5">
                  <dt className="text-ink-faint">PCM Format</dt>
                  <dd className="text-ink tabular-nums">{wavInfo ? `${wavInfo.sampleRate} Hz · ${wavInfo.bitsPerSample}b` : "—"}</dd>
                </div>
                <div className="flex justify-between px-3 py-1.5">
                  <dt className="text-ink-faint">Latency</dt>
                  <dd className="text-ink tabular-nums">
                    {telemetry.latencyMs !== null ? `${telemetry.latencyMs} ms` : telemetry.source === "cache" ? "local stem" : "—"}
                  </dd>
                </div>
                <div className="flex justify-between px-3 py-1.5">
                  <dt className="text-ink-faint">Saaras Clarity</dt>
                  <dd className="text-ink tabular-nums">
                    {saarasCheck ? `${saarasCheck.percent}% (${saarasCheck.matched}/${saarasCheck.total})` : "—"}
                  </dd>
                </div>
                <div className="flex justify-between gap-3 px-3 py-1.5">
                  <dt className="text-ink-faint shrink-0">Request ID</dt>
                  <dd className="text-ink-muted truncate" title={telemetry.requestId ?? reqDisplay}>{reqDisplay}</dd>
                </div>
              </dl>
            </section>
          </div>
        )}
      </div>

      <div className="px-4 py-3 border-t border-line text-[10.5px] text-ink-faint leading-relaxed">
        AI-generated preview narration via Sarvam AI. Stateless processing — no audio stored.
      </div>
    </aside>
  );
}
