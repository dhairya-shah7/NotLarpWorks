"use client";

import React, { useEffect, useRef } from "react";
import { buildRoomLayout, WORLD_HEIGHT, WORLD_WIDTH } from "@/lib/seeded-rng";
import { drawPerson, drawWorldBackdrop } from "@/lib/world-renderer";

export default function WorldPreview() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const { zones, obstacles } = buildRoomLayout("daily", "preview");
    let raf = 0;
    const start = performance.now();

    const render = (now: number) => {
      const t = (now - start) / 1000;
      const canvas = canvasRef.current;
      if (canvas) {
        const dpr = window.devicePixelRatio || 1;
        if (
          canvas.width !== WORLD_WIDTH * dpr ||
          canvas.height !== WORLD_HEIGHT * dpr
        ) {
          canvas.width = WORLD_WIDTH * dpr;
          canvas.height = WORLD_HEIGHT * dpr;
        }
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          drawWorldBackdrop(ctx, t, zones, obstacles, true, 0, 2, 2);

          // Animated wandering person strolling through the courtyard
          const px = WORLD_WIDTH / 2 + Math.cos(t * 0.7) * 140;
          const py = WORLD_HEIGHT / 2 + Math.sin(t * 0.9) * 85;
          const facing = Math.atan2(
            Math.cos(t * 0.9) * 0.9 * 85,
            -Math.sin(t * 0.7) * 0.7 * 140
          );

          drawPerson(ctx, {
            x: px,
            y: py,
            facing,
            walkPhase: t,
            isMoving: true,
            jacketColor: "#2C3E50",
            hairColor: "#1E1B18",
            auraColor: "#2F855A",
            auraProgress: 0.85,
          });

          ctx.restore();
        }
      }
      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-full object-cover block"
      style={{ aspectRatio: `${WORLD_WIDTH} / ${WORLD_HEIGHT}` }}
    />
  );
}
