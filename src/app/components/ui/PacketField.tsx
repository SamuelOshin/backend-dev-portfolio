"use client";

import React, { useEffect, useRef } from "react";
import { ASK_STATE_EVENT, type AskState } from "@/lib/ask/events";
import { PIPELINE_LANES, laneX, sceneForSection, targetPositions, thinkingNodes, type Scene } from "@/lib/packets/scenes";

const EASE = 0.06;
const SEED = 7;
// Pixels per frame packets travel down the pipeline lanes.
const LANE_SPEED = 0.6;

/**
 * One fixed canvas of "request packets" behind the whole page. They scatter in
 * the hero, run down pipeline lanes by Systems, converge by Experience, and form
 * a small neural net while the Ask guide is thinking.
 */
export function PacketField() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const color = getComputedStyle(document.documentElement).getPropertyValue("--signal").trim() || "#c6f24e";

    let w = 0;
    let h = 0;
    let n = 0;
    let pos: Float32Array = new Float32Array(0);
    let alpha: Float32Array = new Float32Array(0);
    let targets: Float32Array = new Float32Array(0);
    let sectionScene: Scene = "scatter";
    let thinking = false;
    let raf = 0;
    let laneOffset = 0;

    const scene = (): Scene => (thinking ? "thinking" : sectionScene);

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const count = w < 768 ? 90 : 160;
      if (count !== n) {
        n = count;
        pos = targetPositions("scatter", n, w, h, SEED + 1);
        alpha = new Float32Array(n);
        for (let i = 0; i < n; i++) alpha[i] = 0.35 + 0.35 * (((i * 2654435761) >>> 0) / 4294967296);
      }
      targets = targetPositions(scene(), n, w, h, SEED);
    };

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      const s = scene();
      ctx.strokeStyle = color;
      if (s === "pipeline") {
        ctx.globalAlpha = 0.08;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let k = 0; k < PIPELINE_LANES; k++) {
          const x = laneX(k, w);
          ctx.moveTo(x, 0);
          ctx.lineTo(x, h);
        }
        ctx.stroke();
      } else if (s === "thinking") {
        const layers = thinkingNodes(w, h);
        ctx.globalAlpha = 0.1;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let l = 0; l < layers.length - 1; l++)
          for (const [x1, y1] of layers[l])
            for (const [x2, y2] of layers[l + 1]) {
              ctx.moveTo(x1, y1);
              ctx.lineTo(x2, y2);
            }
        ctx.stroke();
      }
      ctx.fillStyle = color;
      for (let i = 0; i < n; i++) {
        ctx.globalAlpha = alpha[i];
        ctx.fillRect(pos[i * 2] - 1, pos[i * 2 + 1] - 1, 2, 2);
      }
      ctx.globalAlpha = 1;
    };

    const step = () => {
      const lanes = scene() === "pipeline";
      if (lanes) laneOffset = (laneOffset + LANE_SPEED) % h;
      for (let i = 0; i < n; i++) {
        const tx = targets[i * 2];
        let ty = targets[i * 2 + 1];
        if (lanes) ty = (ty + laneOffset * (0.6 + 0.8 * alpha[i])) % h;
        const dy = ty - pos[i * 2 + 1];
        pos[i * 2] += (tx - pos[i * 2]) * EASE;
        // A packet wrapping from the bottom of a lane jumps straight to the top.
        pos[i * 2 + 1] = lanes && Math.abs(dy) > h / 2 ? ty : pos[i * 2 + 1] + dy * EASE;
      }
    };

    const frame = () => {
      raf = 0;
      if (document.hidden) return;
      step();
      draw();
      raf = requestAnimationFrame(frame);
    };
    const start = () => {
      if (!reduced && !raf && !document.hidden) raf = requestAnimationFrame(frame);
    };

    /** Reduced motion: jump straight to the scene and draw one still frame. */
    const still = () => {
      pos = targets.slice();
      draw();
    };

    const setScene = () => {
      targets = targetPositions(scene(), n, w, h, SEED);
      if (reduced) still();
    };

    resize();
    if (reduced) still();
    else start();

    // The most visible section picks the scene.
    const ratios = new Map<string, number>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) ratios.set(e.target.id, e.intersectionRatio * e.boundingClientRect.height);
        let best = "";
        let bestArea = 0;
        ratios.forEach((area, id) => {
          if (area > bestArea) {
            bestArea = area;
            best = id;
          }
        });
        const next = sceneForSection(best || "home");
        if (next !== sectionScene) {
          sectionScene = next;
          setScene();
        }
      },
      { threshold: [0, 0.1, 0.25, 0.5, 0.75, 1] }
    );
    document.querySelectorAll("main section[id]").forEach((s) => io.observe(s));

    const onAsk = (e: Event) => {
      const next = (e as CustomEvent<AskState>).detail === "thinking";
      if (next !== thinking) {
        thinking = next;
        setScene();
      }
    };
    const onResize = () => {
      resize();
      if (reduced) still();
    };
    const onVisibility = () => {
      if (document.hidden) {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
      } else start();
    };

    window.addEventListener(ASK_STATE_EVENT, onAsk);
    window.addEventListener("resize", onResize);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      io.disconnect();
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener(ASK_STATE_EVENT, onAsk);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden className="pointer-events-none fixed inset-0 -z-10 h-full w-full" />;
}
