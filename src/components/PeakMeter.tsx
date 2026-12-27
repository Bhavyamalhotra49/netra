"use client";

import { useEffect, useRef } from "react";

interface PeakMeterProps {
  analyser: AnalyserNode | null;
  isPlaying: boolean;
  muted?: boolean;
}

export function PeakMeter({ analyser, isPlaying, muted = false }: PeakMeterProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const levelRef = useRef(0);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = 74;
    const h = 10;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const data = analyser ? new Uint8Array(analyser.fftSize) : null;
    const segments = 14;
    let raf = 0;

    const draw = () => {
      let target = 0;
      if (isPlaying && !muted && analyser && data) {
        analyser.getByteTimeDomainData(data);
        let peak = 0;
        for (let i = 0; i < data.length; i++) {
          const v = Math.abs((data[i] - 128) / 128);
          if (v > peak) peak = v;
        }
        target = Math.min(1, peak * 1.85);
      }

      levelRef.current = target > levelRef.current ? target : levelRef.current * 0.84;
      const lit = Math.round(levelRef.current * segments);

      ctx.clearRect(0, 0, w, h);
      const segW = 3.5;
      const gap = 1.8;
      for (let i = 0; i < segments; i++) {
        const x = i * (segW + gap);
        if (i < lit) {
          ctx.fillStyle = i >= 12 ? "#c83737" : i >= 9 ? "#c85a24" : "#157a4f";
        } else {
          ctx.fillStyle = "#e0ddd4";
        }
        ctx.fillRect(x, 1, segW, h - 2);
      }

      if (isPlaying || levelRef.current > 0.01) {
        raf = requestAnimationFrame(draw);
      }
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [analyser, isPlaying, muted]);

  return (
    <div className="hidden sm:flex items-center gap-1.5 pl-1" aria-hidden="true">
      <canvas ref={canvasRef} className="w-[74px] h-[10px] block" />
    </div>
  );
}
