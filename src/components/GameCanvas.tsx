"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Compass,
  Flame,
  MessageSquareHeart,
  Mic,
  MicOff,
  Radio,
  Sparkles,
  Timer,
  Trophy,
  Volume2,
  VolumeX,
  Wind,
} from "lucide-react";
import type {
  DirectorWorldResponse,
  FomoLure,
  GameMode,
  GroupDilemma,
  HonestChoice,
  RoomObstacle,
  RoomZone,
  UnsaidEvalResponse,
} from "@/lib/game-types";
import {
  buildRoomLayout,
  getDailyDateKey,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from "@/lib/seeded-rng";
import { sfx } from "@/lib/sound";

interface LureEntity {
  data: FomoLure;
  x: number;
  y: number;
  vx: number;
  vy: number;
  pulsePhase: number;
  cooldown: number;
}

interface FloatingPop {
  id: number;
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

interface EchoNote {
  id: string;
  message: string;
  mood: string;
}

export interface RunSummary {
  mode: GameMode;
  score: number;
  batteryRemaining: number; // Clarity remaining
  deflectionsCount: number; // Breakthroughs count
  escaped: boolean;
  elapsedSeconds: number;
  venueTitle: string;
  aiSource: string;
  sharedEcho?: string;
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
  const [worldTitle, setWorldTitle] = useState("Loading World...");
  const [moodNote, setMoodNote] = useState("");
  const [aiSource, setAiSource] = useState("deterministic");

  // HUD
  const [clarity, setClarity] = useState(100);
  const [unsaidWeight, setUnsaidWeight] = useState(70);
  const [score, setScore] = useState(0);
  const [timeElapsed, setTimeElapsed] = useState(0);
  const [breakthroughs, setBreakthroughs] = useState(0);
  const [micUnlocked, setMicUnlocked] = useState(false);
  const [activeZoneLabel, setActiveZoneLabel] = useState<string | null>(null);
  const [dashReady, setDashReady] = useState(true);

  // Multiplayer ambient echoes
  const [echoes, setEchoes] = useState<EchoNote[]>([]);

  // Group Circle Filter Ring Challenge
  const [activeDilemma, setActiveDilemma] = useState<GroupDilemma | null>(null);
  const [selectedChoice, setSelectedChoice] = useState<HonestChoice | null>(null);
  const [ringProgress, setRingProgress] = useState(0); // 0..1 shrinking toward 0.72..0.88 sweet spot
  const [evaluating, setEvaluating] = useState(false);

  // Anonymous Open Mic Modal
  const [showOpenMic, setShowOpenMic] = useState(false);
  const [micText, setMicText] = useState("");
  const [micMood, setMicMood] = useState<"fomo" | "unsaid" | "relief">("unsaid");
  const [listening, setListening] = useState(false);
  const [postingMic, setPostingMic] = useState(false);

  // Reaction Toast
  const [toast, setToast] = useState<{
    title: string;
    body: string;
    positive: boolean;
  } | null>(null);

  const simRef = useRef<{
    player: {
      x: number;
      y: number;
      r: number;
      vx: number;
      vy: number;
      facing: number;
      dashCooldown: number;
      dashTimer: number;
    };
    clarity: number;
    unsaidWeight: number;
    score: number;
    elapsed: number;
    wave: number;
    breakthroughs: number;
    circleCooldown: number;
    micUnlocked: boolean;
    paused: boolean;
    ended: boolean;
    zones: RoomZone[];
    obstacles: RoomObstacle[];
    lures: LureEntity[];
    dilemmas: GroupDilemma[];
    dilemmaIndex: number;
    pops: FloatingPop[];
    keys: Set<string>;
    touchDir: { dx: number; dy: number };
    echoes: EchoNote[];
  } | null>(null);

  const seedKey = mode === "daily" ? getDailyDateKey() : `${mode}-${Date.now()}`;
  const requiredBreakthroughs = mode === "endless" ? 1 : 2;

  // Fetch multiplayer anonymous echoes
  const refreshEchoes = useCallback(async () => {
    try {
      const res = await fetch("/api/unsaid");
      const data = await res.json();
      if (Array.isArray(data.notes)) {
        setEchoes(data.notes);
        if (simRef.current) simRef.current.echoes = data.notes;
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    refreshEchoes();
    const id = setInterval(refreshEchoes, 15000);
    return () => clearInterval(id);
  }, [refreshEchoes]);

  const spawnLures = useCallback(
    (lures: FomoLure[]): LureEntity[] => {
      const anchors = [
        { x: 160, y: 120 },
        { x: 460, y: 95 },
        { x: 640, y: 210 },
        { x: 320, y: 340 },
        { x: 540, y: 470 },
        { x: 760, y: 340 },
      ];
      return lures.map((data, i) => {
        const a = anchors[i % anchors.length];
        const ang = Math.random() * Math.PI * 2;
        return {
          data,
          x: a.x,
          y: a.y,
          vx: Math.cos(ang) * data.speed,
          vy: Math.sin(ang) * data.speed,
          pulsePhase: i * 1.2,
          cooldown: 0,
        };
      });
    },
    []
  );

  // Initialize room & AI Director world
  useEffect(() => {
    let cancelled = false;

    async function init() {
      setLoading(true);
      const { zones, obstacles } = buildRoomLayout(mode, seedKey);

      let world: DirectorWorldResponse;
      try {
        const res = await fetch("/api/director", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "generate_world",
            mode,
            seedKey: customScenario || seedKey,
            wave: 1,
            ...(customScenario ? { customScenario } : {}),
          }),
        });
        world = await res.json();
      } catch {
        const { buildDeterministicWorld } = await import(
          "@/lib/director-fallback"
        );
        world = buildDeterministicWorld(mode, seedKey, 1);
      }

      if (cancelled) return;

      simRef.current = {
        player: {
          x: WORLD_WIDTH / 2,
          y: WORLD_HEIGHT / 2 + 120,
          r: 17,
          vx: 0,
          vy: 0,
          facing: -Math.PI / 2,
          dashCooldown: 0,
          dashTimer: 0,
        },
        clarity: 100,
        unsaidWeight: 70,
        score: 0,
        elapsed: 0,
        wave: 1,
        breakthroughs: 0,
        circleCooldown: 0,
        micUnlocked: false,
        paused: false,
        ended: false,
        zones,
        obstacles,
        lures: spawnLures(world.lures),
        dilemmas: world.dilemmas,
        dilemmaIndex: 0,
        pops: [],
        keys: new Set<string>(),
        touchDir: { dx: 0, dy: 0 },
        echoes,
      };

      setWorldTitle(world.worldTitle);
      setMoodNote(world.moodNote);
      setAiSource(world.source ?? "deterministic");
      setClarity(100);
      setUnsaidWeight(70);
      setScore(0);
      setBreakthroughs(0);
      setMicUnlocked(false);
      setLoading(false);
    }

    init();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, customScenario, seedKey, spawnLures]);

  // Filter Ring animation when a choice is selected
  useEffect(() => {
    if (!activeDilemma || !selectedChoice || evaluating) return;
    setRingProgress(0);
    let raf = 0;
    let start = performance.now();
    const speed = activeDilemma.filterSpeed || 1.4;

    const tick = (now: number) => {
      const elapsedSec = ((now - start) / 1000) * speed;
      const p = (elapsedSec % 1.25) / 1.25; // loops cleanly if they wait
      setRingProgress(p);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [activeDilemma, selectedChoice, evaluating]);

  // Trigger Filter Ring release
  const handleReleaseVoice = useCallback(async () => {
    const sim = simRef.current;
    if (!sim || !activeDilemma || !selectedChoice || evaluating) return;

    setEvaluating(true);
    // Sweet spot is 0.65..0.88 (perfect 0.72..0.83)
    const timingHit: "perfect" | "good" | "missed" =
      ringProgress >= 0.71 && ringProgress <= 0.84
        ? "perfect"
        : ringProgress >= 0.62 && ringProgress <= 0.91
        ? "good"
        : "missed";

    let evalRes: UnsaidEvalResponse;
    try {
      const res = await fetch("/api/director", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "evaluate_breakthrough",
          mode,
          circleName: activeDilemma.circleName,
          pressureLine: activeDilemma.pressureLine,
          chosenLabel: selectedChoice.label,
          chosenTone: selectedChoice.tone,
          timingHit,
        }),
      });
      evalRes = await res.json();
    } catch {
      const { evaluateDeterministicBreakthrough } = await import(
        "@/lib/director-fallback"
      );
      evalRes = evaluateDeterministicBreakthrough({
        chosenTone: selectedChoice.tone,
        timingHit,
      });
    }

    sim.clarity = clamp(sim.clarity + evalRes.clarityDelta, 0, 100);
    sim.unsaidWeight = clamp(sim.unsaidWeight - evalRes.unsaidRelief, 0, 100);

    if (evalRes.brokeThrough) {
      sfx.playDeflectSuccess();
      sim.breakthroughs += 1;
      sim.score += timingHit === "perfect" ? 320 : 210;
      setBreakthroughs(sim.breakthroughs);

      if (sim.breakthroughs >= requiredBreakthroughs && !sim.micUnlocked) {
        sim.micUnlocked = true;
        setMicUnlocked(true);
        sfx.playDoorUnlock();
        sim.pops.push({
          id: Date.now(),
          x: WORLD_WIDTH - 125,
          y: WORLD_HEIGHT - 140,
          text: "Open Mic Unlocked!",
          color: "#2F855A",
          life: 2.5,
        });
      }
    } else {
      sfx.playDeflectFail();
      sim.score += 45;
    }

    sim.dilemmaIndex = (sim.dilemmaIndex + 1) % sim.dilemmas.length;
    sim.circleCooldown = 3.5;

    setToast({
      title:
        timingHit === "perfect"
          ? "Perfect Timing — Voice Heard!"
          : evalRes.brokeThrough
          ? "Broke Through the Filter"
          : "Hesitated — Held It Back",
      body: evalRes.crowdReaction,
      positive: evalRes.brokeThrough,
    });

    setClarity(Math.round(sim.clarity));
    setUnsaidWeight(Math.round(sim.unsaidWeight));
    setScore(Math.round(sim.score));
    setEvaluating(false);
    setSelectedChoice(null);
    setActiveDilemma(null);
    sim.paused = false;
  }, [
    activeDilemma,
    evaluating,
    mode,
    requiredBreakthroughs,
    ringProgress,
    selectedChoice,
  ]);

  // Dash / Resist FOMO burst
  const triggerDash = useCallback(() => {
    const sim = simRef.current;
    if (!sim || sim.paused || sim.ended || sim.player.dashCooldown > 0) return;
    sim.player.dashTimer = 0.22;
    sim.player.dashCooldown = 2.4;
    sim.score += 35;
    setDashReady(false);
    sfx.playChaiGrab();
    sim.pops.push({
      id: Date.now(),
      x: sim.player.x,
      y: sim.player.y - 24,
      text: "Resisted FOMO!",
      color: "#2F855A",
      life: 1.1,
    });
  }, []);

  // Browser Web Speech API for Open Mic voice recording
  const toggleVoiceMic = () => {
    if (typeof window === "undefined") return;
    const SpeechRec =
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: unknown })
        .webkitSpeechRecognition;

    if (!SpeechRec || listening) {
      setListening(false);
      return;
    }

    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const rec = new (SpeechRec as any)();
      rec.lang = "en-US";
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      setListening(true);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      rec.onresult = (event: any) => {
        const transcript = event?.results?.[0]?.[0]?.transcript;
        if (typeof transcript === "string") {
          setMicText((prev) => (prev ? `${prev} ${transcript}` : transcript).slice(0, 140));
        }
        setListening(false);
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      rec.start();
    } catch {
      setListening(false);
    }
  };

  // Submit anonymous note at Open Mic & finish run
  const handlePostOpenMic = async (skipNote: boolean) => {
    const sim = simRef.current;
    if (!sim || postingMic) return;

    let sharedEcho: string | undefined;
    const trimmed = micText.trim();

    if (!skipNote && trimmed.length >= 4) {
      setPostingMic(true);
      try {
        const res = await fetch("/api/unsaid", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: trimmed, mood: micMood }),
        });
        if (res.ok) {
          sharedEcho = trimmed;
          await refreshEchoes();
        }
      } finally {
        setPostingMic(false);
      }
    }

    sfx.playWin();
    sim.ended = true;
    const finalScore = Math.round(
      sim.score + sim.clarity * 12 + sim.breakthroughs * 150 + (sharedEcho ? 250 : 0)
    );

    onRunEnd({
      mode,
      score: finalScore,
      batteryRemaining: Math.round(sim.clarity),
      deflectionsCount: sim.breakthroughs,
      escaped: true,
      elapsedSeconds: Math.round(sim.elapsed),
      venueTitle: worldTitle,
      aiSource,
      sharedEcho,
    });
  };

  // Keyboard bindings
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const sim = simRef.current;
      if (!sim) return;

      if (showOpenMic) return;

      if (activeDilemma && !evaluating) {
        if (!selectedChoice) {
          const idx = ["1", "2", "3"].indexOf(e.key);
          if (idx !== -1 && activeDilemma.choices[idx]) {
            e.preventDefault();
            setSelectedChoice(activeDilemma.choices[idx]);
          }
        } else if (e.code === "Space" || e.key === "Enter") {
          e.preventDefault();
          handleReleaseVoice();
        }
        return;
      }

      if (e.code === "Space" || e.key === "Shift") {
        e.preventDefault();
        triggerDash();
        return;
      }

      const k = e.key.toLowerCase();
      if (
        ["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(
          k
        )
      ) {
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
  }, [
    activeDilemma,
    evaluating,
    handleReleaseVoice,
    selectedChoice,
    showOpenMic,
    triggerDash,
  ]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3400);
    return () => clearTimeout(t);
  }, [toast]);

  // 60 FPS Simulation & Canvas Render Loop
  useEffect(() => {
    if (loading) return;
    let rafId = 0;
    let lastTime = performance.now();
    let hudAcc = 0;

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const sim = simRef.current;
      const canvas = canvasRef.current;

      if (sim && canvas) {
        if (!sim.paused && !sim.ended) {
          sim.elapsed += dt;
          sim.score += dt * (mode === "chaos" ? 26 : 18);
          sim.circleCooldown = Math.max(0, sim.circleCooldown - dt);

          if (sim.player.dashTimer > 0) {
            sim.player.dashTimer = Math.max(0, sim.player.dashTimer - dt);
          }
          if (sim.player.dashCooldown > 0) {
            sim.player.dashCooldown = Math.max(0, sim.player.dashCooldown - dt);
            if (sim.player.dashCooldown === 0) setDashReady(true);
          }

          // 1. Movement + FOMO Gravity Pull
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

          const baseSpeed = sim.player.dashTimer > 0 ? 410 : 225;
          let pullX = 0;
          let pullY = 0;

          // 2. FOMO Lures update & gravity
          for (const l of sim.lures) {
            l.pulsePhase += dt * 3.5;
            l.cooldown = Math.max(0, l.cooldown - dt);

            const nx = l.x + l.vx * dt;
            const ny = l.y + l.vy * dt;
            if (nx < 55 || nx > WORLD_WIDTH - 55) l.vx *= -1;
            if (ny < 55 || ny > WORLD_HEIGHT - 55) l.vy *= -1;
            l.x = clamp(nx, 55, WORLD_WIDTH - 55);
            l.y = clamp(ny, 55, WORLD_HEIGHT - 55);

            const dx = l.x - sim.player.x;
            const dy = l.y - sim.player.y;
            const dist = Math.hypot(dx, dy);

            if (dist < 145 && dist > 1 && sim.player.dashTimer <= 0) {
              const force = ((145 - dist) / 145) * l.data.pullStrength;
              pullX += (dx / dist) * force;
              pullY += (dy / dist) * force;
            }

            if (dist < sim.player.r + 18 && l.cooldown <= 0 && sim.player.dashTimer <= 0) {
              l.cooldown = 1.6;
              sim.clarity = clamp(sim.clarity - 13, 0, 100);
              sfx.playDeflectFail();
              sim.pops.push({
                id: Date.now() + Math.random(),
                x: sim.player.x,
                y: sim.player.y - 24,
                text: `FOMO Trap! -13%`,
                color: "#D94E34",
                life: 1.4,
              });
            }
          }

          sim.player.vx += (ix * baseSpeed + pullX - sim.player.vx) * Math.min(1, dt * 14);
          sim.player.vy += (iy * baseSpeed + pullY - sim.player.vy) * Math.min(1, dt * 14);

          const nextX = clamp(
            sim.player.x + sim.player.vx * dt,
            26 + sim.player.r,
            WORLD_WIDTH - 26 - sim.player.r
          );
          let bx = false;
          for (const obs of sim.obstacles) {
            if (circleRectOverlap(nextX, sim.player.y, sim.player.r, obs.x, obs.y, obs.w, obs.h)) {
              bx = true;
              break;
            }
          }
          if (!bx) sim.player.x = nextX;

          const nextY = clamp(
            sim.player.y + sim.player.vy * dt,
            26 + sim.player.r,
            WORLD_HEIGHT - 26 - sim.player.r
          );
          let by = false;
          for (const obs of sim.obstacles) {
            if (circleRectOverlap(sim.player.x, nextY, sim.player.r, obs.x, obs.y, obs.w, obs.h)) {
              by = true;
              break;
            }
          }
          if (!by) sim.player.y = nextY;

          // 3. Zones Interaction
          let currentZone: string | null = null;
          for (const z of sim.zones) {
            if (pointInZone(sim.player.x, sim.player.y, z)) {
              currentZone = z.label;
              if (z.id === "quiet_rooftop") {
                sim.clarity = clamp(sim.clarity + 10 * dt, 0, 100);
              } else if (z.id === "group_circle" && sim.circleCooldown <= 0) {
                sim.paused = true;
                sfx.playAlert();
                const dil = sim.dilemmas[sim.dilemmaIndex % sim.dilemmas.length];
                setSelectedChoice(null);
                setActiveDilemma(dil);
                break;
              } else if (z.id === "open_mic" && sim.micUnlocked && !sim.ended) {
                sim.paused = true;
                setShowOpenMic(true);
                break;
              }
            }
          }

          if (!currentZone) {
            sim.clarity = clamp(sim.clarity - 1.2 * dt, 0, 100);
          }

          sim.pops = sim.pops
            .map((p) => ({ ...p, y: p.y - 22 * dt, life: p.life - dt }))
            .filter((p) => p.life > 0);

          if (sim.clarity <= 0 && !sim.ended) {
            sim.ended = true;
            onRunEnd({
              mode,
              score: Math.round(sim.score),
              batteryRemaining: 0,
              deflectionsCount: sim.breakthroughs,
              escaped: false,
              elapsedSeconds: Math.round(sim.elapsed),
              venueTitle: worldTitle,
              aiSource,
            });
          }

          hudAcc += dt;
          if (hudAcc >= 0.1) {
            hudAcc = 0;
            setClarity(Math.round(sim.clarity));
            setUnsaidWeight(Math.round(sim.unsaidWeight));
            setScore(Math.round(sim.score));
            setTimeElapsed(Math.round(sim.elapsed));
            setActiveZoneLabel(currentZone);
          }
        }

        // 4. Smooth Rounded Rendering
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

          ctx.fillStyle = "#FAF6F0";
          ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

          // Central plaza rug
          ctx.fillStyle = "#F0E9DC";
          ctx.beginPath();
          ctx.roundRect(215, 105, 530, 390, 36);
          ctx.fill();

          // Outer rounded border
          ctx.strokeStyle = "#E2D8C8";
          ctx.lineWidth = 10;
          ctx.beginPath();
          ctx.roundRect(14, 14, WORLD_WIDTH - 28, WORLD_HEIGHT - 28, 28);
          ctx.stroke();

          // Zones
          for (const z of sim.zones) {
            const isMicOpen = z.id === "open_mic" && sim.micUnlocked;
            ctx.fillStyle = isMicOpen ? "#D8F3DC" : z.color;
            ctx.strokeStyle = isMicOpen ? "#2F855A" : z.borderColor;
            ctx.lineWidth = isMicOpen ? 3 : 2;
            ctx.beginPath();
            ctx.roundRect(z.x, z.y, z.w, z.h, 24);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = "#1E1B18";
            ctx.font = "600 13px system-ui, sans-serif";
            ctx.textAlign = "center";
            ctx.fillText(z.label, z.x + z.w / 2, z.y + z.h / 2 - 4);
            ctx.fillStyle = "#5C544B";
            ctx.font = "500 11px system-ui, sans-serif";
            ctx.fillText(
              z.id === "open_mic"
                ? sim.micUnlocked
                  ? "OPEN — WALK IN!"
                  : `Break ${requiredBreakthroughs - sim.breakthroughs} more filter(s)`
                : z.id === "group_circle" && sim.circleCooldown > 0
                ? `Cooldown ${Math.ceil(sim.circleCooldown)}s`
                : z.subtitle,
              z.x + z.w / 2,
              z.y + z.h / 2 + 14
            );
          }

          // Smooth rounded obstacles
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

            ctx.fillStyle = "rgba(255,255,255,0.26)";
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

          // FOMO Lures + Gravity Pull Aura
          for (const l of sim.lures) {
            const pulse = 1 + Math.sin(l.pulsePhase) * 0.08;
            // Gravity ring
            ctx.save();
            ctx.strokeStyle = "rgba(217, 78, 52, 0.22)";
            ctx.setLineDash([6, 6]);
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(l.x, l.y, 130 * pulse, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();

            // Tether line if pulling player
            const dist = Math.hypot(l.x - sim.player.x, l.y - sim.player.y);
            if (dist < 145) {
              ctx.save();
              ctx.strokeStyle = "rgba(217, 78, 52, 0.45)";
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.moveTo(sim.player.x, sim.player.y);
              ctx.lineTo(l.x, l.y);
              ctx.stroke();
              ctx.restore();
            }

            // Smooth glowing bubble
            ctx.save();
            ctx.shadowColor = "rgba(217, 78, 52, 0.24)";
            ctx.shadowBlur = 12;
            ctx.fillStyle = l.data.accentColor;
            ctx.beginPath();
            ctx.arc(l.x, l.y, 18 * pulse, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();

            // Label pill
            ctx.font = "600 11px system-ui, sans-serif";
            const tw = ctx.measureText(l.data.label).width + 16;
            ctx.fillStyle = "rgba(255,255,255,0.92)";
            ctx.beginPath();
            ctx.roundRect(l.x - tw / 2, l.y - 36, tw, 18, 9);
            ctx.fill();
            ctx.fillStyle = "#1E1B18";
            ctx.textAlign = "center";
            ctx.fillText(l.data.label, l.x, l.y - 23);
          }

          // Player
          const p = sim.player;
          const auraColor =
            sim.clarity > 55
              ? "#2F855A"
              : sim.clarity > 25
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
            -Math.PI / 2 + (Math.PI * 2 * sim.clarity) / 100
          );
          ctx.stroke();

          ctx.save();
          ctx.shadowColor = "rgba(30, 27, 24, 0.24)";
          ctx.shadowBlur = 12;
          ctx.shadowOffsetY = 4;
          ctx.fillStyle = p.dashTimer > 0 ? "#2F855A" : "#1E1B18";
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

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

          for (const pop of sim.pops) {
            ctx.save();
            ctx.globalAlpha = clamp(pop.life, 0, 1);
            ctx.fillStyle = pop.color;
            ctx.font = "700 13px system-ui, sans-serif";
            ctx.textAlign = "center";
            ctx.fillText(pop.text, pop.x, pop.y);
            ctx.restore();
          }

          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [aiSource, loading, mode, onRunEnd, requiredBreakthroughs, worldTitle]);

  const setTouchMove = (dx: number, dy: number) => {
    if (simRef.current) simRef.current.touchDir = { dx, dy };
  };

  return (
    <div className="w-full max-w-5xl mx-auto flex flex-col gap-3">
      {/* Top HUD */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#FFFDF9] border border-[#E6DEC8] rounded-2xl px-4 py-3 shadow-sm">
        <div className="flex items-center gap-3">
          <button
            onClick={onExitToMenu}
            className="text-xs font-semibold px-3 py-1.5 rounded-xl bg-[#F2ECE1] hover:bg-[#E7DFD1] text-[#1E1B18] transition-colors cursor-pointer"
          >
            ← Modes
          </button>
          <div>
            <div className="text-sm font-bold text-[#1E1B18] leading-tight">
              {worldTitle}
            </div>
            <div className="text-xs text-[#6B6257]">{moodNote}</div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F4EFE6] text-xs font-semibold text-[#1E1B18]">
            <Compass className="w-4 h-4 text-[#2F855A]" />
            <span>Clarity: {clarity}%</span>
          </div>
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F4EFE6] text-xs font-semibold text-[#1E1B18]">
            <Flame className="w-4 h-4 text-[#D94E34]" />
            <span>
              Breakthroughs: {breakthroughs}/{requiredBreakthroughs}
            </span>
          </div>
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F4EFE6] text-xs font-semibold text-[#1E1B18]">
            <Timer className="w-4 h-4 text-[#5C7C99]" />
            <span>{timeElapsed}s</span>
          </div>
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F4EFE6] text-xs font-semibold text-[#1E1B18]">
            <Trophy className="w-4 h-4 text-[#B86B28]" />
            <span>{score}</span>
          </div>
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
        </div>
      </div>

      {/* Playable 2D Canvas */}
      <div className="relative w-full rounded-3xl overflow-hidden border border-[#E2D8C8] bg-[#FAF6F0] shadow-sm">
        {loading ? (
          <div className="h-[460px] flex flex-col items-center justify-center gap-2 text-[#5C544B]">
            <Sparkles className="w-6 h-6 animate-pulse text-[#D94E34]" />
            <p className="text-sm font-medium">
              AI Director is shaping the FOMO lures & unspoken moments...
            </p>
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            className="w-full h-auto block select-none touch-none"
            style={{ aspectRatio: `${WORLD_WIDTH} / ${WORLD_HEIGHT}` }}
          />
        )}

        {/* Live Multiplayer Echo Banner inside Quiet Rooftop */}
        {activeZoneLabel === "Quiet Rooftop" && echoes.length > 0 && !activeDilemma && (
          <div className="absolute top-4 right-4 max-w-xs bg-[#FFFDF9]/95 border border-[#7FB093] rounded-2xl p-3 shadow-md">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#2F855A] mb-1">
              <Radio className="w-3.5 h-3.5" />
              <span>Anonymous Echo From Another Player</span>
            </div>
            <p className="text-xs text-[#1E1B18] italic">
              “{echoes[Math.floor(timeElapsed / 4) % echoes.length]?.message}”
            </p>
          </div>
        )}

        {/* Active Zone Pill */}
        {activeZoneLabel && !activeDilemma && !showOpenMic && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3.5 py-1.5 rounded-full bg-[#1E1B18]/85 text-[#FAF6F0] text-xs font-medium flex items-center gap-1.5">
            <Wind className="w-3.5 h-3.5 text-[#7FB093]" />
            <span>
              In {activeZoneLabel} {micUnlocked ? "• Open Mic Ready!" : ""}
            </span>
          </div>
        )}

        {/* Reaction Toast */}
        {toast && !activeDilemma && !showOpenMic && (
          <div
            className={`absolute top-4 left-1/2 -translate-x-1/2 max-w-md px-4 py-2.5 rounded-2xl shadow-md border text-xs ${
              toast.positive
                ? "bg-[#EAF6ED] border-[#9FD3AD] text-[#1D4E2B]"
                : "bg-[#FCECE9] border-[#E8A598] text-[#7D2919]"
            }`}
          >
            <div className="font-semibold">{toast.title}</div>
            <div className="opacity-90 mt-0.5">{toast.body}</div>
          </div>
        )}

        {/* Group Circle: Choose Truth + Filter Ring Timing */}
        {activeDilemma && (
          <div className="absolute inset-0 bg-[#1E1B18]/50 flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-[#FFFDF9] border border-[#E2D8C8] rounded-3xl p-5 shadow-xl">
              <div className="text-xs font-bold uppercase tracking-wide text-[#D94E34] mb-1">
                {activeDilemma.circleName}
              </div>
              <p className="text-sm text-[#3F3933] bg-[#F6F1E7] rounded-2xl p-3 mb-4">
                {activeDilemma.pressureLine}
              </p>

              {!selectedChoice ? (
                <>
                  <div className="text-xs font-semibold text-[#6B6257] mb-2">
                    Pick what you actually want to say (keys 1–3):
                  </div>
                  <div className="grid grid-cols-1 gap-2">
                    {activeDilemma.choices.map((ch, idx) => (
                      <button
                        key={ch.id}
                        onClick={() => setSelectedChoice(ch)}
                        className="flex items-center justify-between text-left px-3.5 py-2.5 rounded-xl border border-[#E2D8C8] bg-white hover:bg-[#FAF6F0] hover:border-[#1E1B18] transition-all text-sm font-medium text-[#1E1B18] cursor-pointer"
                      >
                        <span>
                          <strong className="mr-2 text-xs text-[#8B8175]">
                            {idx + 1}.
                          </strong>
                          “{ch.label}”
                        </span>
                        <span className="text-[10px] uppercase px-2 py-0.5 rounded-full bg-[#F2ECE1] text-[#6B6257]">
                          {ch.tone}
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <div className="flex flex-col items-center gap-4">
                  <div className="text-xs font-semibold text-[#1E1B18] text-center">
                    Break the self-censorship filter! Hit{" "}
                    <kbd className="px-1.5 py-0.5 rounded bg-[#EFE8DA] text-[11px]">
                      Space
                    </kbd>{" "}
                    or tap when the ring enters the green zone:
                  </div>

                  {/* Animated Filter Ring */}
                  <div className="relative w-36 h-36 flex items-center justify-center">
                    <div
                      className="absolute rounded-full border-4 border-[#2F855A]/45 bg-[#DFECE4]/40"
                      style={{ width: 52, height: 52 }}
                    />
                    <div
                      className="absolute rounded-full border-4 border-[#D94E34]"
                      style={{
                        width: Math.max(16, 136 * (1 - ringProgress)),
                        height: Math.max(16, 136 * (1 - ringProgress)),
                      }}
                    />
                    <span className="text-xs font-bold text-[#1E1B18]">
                      SPEAK
                    </span>
                  </div>

                  <button
                    disabled={evaluating}
                    onClick={handleReleaseVoice}
                    className="w-full py-2.5 rounded-xl bg-[#1E1B18] text-[#FAF6F0] text-sm font-semibold hover:bg-[#332E29] disabled:opacity-50 cursor-pointer"
                  >
                    {evaluating ? "Speaking..." : "Speak Now (Space)"}
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Multiplayer Anonymous Open Mic Modal */}
        {showOpenMic && (
          <div className="absolute inset-0 bg-[#1E1B18]/55 flex items-center justify-center p-4">
            <div className="w-full max-w-md bg-[#FFFDF9] border border-[#E2D8C8] rounded-3xl p-6 shadow-xl flex flex-col gap-4">
              <div className="flex items-center gap-2">
                <MessageSquareHeart className="w-5 h-5 text-[#2F855A]" />
                <h3 className="text-lg font-bold text-[#1E1B18]">
                  Anonymous Open Mic
                </h3>
              </div>
              <p className="text-xs text-[#5C544B] leading-relaxed">
                You resisted the FOMO and broke through the filter. Leave one
                anonymous thought you&apos;ve been holding back—it will float in the
                Quiet Rooftop for other players.
              </p>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={micText}
                  onChange={(e) => setMicText(e.target.value)}
                  placeholder="Say or type something unsaid (4–140 chars)..."
                  maxLength={140}
                  className="flex-1 px-3.5 py-2.5 rounded-xl border border-[#DDD4C2] bg-white text-sm text-[#1E1B18] focus:outline-none focus:border-[#1E1B18]"
                />
                <button
                  type="button"
                  onClick={toggleVoiceMic}
                  title="Record with microphone"
                  className={`px-3 rounded-xl border transition-colors cursor-pointer ${
                    listening
                      ? "bg-[#D94E34] text-white border-[#D94E34]"
                      : "bg-[#F2ECE1] text-[#1E1B18] border-[#E2D8C8]"
                  }`}
                >
                  {listening ? (
                    <MicOff className="w-4 h-4" />
                  ) : (
                    <Mic className="w-4 h-4" />
                  )}
                </button>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <span className="text-[#6B6257]">Tag:</span>
                {(["unsaid", "fomo", "relief"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setMicMood(t)}
                    className={`px-2.5 py-1 rounded-full capitalize cursor-pointer ${
                      micMood === t
                        ? "bg-[#1E1B18] text-[#FAF6F0]"
                        : "bg-[#F2ECE1] text-[#5C544B]"
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  disabled={postingMic || micText.trim().length < 4}
                  onClick={() => handlePostOpenMic(false)}
                  className="flex-1 py-2.5 rounded-xl bg-[#2F855A] text-white text-sm font-semibold hover:bg-[#276E4A] disabled:opacity-50 cursor-pointer"
                >
                  {postingMic ? "Sharing..." : "Share Anonymously & Finish"}
                </button>
                <button
                  disabled={postingMic}
                  onClick={() => handlePostOpenMic(true)}
                  className="px-4 py-2.5 rounded-xl bg-[#F2ECE1] text-[#1E1B18] text-sm font-semibold hover:bg-[#E7DFD1] cursor-pointer"
                >
                  Skip
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-2 text-xs text-[#6B6257]">
        <div className="flex items-center gap-3 flex-wrap">
          <span>
            Move: <strong className="text-[#1E1B18]">WASD / Arrows</strong>
          </span>
          <button
            onClick={triggerDash}
            disabled={!dashReady}
            className="px-2.5 py-1 rounded-lg bg-[#EFE8DA] text-[#1E1B18] font-semibold disabled:opacity-50 cursor-pointer"
          >
            {dashReady ? "Resist FOMO Dash (Space)" : "Recharging Dash..."}
          </button>
          <span>Unsaid Weight: {unsaidWeight}%</span>
        </div>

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
              className="w-10 h-10 rounded-xl bg-[#EFE8DA] text-[#1E1B18] font-bold"
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
