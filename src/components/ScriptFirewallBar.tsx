"use client";

import { useState } from "react";
import { CheckCircle2, Languages, Loader2, ShieldAlert } from "lucide-react";

interface ScriptFirewallBarProps {
  adText: string;
  languageCode: string;
  onApplyText: (nextText: string) => void;
}

export function ScriptFirewallBar({ adText, languageCode, onApplyText }: ScriptFirewallBarProps) {
  const [checking, setChecking] = useState(false);
  const [badge, setBadge] = useState<{ tone: "pass" | "warn" | "error"; text: string } | null>(null);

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

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
      <button
        type="button"
        disabled={checking || !plain}
        onClick={() => void runGuard(isRomanizedOnIndic)}
        className={`btn-detent px-2.5 py-1 rounded-[7px] text-[11.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 transition-colors ${
          isRomanizedOnIndic
            ? "bg-tally/15 text-tally border border-tally/30 hover:bg-tally/20"
            : "bg-well text-ink-muted hover:text-ink border border-line"
        }`}
        title="Runs Sarvam Text LID + Transliterate to convert Hinglish/Tanglish into native broadcast script"
      >
        {checking ? <Loader2 className="w-3 h-3 animate-spin" /> : isRomanizedOnIndic ? <ShieldAlert className="w-3 h-3" /> : <Languages className="w-3 h-3" />}
        {checking ? "Checking script..." : isRomanizedOnIndic ? `Fix Hinglish → ${languageCode}` : "Verify / Fix Script"}
      </button>

      {badge && (
        <span className={`text-[11px] inline-flex items-center gap-1 truncate ${badge.tone === "pass" ? "text-pass" : badge.tone === "warn" ? "text-tally" : "text-fail"}`}>
          {badge.tone === "pass" && <CheckCircle2 className="w-3 h-3 shrink-0" />}
          {badge.text}
        </span>
      )}
    </div>
  );
}
