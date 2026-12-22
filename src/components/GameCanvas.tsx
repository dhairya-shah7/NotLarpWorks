"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  BatteryCharging,
  Coffee,
  DoorOpen,
  ShieldAlert,
  Sparkles,
  Timer,
  Trophy,
  Volume2,
  VolumeX,
  Wind,
} from "lucide-react";
import { sfx } from "@/lib/sound";
import type {
  DeflectionEvalResponse,
  DeflectionOption,
  DirectorCastResponse,
  GameMode,
  GuestPersona,
  RoomObstacle,
  RoomZone,
} from "@/lib/game-types";
import {
  buildRoomLayout,
  getDailyDateKey,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from "@/lib/seeded-rng";

interface GuestEntity {
  persona: GuestPersona;
  x: number;
  y: number;
  angle: number;
  targetX: number;
  targetY: number;
  stunTimer: number;
  alertLevel: number; // 0..1
  bobPhase: number;
}

interface FloatingPop {
  id: number;
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

export interface RunSummary {
  mode: GameMode;
  score: number;
  batteryRemaining: number;
  deflectionsCount: number;
  escaped: boolean;
  elapsedSeconds: number;
  venueTitle: string;
  aiSource: string;
}

interface GameCanvasProps {
  mode: GameMode;
  customScenario?: string;
  onRunEnd: (summary: RunSummary) => void;
  onExitToMenu: () => void;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function circleRectOverlap(
  cx: number,
  cy: number,
  cr: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): boolean {
  const closestX = clamp(cx, rx, rx + rw);
  const closestY = clamp(cy, ry, ry + rh);
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy < cr * cr;
}

function segmentIntersectsRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): boolean {
  const steps = 10;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const px = x1 + (x2 - x1) * t;
    const py = y1 + (y2 - y1) * t;
    if (px >= rx && px <= rx + rw && py >= ry && py <= ry + rh) {
      return true;
    }
  }
  return false;
}

function pointInZone(x: number, y: number, z: RoomZone): boolean {
  return x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h;
}

export default function GameCanvas({
  mode,
  customScenario,
  onRunEnd,
  onExitToMenu,
}: GameCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [muted, setMuted] = useState(false);

  const [loading, setLoading] = useState(true);
  const [venueTitle, setVenueTitle] = useState("Loading Room...");
  const [twistNote, setTwistNote] = useState("");
  const [aiSource, setAiSource] = useState<string>("deterministic");

  // HUD state (updated cleanly at ~10Hz or on events)
  const [battery, setBattery] = useState(100);
  const [timeLeft, setTimeLeft] = useState(mode === "endless" ? 0 : 45);
  const [score, setScore] = useState(0);
  const [wave, setWave] = useState(1);
  const [hasDrink, setHasDrink] = useState(false);
  const [exitUnlocked, setExitUnlocked] = useState(false);
  const [activeZoneLabel, setActiveZoneLabel] = useState<string | null>(null);

  // Encounter modal state
  const [activeGuest, setActiveGuest] = useState<GuestEntity | null>(null);
  const [evaluating, setEvaluating] = useState(false);
  const [toast, setToast] = useState<{
    playerLine: string;
    guestReaction: string;
    success: boolean;
  } | null>(null);

  // Mutable simulation state inside ref for 60 FPS loop
  const simRef = useRef<{
    player: { x: number; y: number; r: number; vx: number; vy: number; facing: number };
    battery: number;
    score: number;
    elapsed: number;
    countdown: number;
    wave: number;
    deflectionsCount: number;
    hasDrink: boolean;
    drinkProgress: number;
    exitUnlocked: boolean;
    paused: boolean;
    ended: boolean;
    blackoutTimer: number;
    zones: RoomZone[];
    obstacles: RoomObstacle[];
    guests: GuestEntity[];
    pops: FloatingPop[];
    keys: Set<string>;
    touchDir: { dx: number; dy: number };
  } | null>(null);

  const seedKey = mode === "daily" ? getDailyDateKey() : `${mode}-${Date.now()}`;

  const spawnGuestsFromCast = useCallback(
    (cast: DirectorCastResponse, obstacles: RoomObstacle[]): GuestEntity[] => {
      const anchors = [
        { x: 290, y: 95 },
        { x: 670, y: 95 },
        { x: 480, y: 205 },
        { x: 295, y: 495 },
        { x: 675, y: 485 },
        { x: 760, y: 310 },
      ];

      return cast.guests.map((persona, i) => {
        const a = anchors[i % anchors.length];
        let gx = a.x;
        let gy = a.y;
        // Nudge if overlapping an obstacle
        for (const obs of obstacles) {
          if (circleRectOverlap(gx, gy, 22, obs.x, obs.y, obs.w, obs.h)) {
            gy += 48;
          }
        }
        return {
          persona,
          x: gx,
          y: gy,
          angle: Math.random() * Math.PI * 2,
          targetX: clamp(gx + (Math.random() - 0.5) * 220, 70, WORLD_WIDTH - 70),
          targetY: clamp(gy + (Math.random() - 0.5) * 180, 70, WORLD_HEIGHT - 70),
          stunTimer: 0,
          alertLevel: 0,
          bobPhase: i * 1.4,
        };
      });
    },
    []
  );

  // Initialize room + fetch AI cast
  useEffect(() => {
    let cancelled = false;

    async function init() {
      setLoading(true);
      const { zones, obstacles } = buildRoomLayout(mode, seedKey);

      let cast: DirectorCastResponse;
      try {
        const res = await fetch("/api/director", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "generate_cast",
            mode,
            seedKey: customScenario || seedKey,
            wave: 1,
            ...(customScenario ? { customScenario } : {}),
          }),
        });
        cast = await res.json();
      } catch {
        const { buildDeterministicCast } = await import("@/lib/director-fallback");
        cast = buildDeterministicCast(mode, seedKey, 1);
      }

      if (cancelled) return;

      const guests = spawnGuestsFromCast(cast, obstacles);
      const initialCountdown = mode === "endless" ? 0 : 45;

      simRef.current = {
        player: {
          x: WORLD_WIDTH / 2,
          y: WORLD_HEIGHT - 64,
          r: 17,
          vx: 0,
          vy: 0,
          facing: -Math.PI / 2,
        },
        battery: 100,
        score: 0,
        elapsed: 0,
        countdown: initialCountdown,
        wave: 1,
        deflectionsCount: 0,
        hasDrink: false,
        drinkProgress: 0,
        exitUnlocked: false,
        paused: false,
        ended: false,
        blackoutTimer: 0,
        zones,
        obstacles,
        guests,
        pops: [],
        keys: new Set<string>(),
        touchDir: { dx: 0, dy: 0 },
      };

      setVenueTitle(cast.venueTitle);
      setTwistNote(cast.twistNote);
      setAiSource(cast.source ?? "deterministic");
      setBattery(100);
      setTimeLeft(initialCountdown);
      setScore(0);
      setWave(1);
      setHasDrink(false);
      setExitUnlocked(false);
      setLoading(false);
    }

    init();
    return () => {
      cancelled = true;
    };
  }, [mode, seedKey, spawnGuestsFromCast]);

  // Trigger wave escalation in Endless mode
  const spawnNextEndlessWave = useCallback(async (nextWave: number) => {
    const sim = simRef.current;
    if (!sim) return;
    try {
      const res = await fetch("/api/director", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate_cast",
          mode: "endless",
          seedKey: `${seedKey}-w${nextWave}`,
          wave: nextWave,
        }),
      });
      const cast: DirectorCastResponse = await res.json();
      sim.guests = spawnGuestsFromCast(cast, sim.obstacles);
      sim.pops.push({
        id: Date.now(),
        x: WORLD_WIDTH / 2,
        y: 85,
        text: `Wave ${nextWave}: Fresh Small-Talkers!`,
        color: "#D94E34",
        life: 2.2,
      });
    } catch {
      // keep current guests sped up if fetch fails
      for (const g of sim.guests) {
        g.persona.speed = Math.min(200, g.persona.speed + 12);
      }
    }
  }, [seedKey, spawnGuestsFromCast]);

  // Handle Tactical Deflection choice
  const handleDeflect = useCallback(
    async (option: DeflectionOption) => {
      const sim = simRef.current;
      if (!sim || !activeGuest || evaluating) return;

      setEvaluating(true);
      let evalRes: DeflectionEvalResponse;
      try {
        const res = await fetch("/api/director", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "evaluate_deflection",
            mode,
            guestName: activeGuest.persona.name,
            guestArchetype: activeGuest.persona.archetype,
            guestOpener: activeGuest.persona.opener,
            weaknessTag: activeGuest.persona.weaknessTag,
            chosenLabel: option.label,
            chosenTactic: option.tacticType,
            hasDrinkProp: sim.hasDrink,
          }),
        });
        evalRes = await res.json();
      } catch {
        const { evaluateDeterministicDeflection } = await import(
          "@/lib/director-fallback"
        );
        evalRes = evaluateDeterministicDeflection({
          guestName: activeGuest.persona.name,
          weaknessTag: activeGuest.persona.weaknessTag,
          chosenTactic: option.tacticType,
          chosenLabel: option.label,
          hasDrinkProp: sim.hasDrink,
        });
      }

      if (option.tacticType === "prop" && sim.hasDrink) {
        sim.hasDrink = false;
        setHasDrink(false);
      }

      sim.battery = clamp(sim.battery + evalRes.batteryDelta, 0, 100);
      if (evalRes.success) {
        sfx.playDeflectSuccess();
        sim.deflectionsCount += 1;
        sim.score += 180;
      } else {
        sfx.playDeflectFail();
        sim.score += 40;
      }

      activeGuest.stunTimer = evalRes.stunSeconds;
      activeGuest.alertLevel = 0;
      // Push guest slightly away so player can move cleanly
      const dx = activeGuest.x - sim.player.x;
      const dy = activeGuest.y - sim.player.y;
      const dist = Math.hypot(dx, dy) || 1;
      activeGuest.x = clamp(activeGuest.x + (dx / dist) * 34, 48, WORLD_WIDTH - 48);
      activeGuest.y = clamp(activeGuest.y + (dy / dist) * 34, 48, WORLD_HEIGHT - 48);

      sim.pops.push({
        id: Date.now(),
        x: sim.player.x,
        y: sim.player.y - 26,
        text: `${evalRes.batteryDelta >= 0 ? "+" : ""}${Math.round(
          evalRes.batteryDelta
        )}% Battery`,
        color: evalRes.success ? "#2F855A" : "#D94E34",
        life: 1.6,
      });

      setToast({
        playerLine: evalRes.playerLine,
        guestReaction: evalRes.guestReaction,
        success: evalRes.success,
      });

      setBattery(Math.round(sim.battery));
      setScore(Math.round(sim.score));
      setEvaluating(false);
      setActiveGuest(null);
      sim.paused = false;

      if (sim.battery <= 0 && !sim.ended) {
        sim.ended = true;
        onRunEnd({
          mode,
          score: Math.round(sim.score),
          batteryRemaining: 0,
          deflectionsCount: sim.deflectionsCount,
          escaped: false,
          elapsedSeconds: Math.round(sim.elapsed),
          venueTitle,
          aiSource,
        });
      }
    },
    [activeGuest, aiSource, evaluating, mode, onRunEnd, venueTitle]
  );

  // Keyboard listeners (WASD / Arrows + 1-4 during encounter)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const sim = simRef.current;
      if (!sim) return;

      if (activeGuest && !evaluating) {
        const idx = ["1", "2", "3", "4"].indexOf(e.key);
        if (idx !== -1 && activeGuest.persona.deflections[idx]) {
          e.preventDefault();
          handleDeflect(activeGuest.persona.deflections[idx]);
          return;
        }
      }

      const k = e.key.toLowerCase();
      if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(k)) {
        e.preventDefault();
        sim.keys.add(k);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      simRef.current?.keys.delete(e.key.toLowerCase());
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [activeGuest, evaluating, handleDeflect]);

  // Clear toast after 3.2s
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  // Main 60 FPS Simulation + Smooth Canvas Render Loop
  useEffect(() => {
    if (loading) return;
    let rafId = 0;
    let lastTime = performance.now();
    let hudSyncAcc = 0;

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const sim = simRef.current;
      const canvas = canvasRef.current;
      if (sim && canvas) {
        if (!sim.paused && !sim.ended) {
          // 1. Player movement with smooth acceleration
          let ix = sim.touchDir.dx;
          let iy = sim.touchDir.dy;
          if (sim.keys.has("w") || sim.keys.has("arrowup")) iy -= 1;
          if (sim.keys.has("s") || sim.keys.has("arrowdown")) iy += 1;
          if (sim.keys.has("a") || sim.keys.has("arrowleft")) ix -= 1;
          if (sim.keys.has("d") || sim.keys.has("arrowright")) ix += 1;

          const mag = Math.hypot(ix, iy);
          if (mag > 0) {
            ix /= mag;
            iy /= mag;
            sim.player.facing = Math.atan2(iy, ix);
          }

          const speed = 225;
          sim.player.vx += (ix * speed - sim.player.vx) * Math.min(1, dt * 14);
          sim.player.vy += (iy * speed - sim.player.vy) * Math.min(1, dt * 14);

          const nextX = clamp(
            sim.player.x + sim.player.vx * dt,
            26 + sim.player.r,
            WORLD_WIDTH - 26 - sim.player.r
          );
          let blockedX = false;
          for (const obs of sim.obstacles) {
            if (circleRectOverlap(nextX, sim.player.y, sim.player.r, obs.x, obs.y, obs.w, obs.h)) {
              blockedX = true;
              break;
            }
          }
          if (!blockedX) sim.player.x = nextX;

          const nextY = clamp(
            sim.player.y + sim.player.vy * dt,
            26 + sim.player.r,
            WORLD_HEIGHT - 26 - sim.player.r
          );
          let blockedY = false;
          for (const obs of sim.obstacles) {
            if (circleRectOverlap(sim.player.x, nextY, sim.player.r, obs.x, obs.y, obs.w, obs.h)) {
              blockedY = true;
              break;
            }
          }
          if (!blockedY) sim.player.y = nextY;

          // 2. Clocks & Endless Waves
          sim.elapsed += dt;
          sim.score += dt * (mode === "chaos" ? 28 : 20);

          if (mode !== "endless") {
            sim.countdown = Math.max(0, sim.countdown - dt);
            if (sim.countdown <= 0 && !sim.exitUnlocked) {
              sim.exitUnlocked = true;
              setExitUnlocked(true);
              sfx.playDoorUnlock();
              sim.pops.push({
                id: Date.now(),
                x: WORLD_WIDTH - 120,
                y: WORLD_HEIGHT - 135,
                text: "Exit Unlocked! Dash Out!",
                color: "#2F855A",
                life: 2.5,
              });
            }
          } else {
            const targetWave = 1 + Math.floor(sim.elapsed / 22);
            if (targetWave > sim.wave) {
              sim.wave = targetWave;
              setWave(targetWave);
              sim.score += 250;
              spawnNextEndlessWave(targetWave);
            }
          }

          // Chaos Mode periodic flicker
          if (mode === "chaos") {
            sim.blackoutTimer = (sim.blackoutTimer + dt) % 11;
          }

          // 3. Interactive Zones
          let currentZone: string | null = null;
          let inBalcony = false;
          for (const z of sim.zones) {
            if (pointInZone(sim.player.x, sim.player.y, z)) {
              currentZone = z.label;
              if (z.id === "snack_table") {
                sim.battery = clamp(sim.battery + 6.5 * dt, 0, 100);
              } else if (z.id === "balcony") {
                inBalcony = true;
                sim.battery = clamp(sim.battery + 9 * dt, 0, 100);
              } else if (z.id === "kitchen" && !sim.hasDrink) {
                sim.drinkProgress += dt;
                if (sim.drinkProgress >= 0.75) {
                  sim.hasDrink = true;
                  sim.drinkProgress = 0;
                  setHasDrink(true);
                  sfx.playChaiGrab();
                  sim.pops.push({
                    id: Date.now(),
                    x: sim.player.x,
                    y: sim.player.y - 24,
                    text: "Grabbed Chai Prop!",
                    color: "#3A6B8C",
                    life: 1.6,
                  });
                }
              } else if (z.id === "exit_door" && sim.exitUnlocked && !sim.ended) {
                sim.ended = true;
                sfx.playWin();
                const finalScore = Math.round(
                  sim.score + sim.battery * 12 + sim.deflectionsCount * 100
                );
                onRunEnd({
                  mode,
                  score: finalScore,
                  batteryRemaining: Math.round(sim.battery),
                  deflectionsCount: sim.deflectionsCount,
                  escaped: true,
                  elapsedSeconds: Math.round(sim.elapsed),
                  venueTitle,
                  aiSource,
                });
                break;
              }
            }
          }

          // Gentle ambient drain when out in the open
          if (!currentZone) {
            sim.battery = clamp(sim.battery - 1.1 * dt, 0, 100);
          }

          // 4. Guest AI Patrol + Line of Sight + Catch
          for (const g of sim.guests) {
            g.bobPhase += dt * 4;
            if (g.stunTimer > 0) {
              g.stunTimer = Math.max(0, g.stunTimer - dt);
              continue;
            }

            const dxToPlayer = sim.player.x - g.x;
            const dyToPlayer = sim.player.y - g.y;
            const distToPlayer = Math.hypot(dxToPlayer, dyToPlayer);
            const angleToPlayer = Math.atan2(dyToPlayer, dxToPlayer);

            let angleDiff = angleToPlayer - g.angle;
            while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
            while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

            const halfFov = ((g.persona.visionAngleDeg / 2) * Math.PI) / 180;
            let seesPlayer =
              !inBalcony &&
              distToPlayer < g.persona.visionRange &&
              Math.abs(angleDiff) < halfFov;

            if (seesPlayer) {
              for (const obs of sim.obstacles) {
                if (
                  segmentIntersectsRect(
                    g.x,
                    g.y,
                    sim.player.x,
                    sim.player.y,
                    obs.x,
                    obs.y,
                    obs.w,
                    obs.h
                  )
                ) {
                  seesPlayer = false;
                  break;
                }
              }
            }

            if (seesPlayer) {
              g.alertLevel = Math.min(1, g.alertLevel + dt * 2.5);
              g.targetX = sim.player.x;
              g.targetY = sim.player.y;
              sim.battery = clamp(
                sim.battery - (g.persona.drainRate * 0.42) * dt,
                0,
                100
              );
            } else {
              g.alertLevel = Math.max(0, g.alertLevel - dt * 1.1);
            }

            const tx = g.targetX - g.x;
            const ty = g.targetY - g.y;
            const tDist = Math.hypot(tx, ty);

            if (tDist < 16) {
              g.targetX = clamp(
                60 + Math.random() * (WORLD_WIDTH - 120),
                60,
                WORLD_WIDTH - 60
              );
              g.targetY = clamp(
                60 + Math.random() * (WORLD_HEIGHT - 120),
                60,
                WORLD_HEIGHT - 60
              );
            } else {
              const desiredAngle = Math.atan2(ty, tx);
              let da = desiredAngle - g.angle;
              while (da > Math.PI) da -= Math.PI * 2;
              while (da < -Math.PI) da += Math.PI * 2;
              g.angle += da * Math.min(1, dt * 6);

              const moveSpeed = seesPlayer ? g.persona.speed * 1.18 : g.persona.speed * 0.72;
              const gxNext = clamp(
                g.x + Math.cos(g.angle) * moveSpeed * dt,
                40,
                WORLD_WIDTH - 40
              );
              const gyNext = clamp(
                g.y + Math.sin(g.angle) * moveSpeed * dt,
                40,
                WORLD_HEIGHT - 40
              );

              let hitObs = false;
              for (const obs of sim.obstacles) {
                if (circleRectOverlap(gxNext, gyNext, 18, obs.x, obs.y, obs.w, obs.h)) {
                  hitObs = true;
                  break;
                }
              }

              if (!hitObs) {
                g.x = gxNext;
                g.y = gyNext;
              } else {
                // Pick new patrol point cleanly
                g.targetX = clamp(
                  60 + Math.random() * (WORLD_WIDTH - 120),
                  60,
                  WORLD_WIDTH - 60
                );
                g.targetY = clamp(
                  60 + Math.random() * (WORLD_HEIGHT - 120),
                  60,
                  WORLD_HEIGHT - 60
                );
              }
            }

            // Cornered / Caught!
            if (distToPlayer < sim.player.r + 20 && !inBalcony && !sim.ended) {
              sim.paused = true;
              sfx.playAlert();
              setActiveGuest({ ...g });
              break;
            }
          }

          // Update floating pops
          sim.pops = sim.pops
            .map((p) => ({ ...p, y: p.y - 22 * dt, life: p.life - dt }))
            .filter((p) => p.life > 0);

          if (sim.battery <= 0 && !sim.ended) {
            sim.ended = true;
            onRunEnd({
              mode,
              score: Math.round(sim.score),
              batteryRemaining: 0,
              deflectionsCount: sim.deflectionsCount,
              escaped: false,
              elapsedSeconds: Math.round(sim.elapsed),
              venueTitle,
              aiSource,
            });
          }

          hudSyncAcc += dt;
          if (hudSyncAcc >= 0.1) {
            hudSyncAcc = 0;
            setBattery(Math.round(sim.battery));
            setTimeLeft(
              mode === "endless" ? Math.round(sim.elapsed) : Math.ceil(sim.countdown)
            );
            setScore(Math.round(sim.score));
            setActiveZoneLabel(currentZone);
          }
        }

        // 5. Render smooth rounded 2D world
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

          // Warm linen floor
          ctx.fillStyle = "#FAF6F0";
          ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

          // Soft central woven rug (rounded)
          ctx.fillStyle = "#F0E9DC";
          ctx.beginPath();
          ctx.roundRect(215, 105, 530, 390, 36);
          ctx.fill();

          // Room outer trim
          ctx.strokeStyle = "#E2D8C8";
          ctx.lineWidth = 10;
          ctx.beginPath();
          ctx.roundRect(14, 14, WORLD_WIDTH - 28, WORLD_HEIGHT - 28, 28);
          ctx.stroke();

          // Interactive zones (smooth rounded)
          for (const z of sim.zones) {
            const unlockedExit = z.id === "exit_door" && sim.exitUnlocked;
            ctx.fillStyle = unlockedExit ? "#D8F3DC" : z.color;
            ctx.strokeStyle = unlockedExit ? "#2F855A" : z.borderColor;
            ctx.lineWidth = unlockedExit ? 3 : 2;
            ctx.beginPath();
            ctx.roundRect(z.x, z.y, z.w, z.h, 22);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = "#1E1B18";
            ctx.font = "600 13px system-ui, sans-serif";
            ctx.textAlign = "center";
            ctx.fillText(z.label, z.x + z.w / 2, z.y + z.h / 2 - 4);
            ctx.fillStyle = "#5C544B";
            ctx.font = "500 11px system-ui, sans-serif";
            ctx.fillText(
              z.id === "exit_door"
                ? sim.exitUnlocked
                  ? "OPEN — WALK IN!"
                  : "Unlocks at 0s"
                : z.subtitle,
              z.x + z.w / 2,
              z.y + z.h / 2 + 14
            );
          }

          // Smooth rounded furniture obstacles
          for (const obs of sim.obstacles) {
            ctx.save();
            ctx.shadowColor = "rgba(30, 27, 24, 0.12)";
            ctx.shadowBlur = 14;
            ctx.shadowOffsetY = 6;
            ctx.fillStyle = obs.color;
            ctx.beginPath();
            ctx.roundRect(obs.x, obs.y, obs.w, obs.h, obs.radius);
            ctx.fill();
            ctx.restore();

            // Inner cushion/leaf highlight for smooth depth
            ctx.fillStyle = "rgba(255,255,255,0.28)";
            ctx.beginPath();
            ctx.roundRect(
              obs.x + 8,
              obs.y + 8,
              Math.max(12, obs.w - 16),
              Math.max(12, obs.h - 16),
              Math.max(8, obs.radius - 6)
            );
            ctx.fill();
          }

          // Guest vision cones + smooth circular characters
          for (const g of sim.guests) {
            if (g.stunTimer <= 0) {
              const halfFov = ((g.persona.visionAngleDeg / 2) * Math.PI) / 180;
              ctx.save();
              ctx.beginPath();
              ctx.moveTo(g.x, g.y);
              ctx.arc(
                g.x,
                g.y,
                g.persona.visionRange,
                g.angle - halfFov,
                g.angle + halfFov
              );
              ctx.closePath();
              ctx.fillStyle =
                g.alertLevel > 0.25
                  ? "rgba(217, 78, 52, 0.22)"
                  : "rgba(184, 107, 40, 0.11)";
              ctx.fill();
              ctx.restore();
            }

            const bobY = Math.sin(g.bobPhase) * 2;
            ctx.save();
            ctx.shadowColor = "rgba(30, 27, 24, 0.18)";
            ctx.shadowBlur = 10;
            ctx.shadowOffsetY = 4;
            ctx.fillStyle = g.stunTimer > 0 ? "#A8A29E" : g.persona.accentColor;
            ctx.beginPath();
            ctx.arc(g.x, g.y + bobY, 17, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();

            // Inner face dot indicating facing direction
            ctx.fillStyle = "#FAF6F0";
            ctx.beginPath();
            ctx.arc(
              g.x + Math.cos(g.angle) * 7,
              g.y + bobY + Math.sin(g.angle) * 7,
              4.2,
              0,
              Math.PI * 2
            );
            ctx.fill();

            // Rounded name pill above guest
            ctx.font = "600 11px system-ui, sans-serif";
            const label =
              g.stunTimer > 0
                ? `${g.persona.name} (Distracted)`
                : g.persona.name;
            const tw = ctx.measureText(label).width + 16;
            ctx.fillStyle = "rgba(255, 255, 255, 0.92)";
            ctx.beginPath();
            ctx.roundRect(g.x - tw / 2, g.y - 36 + bobY, tw, 18, 9);
            ctx.fill();
            ctx.fillStyle = "#1E1B18";
            ctx.textAlign = "center";
            ctx.fillText(label, g.x, g.y - 23 + bobY);
          }

          // Player with smooth battery aura ring
          const p = sim.player;
          const auraColor =
            sim.battery > 55
              ? "#2F855A"
              : sim.battery > 25
              ? "#D97706"
              : "#D94E34";

          ctx.strokeStyle = auraColor;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(
            p.x,
            p.y,
            p.r + 6,
            -Math.PI / 2,
            -Math.PI / 2 + (Math.PI * 2 * sim.battery) / 100
          );
          ctx.stroke();

          ctx.save();
          ctx.shadowColor = "rgba(30, 27, 24, 0.22)";
          ctx.shadowBlur = 12;
          ctx.shadowOffsetY = 4;
          ctx.fillStyle = "#1E1B18";
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          // Player eyes / direction
          ctx.fillStyle = "#FAF6F0";
          ctx.beginPath();
          ctx.arc(
            p.x + Math.cos(p.facing) * 7,
            p.y + Math.sin(p.facing) * 7,
            4.5,
            0,
            Math.PI * 2
          );
          ctx.fill();

          if (sim.hasDrink) {
            ctx.fillStyle = "#3A6B8C";
            ctx.beginPath();
            ctx.arc(p.x + 14, p.y - 12, 6, 0, Math.PI * 2);
            ctx.fill();
          }

          // Floating pops
          for (const pop of sim.pops) {
            ctx.save();
            ctx.globalAlpha = clamp(pop.life, 0, 1);
            ctx.fillStyle = pop.color;
            ctx.font = "700 13px system-ui, sans-serif";
            ctx.textAlign = "center";
            ctx.fillText(pop.text, pop.x, pop.y);
            ctx.restore();
          }

          // Chaos Mode brief dim overlay
          if (mode === "chaos" && sim.blackoutTimer > 8.5) {
            ctx.fillStyle = "rgba(30, 27, 24, 0.42)";
            ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
          }

          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [aiSource, loading, mode, onRunEnd, spawnNextEndlessWave, venueTitle]);

  const setTouchMove = (dx: number, dy: number) => {
    if (simRef.current) simRef.current.touchDir = { dx, dy };
  };

  return (
    <div className="w-full max-w-5xl mx-auto flex flex-col gap-3">
      {/* Top HUD Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#FFFDF9] border border-[#E6DEC8] rounded-2xl px-4 py-3 shadow-sm">
        <div className="flex items-center gap-3">
          <button
            onClick={() => {
              const next = !muted;
              sfx.muted = next;
              setMuted(next);
            }}
            title={muted ? "Unmute sound" : "Mute sound"}
            className="p-2 rounded-xl bg-[#F4EFE6] hover:bg-[#EAE2D3] text-[#1E1B18] transition-colors cursor-pointer"
          >
            {muted ? (
              <VolumeX className="w-4 h-4 text-[#8B8175]" />
            ) : (
              <Volume2 className="w-4 h-4 text-[#1E1B18]" />
            )}
          </button>
          <button
            onClick={onExitToMenu}
            className="text-xs font-semibold px-3 py-1.5 rounded-xl bg-[#F2ECE1] hover:bg-[#E7DFD1] text-[#1E1B18] transition-colors cursor-pointer"
          >
            ← Modes
          </button>
          <div>
            <div className="text-sm font-bold text-[#1E1B18] leading-tight">
              {venueTitle}
            </div>
            <div className="text-xs text-[#6B6257]">{twistNote}</div>
          </div>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F4EFE6] text-xs font-semibold text-[#1E1B18]">
            <BatteryCharging className="w-4 h-4 text-[#2F855A]" />
            <span>Battery: {battery}%</span>
          </div>
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F4EFE6] text-xs font-semibold text-[#1E1B18]">
            <Timer className="w-4 h-4 text-[#D94E34]" />
            <span>
              {mode === "endless"
                ? `Wave ${wave} • ${timeLeft}s`
                : exitUnlocked
                ? "EXIT OPEN!"
                : `${timeLeft}s left`}
            </span>
          </div>
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F4EFE6] text-xs font-semibold text-[#1E1B18]">
            <Trophy className="w-4 h-4 text-[#B86B28]" />
            <span>{score}</span>
          </div>
          {hasDrink && (
            <div className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#E1ECF4] text-xs font-semibold text-[#2B5876]">
              <Coffee className="w-3.5 h-3.5" />
              <span>Chai Prop Ready</span>
            </div>
          )}
        </div>
      </div>

      {/* Main Playable Canvas Container */}
      <div className="relative w-full rounded-3xl overflow-hidden border border-[#E2D8C8] bg-[#FAF6F0] shadow-sm">
        {loading ? (
          <div className="h-[460px] flex flex-col items-center justify-center gap-2 text-[#5C544B]">
            <Sparkles className="w-6 h-6 animate-pulse text-[#D94E34]" />
            <p className="text-sm font-medium">
              AI Director is arranging the room & guests...
            </p>
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            className="w-full h-auto block select-none touch-none"
            style={{ aspectRatio: `${WORLD_WIDTH} / ${WORLD_HEIGHT}` }}
          />
        )}

        {/* Active Zone Pill */}
        {activeZoneLabel && !activeGuest && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3.5 py-1.5 rounded-full bg-[#1E1B18]/85 text-[#FAF6F0] text-xs font-medium flex items-center gap-1.5">
            <Wind className="w-3.5 h-3.5 text-[#7FB093]" />
            <span>In {activeZoneLabel}</span>
          </div>
        )}

        {/* Reaction Toast */}
        {toast && !activeGuest && (
          <div
            className={`absolute top-4 left-1/2 -translate-x-1/2 max-w-md px-4 py-2.5 rounded-2xl shadow-md border text-xs ${
              toast.success
                ? "bg-[#EAF6ED] border-[#9FD3AD] text-[#1D4E2B]"
                : "bg-[#FCECE9] border-[#E8A598] text-[#7D2919]"
            }`}
          >
            <div className="font-semibold">{toast.playerLine}</div>
            <div className="opacity-90 mt-0.5">{toast.guestReaction}</div>
          </div>
        )}

        {/* Tactical Deflection Encounter Overlay */}
        {activeGuest && (
          <div className="absolute inset-0 bg-[#1E1B18]/45 flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-[#FFFDF9] border border-[#E2D8C8] rounded-3xl p-5 shadow-xl">
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="w-5 h-5 text-[#D94E34]" />
                  <span className="font-bold text-[#1E1B18]">
                    Cornered by {activeGuest.persona.name}!
                  </span>
                </div>
                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#F2ECE1] text-[#5C544B]">
                  {activeGuest.persona.archetype}
                </span>
              </div>

              <p className="text-sm text-[#3F3933] bg-[#F6F1E7] rounded-2xl p-3 mb-4">
                “{activeGuest.persona.opener}”
              </p>

              <div className="text-xs font-semibold text-[#6B6257] mb-2">
                Pick your escape move (keys 1–4 or tap):
              </div>

              <div className="grid grid-cols-1 gap-2">
                {activeGuest.persona.deflections.map((opt, idx) => (
                  <button
                    key={opt.id}
                    disabled={evaluating}
                    onClick={() => handleDeflect(opt)}
                    className="flex items-center justify-between text-left px-3.5 py-2.5 rounded-xl border border-[#E2D8C8] bg-white hover:bg-[#FAF6F0] hover:border-[#1E1B18] transition-all text-sm font-medium text-[#1E1B18] disabled:opacity-60 cursor-pointer"
                  >
                    <span>
                      <span className="inline-block w-5 text-xs font-bold text-[#8B8175]">
                        {idx + 1}.
                      </span>
                      {opt.label}
                    </span>
                    <span className="text-[10px] uppercase tracking-wide px-2 py-0.5 rounded-full bg-[#F2ECE1] text-[#6B6257]">
                      {opt.tacticType}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Controls & Touch D-Pad Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-2 text-xs text-[#6B6257]">
        <div className="flex items-center gap-3">
          <span>
            Move: <strong className="text-[#1E1B18]">WASD / Arrow Keys</strong>
          </span>
          <span className="flex items-center gap-1">
            <DoorOpen className="w-3.5 h-3.5 text-[#2F855A]" />
            Hide behind sofas/plants, recharge at Balcony/Snacks, grab Chai in Kitchen!
          </span>
        </div>

        {/* Compact Touch D-Pad for mobile/tablet */}
        <div className="flex sm:hidden items-center gap-1.5">
          {[
            { label: "←", dx: -1, dy: 0 },
            { label: "↑", dx: 0, dy: -1 },
            { label: "↓", dx: 0, dy: 1 },
            { label: "→", dx: 1, dy: 0 },
          ].map((btn) => (
            <button
              key={btn.label}
              onPointerDown={() => setTouchMove(btn.dx, btn.dy)}
              onPointerUp={() => setTouchMove(0, 0)}
              onPointerLeave={() => setTouchMove(0, 0)}
              className="w-10 h-10 rounded-xl bg-[#EFE8DA] text-[#1E1B18] font-bold active:bg-[#D9CEBA]"
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
