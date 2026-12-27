"use client";

import { useEffect, useRef } from "react";

interface PeakMeterProps {
  analyser: AnalyserNode | null;
  isPlaying: boolean;
  muted: boolean;
}

export function PeakMeter({ analyser, isPlaying, muted }: PeakMeterProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const peakHoldRef = useRef(0);
  const smoothRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const w = 104;
    const h = 14;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const segments = 18;
    const gap = 2;
    const segW = (w - gap * (segments - 1)) / segments;
    const buf = analyser ? new Uint8Array(analyser.fftSize) : null;
    let raf = 0;

    const draw = () => {
      let target = 0;
      if (isPlaying && !muted && analyser && buf) {
        analyser.getByteTimeDomainData(buf);
        let peak = 0;
        for (let i = 0; i < buf.length; i++) {
          const v = Math.abs((buf[i] - 128) / 128);
          if (v > peak) peak = v;
        }
        const db = peak > 0.002 ? 20 * Math.log10(peak) : -48;
        target = Math.max(0, Math.min(1, (db + 48) / 48));
      }

      smoothRef.current =
        target > smoothRef.current
          ? smoothRef.current + (target - smoothRef.current) * 0.55
          : smoothRef.current * 0.84;

      peakHoldRef.current =
        smoothRef.current >= peakHoldRef.current
          ? smoothRef.current
          : Math.max(0, peakHoldRef.current - 0.012);

      ctx.clearRect(0, 0, w, h);
      const litCount = Math.round(smoothRef.current * segments);
      const peakIdx = Math.min(segments - 1, Math.floor(peakHoldRef.current * segments));

      for (let i = 0; i < segments; i++) {
        const x = i * (segW + gap);
        const lit = i < litCount;
        const isPeakPip = peakHoldRef.current > 0.04 && i === peakIdx;
        const onColor = i >= 15 ? "#d94f4f" : i >= 11 ? "#d99b26" : "#2ea07a";
        ctx.fillStyle = lit || isPeakPip ? onColor : "#202025";
        ctx.globalAlpha = lit ? 0.95 : isPeakPip ? 0.85 : 1;
        ctx.fillRect(x, 3, segW, h - 6);
      }
      ctx.globalAlpha = 1;

      if (isPlaying || smoothRef.current > 0.005 || peakHoldRef.current > 0.005) {
        raf = requestAnimationFrame(draw);
      }
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [analyser, isPlaying, muted]);

  return (
    <div
      className="hidden sm:flex items-center gap-1.5 pl-2.5 border-l border-line"
      title="Real-time Web Audio peak meter (-48 dB to 0 dB)"
    >
      <span className="font-mono text-[9px] text-ink-faint tracking-[0.06em]">OUT</span>
      <canvas ref={canvasRef} className="w-[104px] h-[14px] block" />
    </div>
  );
}
