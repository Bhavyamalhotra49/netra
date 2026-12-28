"use client";

import { useState } from "react";
import { CheckCircle2, Languages, Loader2, ShieldAlert, Sparkles } from "lucide-react";

interface ScriptFirewallBarProps {
  adText: string;
  languageCode: string;
  onApplyText: (nextText: string) => void;
}

interface PrismResult {
  decision: "AUTO_APPROVE" | "DIRECTOR_REVIEW";
  objectiveProb: number;
  recommendedTone: string;
  toneProb: number;
  readinessScore: number;
  tagMatches: boolean;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
}

export function ScriptFirewallBar({ adText, languageCode, onApplyText }: ScriptFirewallBarProps) {
  const [checking, setChecking] = useState(false);
  const [prismatic, setPrismatic] = useState(false);
  const [badge, setBadge] = useState<{ tone: "pass" | "warn" | "error"; text: string } | null>(null);
  const [prism, setPrism] = useState<PrismResult | null>(null);

  const plain = adText.replace(/<\/?[a-z]+>/gi, "").trim();
  const isRomanizedOnIndic =
    languageCode !== "en-IN" && plain.length >= 4 && /^[A-Za-z0-9\s.,!?;:'"()\-…]+$/.test(plain);

  const runGuard = async (forceTransliterate = false) => {
    if (!plain) return;
    setChecking(true);
    setBadge(null);
    try {
      const res = await fetch("/api/script-guard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: adText, expectedLanguageCode: languageCode, forceTransliterate }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Check failed.");
      if (data.action === "transliterated" && typeof data.fixedText === "string") {
        onApplyText(data.fixedText);
        setBadge({ tone: "pass", text: `Script fixed (${data.detectedScriptCode || "Latn"} → ${data.targetLanguageCode})` });
      } else if (data.action === "language-mismatch") {
        setBadge({ tone: "warn", text: `Detected ${data.detectedLanguageCode} — track is ${languageCode}` });
      } else {
        setBadge({ tone: "pass", text: `Verified ${data.detectedLanguageCode || languageCode}${data.detectedScriptCode ? ` · ${data.detectedScriptCode}` : ""}` });
      }
    } catch (err) {
      setBadge({ tone: "error", text: err instanceof Error ? err.message : "Script check failed." });
    } finally {
      setChecking(false);
    }
  };

  const runPrism = async () => {
    if (!plain) return;
    setPrismatic(true);
    setBadge(null);
    try {
      const res = await fetch("/api/prism-gate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: adText, languageCode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Prism gate failed.");
      setPrism(data as PrismResult);
    } catch (err) {
      setBadge({ tone: "error", text: err instanceof Error ? err.message : "Prism gate failed." });
    } finally {
      setPrismatic(false);
    }
  };

  const applyTone = (tone: string) => {
    const next = tone === "neutral" ? plain : `<${tone}>${plain}</${tone}>`;
    onApplyText(next);
    setPrism((prev) => (prev ? { ...prev, tagMatches: true } : null));
  };

  return (
    <div className="flex flex-col gap-2 pt-1">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          disabled={checking || !plain}
          onClick={() => void runGuard(isRomanizedOnIndic)}
          className={`btn-detent px-2.5 py-1 rounded-[7px] text-[11.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 transition-colors ${
            isRomanizedOnIndic
              ? "bg-tally/15 text-tally border border-tally/30 hover:bg-tally/20"
              : "bg-well text-ink-muted hover:text-ink border border-line"
          }`}
          title="Sarvam Text LID + Transliterate: converts Hinglish/Tanglish into native broadcast script"
        >
          {checking ? <Loader2 className="w-3 h-3 animate-spin" /> : isRomanizedOnIndic ? <ShieldAlert className="w-3 h-3" /> : <Languages className="w-3 h-3" />}
          {checking ? "Checking..." : isRomanizedOnIndic ? `Fix Hinglish → ${languageCode}` : "Verify Script"}
        </button>

        <button
          type="button"
          disabled={prismatic || !plain}
          onClick={() => void runPrism()}
          className="btn-detent px-2.5 py-1 rounded-[7px] text-[11.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 bg-well text-ink hover:border-ink/40 border border-line transition-colors"
          title="Sarvam Prism (0 output tokens): calibrated MIB-2026 objectivity & prosody-tag gate"
        >
          {prismatic ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3 text-tally" />}
          {prismatic ? "Scoring..." : "Prism MIB Gate"}
        </button>

        {badge && (
          <span className={`stamp-in flash-pass px-2 py-0.5 rounded-full text-[11px] inline-flex items-center gap-1 truncate ${badge.tone === "pass" ? "text-pass" : badge.tone === "warn" ? "text-tally" : "text-fail"}`}>
            {badge.tone === "pass" && <CheckCircle2 className="w-3 h-3 shrink-0" />}
            {badge.text}
          </span>
        )}
      </div>

      {prism && (
        <div className="stamp-in bg-raised border border-line-strong/70 rounded-[8px] px-2.5 py-2 text-[11px] flex flex-col gap-1.5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className={`font-mono font-semibold ${prism.decision === "AUTO_APPROVE" ? "text-pass" : "text-tally"}`}>
              {prism.decision === "AUTO_APPROVE" ? "AUTO-APPROVE DCP" : "ESCALATE → DIRECTOR"}
            </span>
            <span className="font-mono text-[10px] text-ink-faint">
              Prism · {prism.inputTokens} in / {prism.outputTokens} out · {prism.latencyMs}ms
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px] text-ink-muted">
            <span>MIB Obj: <strong className="text-ink">{(prism.objectiveProb * 100).toFixed(1)}%</strong></span>
            <span>Tone: <strong className="text-ink">&lt;{prism.recommendedTone}&gt;</strong> ({(prism.toneProb * 100).toFixed(0)}%)</span>
            <span>Score: <strong className="text-ink">{prism.readinessScore}/3</strong></span>
          </div>
          {!prism.tagMatches && (
            <button
              type="button"
              onClick={() => applyTone(prism.recommendedTone)}
              className="self-start text-[10.5px] font-medium text-tally hover:underline cursor-pointer"
            >
              Apply Prism tag &lt;{prism.recommendedTone}&gt; →
            </button>
          )}
        </div>
      )}
    </div>
  );
}
