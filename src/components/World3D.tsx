"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import {
  Compass,
  Flame,
  MessageSquareHeart,
  Mic,
  MicOff,
  Radio,
  RotateCcw,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
} from "lucide-react";
import type {
  DirectorWorldResponse,
  FomoLure,
  GameMode,
  GroupDilemma,
  HonestChoice,
  UnsaidEvalResponse,
} from "@/lib/game-types";
import { getDailyDateKey } from "@/lib/seeded-rng";
import { sfx } from "@/lib/sound";

interface EchoNote {
  id: string;
  message: string;
  mood: string;
}

interface LeaderboardEntry {
  id: string;
  nickname: string;
  mode: string;
  score: number;
  deflections_count: number;
  escaped: boolean;
}

interface Lure3D {
  data: FomoLure;
  mesh: THREE.Group;
  ring: THREE.Mesh;
  x: number;
  z: number;
  vx: number;
  vz: number;
  cooldown: number;
  phase: number;
}

interface PersonRig {
  group: THREE.Group;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  auraRing?: THREE.Mesh;
}

function createSmoothPersonRig(opts: {
  jacketColor: number;
  hairColor: number;
  skinColor?: number;
  withAura?: boolean;
}): PersonRig {
  const { jacketColor, hairColor, skinColor = 0xf4c7a1, withAura = false } = opts;
  const group = new THREE.Group();

  const jacketMat = new THREE.MeshStandardMaterial({
    color: jacketColor,
    roughness: 0.55,
    metalness: 0.05,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: 0x2d2a32,
    roughness: 0.7,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: skinColor,
    roughness: 0.6,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: hairColor,
    roughness: 0.65,
  });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1e1b18, roughness: 0.3 });

  // Torso (smooth capsule)
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.36, 0.42, 8, 16), jacketMat);
  torso.position.y = 0.85;
  torso.castShadow = true;
  group.add(torso);

  // Head (sphere)
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.33, 20, 20), skinMat);
  head.position.y = 1.56;
  head.castShadow = true;
  group.add(head);

  // Hair cap
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.345, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.56),
    hairMat
  );
  hair.position.y = 1.6;
  hair.rotation.x = -0.15;
  hair.castShadow = true;
  group.add(hair);

  // Eyes (facing +Z local forward)
  const eyeGeo = new THREE.SphereGeometry(0.045, 10, 10);
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.11, 1.56, 0.29);
  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.11, 1.56, 0.29);
  group.add(leftEye, rightEye);

  // Limbs
  const armGeo = new THREE.CapsuleGeometry(0.1, 0.32, 6, 12);
  const leftArm = new THREE.Mesh(armGeo, jacketMat);
  leftArm.position.set(-0.48, 0.86, 0);
  leftArm.castShadow = true;

  const rightArm = new THREE.Mesh(armGeo, jacketMat);
  rightArm.position.set(0.48, 0.86, 0);
  rightArm.castShadow = true;

  const legGeo = new THREE.CapsuleGeometry(0.11, 0.3, 6, 12);
  const leftLeg = new THREE.Mesh(legGeo, pantsMat);
  leftLeg.position.set(-0.16, 0.32, 0);
  leftLeg.castShadow = true;

  const rightLeg = new THREE.Mesh(legGeo, pantsMat);
  rightLeg.position.set(0.16, 0.32, 0);
  rightLeg.castShadow = true;

  group.add(leftArm, rightArm, leftLeg, rightLeg);

  let auraRing: THREE.Mesh | undefined;
  if (withAura) {
    const auraGeo = new THREE.TorusGeometry(0.75, 0.055, 12, 36);
    const auraMat = new THREE.MeshBasicMaterial({ color: 0x2f855a });
    auraRing = new THREE.Mesh(auraGeo, auraMat);
    auraRing.rotation.x = Math.PI / 2;
    auraRing.position.y = 0.06;
    group.add(auraRing);
  }

  return { group, leftArm, rightArm, leftLeg, rightLeg, auraRing };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export default function World3D() {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [mode, setMode] = useState<GameMode>("daily");
  const [customInput, setCustomInput] = useState("");
  const [activeScenario, setActiveScenario] = useState<string | undefined>(undefined);
  const [runId, setRunId] = useState(1);

  const [muted, setMuted] = useState(false);
  const [clarity, setClarity] = useState(100);
  const [score, setScore] = useState(0);
  const [breakthroughs, setBreakthroughs] = useState(0);
  const [micUnlocked, setMicUnlocked] = useState(false);
  const [zoneLabel, setZoneLabel] = useState<string | null>(null);
  const [worldTitle, setWorldTitle] = useState("UNSAID");

  // Overlays (only shown when triggered in-world!)
  const [activeDilemma, setActiveDilemma] = useState<GroupDilemma | null>(null);
  const [selectedChoice, setSelectedChoice] = useState<HonestChoice | null>(null);
  const [ringProgress, setRingProgress] = useState(0);
  const [evaluating, setEvaluating] = useState(false);

  const [showOpenMic, setShowOpenMic] = useState(false);
  const [micText, setMicText] = useState("");
  const [micMood, setMicMood] = useState<"fomo" | "unsaid" | "relief">("unsaid");
  const [listening, setListening] = useState(false);
  const [postingMic, setPostingMic] = useState(false);

  const [showBoardDrawer, setShowBoardDrawer] = useState(false);
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [echoes, setEchoes] = useState<EchoNote[]>([]);
  const [board, setBoard] = useState<LeaderboardEntry[]>([]);

  const [runEnded, setRunEnded] = useState<{
    escaped: boolean;
    score: number;
    clarity: number;
    breakthroughs: number;
    sharedEcho?: string;
  } | null>(null);
  const [nickname, setNickname] = useState("");
  const [scorePosted, setScorePosted] = useState(false);

  const [toast, setToast] = useState<{
    title: string;
    body: string;
    positive: boolean;
  } | null>(null);

  const requiredBreakthroughs = mode === "endless" ? 1 : 2;

  const simRef = useRef<{
    px: number;
    pz: number;
    vx: number;
    vz: number;
    facing: number;
    walkPhase: number;
    dashTimer: number;
    dashCooldown: number;
    clarity: number;
    score: number;
    elapsed: number;
    breakthroughs: number;
    circleCooldown: number;
    micUnlocked: boolean;
    paused: boolean;
    ended: boolean;
    dilemmas: GroupDilemma[];
    dilemmaIndex: number;
    keys: Set<string>;
    touchDir: { dx: number; dz: number };
    lures: Lure3D[];
    obstacles: Array<{ x: number; z: number; r: number }>;
  } | null>(null);

  const refreshSocialData = useCallback(async () => {
    try {
      const [uRes, lRes] = await Promise.all([
        fetch("/api/unsaid"),
        fetch(`/api/leaderboard?mode=${mode}`),
      ]);
      const uData = await uRes.json();
      const lData = await lRes.json();
      if (Array.isArray(uData.notes)) setEchoes(uData.notes);
      if (Array.isArray(lData.entries)) setBoard(lData.entries);
    } catch {
      // ignore
    }
  }, [mode]);

  useEffect(() => {
    refreshSocialData();
  }, [refreshSocialData]);

  // Filter Ring animation
  useEffect(() => {
    if (!activeDilemma || !selectedChoice || evaluating) return;
    setRingProgress(0);
    let raf = 0;
    const start = performance.now();
    const speed = activeDilemma.filterSpeed || 1.4;
    const tick = (now: number) => {
      const p = ((((now - start) / 1000) * speed) % 1.25) / 1.25;
      setRingProgress(p);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [activeDilemma, selectedChoice, evaluating]);

  const handleReleaseVoice = useCallback(async () => {
    const sim = simRef.current;
    if (!sim || !activeDilemma || !selectedChoice || evaluating) return;

    setEvaluating(true);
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
    if (evalRes.brokeThrough) {
      sfx.playDeflectSuccess();
      sim.breakthroughs += 1;
      sim.score += timingHit === "perfect" ? 320 : 210;
      setBreakthroughs(sim.breakthroughs);

      if (sim.breakthroughs >= requiredBreakthroughs && !sim.micUnlocked) {
        sim.micUnlocked = true;
        setMicUnlocked(true);
        sfx.playDoorUnlock();
      }
    } else {
      sfx.playDeflectFail();
      sim.score += 45;
    }

    sim.dilemmaIndex = (sim.dilemmaIndex + 1) % sim.dilemmas.length;
    sim.circleCooldown = 4.0;

    setToast({
      title: evalRes.brokeThrough ? "Filter Broken!" : "Held Back",
      body: evalRes.crowdReaction,
      positive: evalRes.brokeThrough,
    });

    setClarity(Math.round(sim.clarity));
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

  const triggerDash = useCallback(() => {
    const sim = simRef.current;
    if (!sim || sim.paused || sim.ended || sim.dashCooldown > 0) return;
    sim.dashTimer = 0.24;
    sim.dashCooldown = 2.0;
    sim.score += 35;
    sfx.playChaiGrab();
  }, []);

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
          await refreshSocialData();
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
    setShowOpenMic(false);
    setRunEnded({
      escaped: true,
      score: finalScore,
      clarity: Math.round(sim.clarity),
      breakthroughs: sim.breakthroughs,
      sharedEcho,
    });
  };

  // Keyboard bindings
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const sim = simRef.current;
      if (!sim) return;
      if (showOpenMic || showCustomModal || runEnded) return;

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
    runEnded,
    selectedChoice,
    showCustomModal,
    showOpenMic,
    triggerDash,
  ]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  // Main Three.js 3D World Lifecycle
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;

    // 1. Scene, Warm Sunlit Atmosphere, Camera, Renderer
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf4d7b2);
    scene.fog = new THREE.Fog(0xf4d7b2, 26, 52);

    const camera = new THREE.PerspectiveCamera(
      42,
      container.clientWidth / container.clientHeight,
      0.1,
      100
    );
    camera.position.set(0, 14, 15);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    // Warm directional sunlight + hemisphere bounce (Bruno Simon aesthetic)
    const hemi = new THREE.HemisphereLight(0xfff5e4, 0xd8a47f, 0.85);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff4e0, 1.45);
    sun.position.set(14, 22, 12);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 60;
    const d = 18;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    scene.add(sun);

    // 2. Ground Island & Stone Paths
    const ground = new THREE.Mesh(
      new RoundedBoxGeometry(28, 1.2, 22, 4, 0.4),
      new THREE.MeshStandardMaterial({ color: 0xefc393, roughness: 0.88 })
    );
    ground.position.y = -0.6;
    ground.receiveShadow = true;
    scene.add(ground);

    // Center Courtyard Platform
    const plaza = new THREE.Mesh(
      new RoundedBoxGeometry(11, 0.16, 9, 3, 0.08),
      new THREE.MeshStandardMaterial({ color: 0xf7e7ce, roughness: 0.85 })
    );
    plaza.position.y = 0.02;
    plaza.receiveShadow = true;
    scene.add(plaza);

    // 4 Zone Pads (Smooth Rounded Platforms)
    const zoneDefs = [
      { id: "hype_plaza", x: -8.5, z: -6.5, color: 0xf7b2a3 },
      { id: "quiet_rooftop", x: 8.5, z: -6.5, color: 0xaed9be },
      { id: "group_circle", x: -8.5, z: 6.5, color: 0xe6cfab },
      { id: "open_mic", x: 8.5, z: 6.5, color: 0xb8d0e6 },
    ];

    let micPadMesh: THREE.Mesh | null = null;
    let micSpotLight: THREE.PointLight | null = null;

    for (const zd of zoneDefs) {
      const pad = new THREE.Mesh(
        new THREE.CylinderGeometry(3.1, 3.3, 0.22, 32),
        new THREE.MeshStandardMaterial({ color: zd.color, roughness: 0.65 })
      );
      pad.position.set(zd.x, 0.11, zd.z);
      pad.receiveShadow = true;
      scene.add(pad);

      if (zd.id === "open_mic") {
        micPadMesh = pad;
        // 3D Microphone Stand on Stage
        const standBase = new THREE.Mesh(
          new THREE.CylinderGeometry(0.45, 0.5, 0.12, 20),
          new THREE.MeshStandardMaterial({ color: 0x2d2a32, roughness: 0.4 })
        );
        standBase.position.set(zd.x, 0.25, zd.z);
        const pole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.05, 0.05, 1.8, 12),
          new THREE.MeshStandardMaterial({ color: 0x444048, metalness: 0.6, roughness: 0.3 })
        );
        pole.position.set(zd.x, 1.15, zd.z);
        pole.castShadow = true;
        const micHead = new THREE.Mesh(
          new THREE.SphereGeometry(0.16, 16, 16),
          new THREE.MeshStandardMaterial({ color: 0xd94e34, roughness: 0.3, metalness: 0.4 })
        );
        micHead.position.set(zd.x, 2.08, zd.z);
        micSpotLight = new THREE.PointLight(0x2f855a, 0, 9);
        micSpotLight.position.set(zd.x, 3.5, zd.z);
        scene.add(standBase, pole, micHead, micSpotLight);
      }

      if (zd.id === "quiet_rooftop") {
        // Warm lantern post + bench
        const lantern = new THREE.Mesh(
          new THREE.SphereGeometry(0.42, 16, 16),
          new THREE.MeshStandardMaterial({
            color: 0xfff3c4,
            emissive: 0xffd166,
            emissiveIntensity: 0.7,
          })
        );
        lantern.position.set(zd.x + 1.5, 1.8, zd.z - 1.2);
        const post = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.1, 1.8, 12),
          new THREE.MeshStandardMaterial({ color: 0x3b3530 })
        );
        post.position.set(zd.x + 1.5, 0.9, zd.z - 1.2);
        post.castShadow = true;
        scene.add(lantern, post);
      }

      if (zd.id === "group_circle") {
        // 3 Actual 3D NPC People standing around the Group Circle!
        const npcOffsets = [
          { dx: -1.4, dz: -0.9, rot: 0.8, j: 0x9d4b6e, h: 0x2d2420 },
          { dx: 1.4, dz: -0.9, rot: -0.8, j: 0x3a6b8c, h: 0x4a3525 },
          { dx: 0, dz: -1.7, rot: 0, j: 0xb86b28, h: 0x1e1b18 },
        ];
        for (const n of npcOffsets) {
          const npc = createSmoothPersonRig({ jacketColor: n.j, hairColor: n.h });
          npc.group.position.set(zd.x + n.dx, 0.2, zd.z + n.dz);
          npc.group.rotation.y = n.rot;
          scene.add(npc.group);
        }
      }
    }

    // Smooth Rounded Trees & Benches (Obstacles)
    const obstacles: Array<{ x: number; z: number; r: number }> = [];
    const treePositions = [
      { x: -4.2, z: -3.2 },
      { x: 4.2, z: -3.2 },
      { x: -4.2, z: 3.2 },
      { x: 4.2, z: 3.2 },
      { x: 0, z: -7.5 },
      { x: 11.5, z: 0 },
      { x: -11.5, z: 0 },
    ];
    for (const tp of treePositions) {
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.3, 1.1, 14),
        new THREE.MeshStandardMaterial({ color: 0x8b5e3c, roughness: 0.85 })
      );
      trunk.position.set(tp.x, 0.55, tp.z);
      trunk.castShadow = true;

      const crown = new THREE.Mesh(
        new THREE.SphereGeometry(0.95, 20, 20),
        new THREE.MeshStandardMaterial({ color: 0x6ba37c, roughness: 0.7 })
      );
      crown.position.set(tp.x, 1.65, tp.z);
      crown.castShadow = true;
      scene.add(trunk, crown);
      obstacles.push({ x: tp.x, z: tp.z, r: 0.9 });
    }

    // Central Monument / Bench
    const bench = new THREE.Mesh(
      new RoundedBoxGeometry(2.6, 0.65, 1.1, 3, 0.25),
      new THREE.MeshStandardMaterial({ color: 0xd6c3aa, roughness: 0.75 })
    );
    bench.position.set(0, 0.35, 0);
    bench.castShadow = true;
    bench.receiveShadow = true;
    scene.add(bench);
    obstacles.push({ x: 0, z: 0, r: 1.1 });

    // 3. Player 3D Character
    const playerRig = createSmoothPersonRig({
      jacketColor: 0x2c3e50,
      hairColor: 0x1e1b18,
      withAura: true,
    });
    playerRig.group.position.set(0, 0, 3.2);
    scene.add(playerRig.group);

    // 4. Load AI World & Spawn 3D FOMO Spirits
    const seedKey = mode === "daily" ? getDailyDateKey() : `${mode}-${Date.now()}`;
    const lures3D: Lure3D[] = [];

    simRef.current = {
      px: 0,
      pz: 3.2,
      vx: 0,
      vz: 0,
      facing: Math.PI,
      walkPhase: 0,
      dashTimer: 0,
      dashCooldown: 0,
      clarity: 100,
      score: 0,
      elapsed: 0,
      breakthroughs: 0,
      circleCooldown: 0,
      micUnlocked: false,
      paused: false,
      ended: false,
      dilemmas: [],
      dilemmaIndex: 0,
      keys: new Set<string>(),
      touchDir: { dx: 0, dz: 0 },
      lures: lures3D,
      obstacles,
    };

    (async () => {
      let world: DirectorWorldResponse;
      try {
        const res = await fetch("/api/director", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "generate_world",
            mode,
            seedKey: activeScenario || seedKey,
            wave: 1,
            ...(activeScenario ? { customScenario: activeScenario } : {}),
          }),
        });
        world = await res.json();
      } catch {
        const { buildDeterministicWorld } = await import(
          "@/lib/director-fallback"
        );
        world = buildDeterministicWorld(mode, seedKey, 1);
      }

      if (disposed || !simRef.current) return;

      setWorldTitle(world.worldTitle);
      simRef.current.dilemmas = world.dilemmas;

      const lureAnchors = [
        { x: -7, z: -5 },
        { x: 2, z: -5.5 },
        { x: 6.5, z: -1 },
        { x: -5.5, z: 1.5 },
        { x: 3.5, z: 5 },
      ];

      world.lures.forEach((lure, idx) => {
        const g = new THREE.Group();
        const body = new THREE.Mesh(
          new THREE.CapsuleGeometry(0.38, 0.35, 8, 16),
          new THREE.MeshStandardMaterial({
            color: lure.accentColor,
            roughness: 0.35,
            emissive: lure.accentColor,
            emissiveIntensity: 0.25,
          })
        );
        body.position.y = 0.75;
        body.castShadow = true;

        const eyeGeo = new THREE.SphereGeometry(0.06, 10, 10);
        const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        const e1 = new THREE.Mesh(eyeGeo, eyeMat);
        e1.position.set(-0.13, 0.9, 0.34);
        const e2 = new THREE.Mesh(eyeGeo, eyeMat);
        e2.position.set(0.13, 0.9, 0.34);

        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(2.6, 0.04, 8, 40),
          new THREE.MeshBasicMaterial({
            color: lure.accentColor,
            transparent: true,
            opacity: 0.38,
          })
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 0.05;

        g.add(body, e1, e2, ring);
        const anchor = lureAnchors[idx % lureAnchors.length];
        g.position.set(anchor.x, 0, anchor.z);
        scene.add(g);

        const ang = Math.random() * Math.PI * 2;
        const spd = (lure.speed / 36);
        lures3D.push({
          data: lure,
          mesh: g,
          ring,
          x: anchor.x,
          z: anchor.z,
          vx: Math.cos(ang) * spd,
          vz: Math.sin(ang) * spd,
          cooldown: 0,
          phase: idx * 1.3,
        });
      });
    })();

    // Resize listener
    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener("resize", onResize);

    // 5. 60 FPS Simulation & Render Loop
    let lastTime = performance.now();
    let hudAcc = 0;

    const animate = (now: number) => {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);

      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const sim = simRef.current;
      if (sim && !sim.paused && !sim.ended) {
        sim.elapsed += dt;
        sim.score += dt * (mode === "chaos" ? 26 : 18);
        sim.circleCooldown = Math.max(0, sim.circleCooldown - dt);
        sim.dashTimer = Math.max(0, sim.dashTimer - dt);
        sim.dashCooldown = Math.max(0, sim.dashCooldown - dt);

        let ix = sim.touchDir.dx;
        let iz = sim.touchDir.dz;
        if (sim.keys.has("w") || sim.keys.has("arrowup")) iz -= 1;
        if (sim.keys.has("s") || sim.keys.has("arrowdown")) iz += 1;
        if (sim.keys.has("a") || sim.keys.has("arrowleft")) ix -= 1;
        if (sim.keys.has("d") || sim.keys.has("arrowright")) ix += 1;

        const mag = Math.hypot(ix, iz);
        if (mag > 0) {
          ix /= mag;
          iz /= mag;
          sim.facing = Math.atan2(ix, iz);
        }

        // FOMO Spirit Gravity Pull
        let pullX = 0;
        let pullZ = 0;
        for (const l of sim.lures) {
          l.phase += dt * 3;
          l.cooldown = Math.max(0, l.cooldown - dt);

          l.x += l.vx * dt;
          l.z += l.vz * dt;
          if (l.x < -12 || l.x > 12) l.vx *= -1;
          if (l.z < -9 || l.z > 9) l.vz *= -1;
          l.x = clamp(l.x, -12, 12);
          l.z = clamp(l.z, -9, 9);

          l.mesh.position.set(l.x, Math.sin(l.phase) * 0.14, l.z);
          const s = 1 + Math.sin(l.phase) * 0.06;
          l.ring.scale.set(s, s, 1);

          const dx = l.x - sim.px;
          const dz = l.z - sim.pz;
          const dist = Math.hypot(dx, dz);

          if (dist < 3.6 && dist > 0.1 && sim.dashTimer <= 0) {
            const force = ((3.6 - dist) / 3.6) * (l.data.pullStrength / 32);
            pullX += (dx / dist) * force;
            pullZ += (dz / dist) * force;
          }

          if (dist < 1.05 && l.cooldown <= 0 && sim.dashTimer <= 0) {
            l.cooldown = 1.6;
            sim.clarity = clamp(sim.clarity - 13, 0, 100);
            sfx.playDeflectFail();
          }
        }

        const speed = sim.dashTimer > 0 ? 11.5 : 5.8;
        sim.vx += (ix * speed + pullX - sim.vx) * Math.min(1, dt * 12);
        sim.vz += (iz * speed + pullZ - sim.vz) * Math.min(1, dt * 12);

        let nx = clamp(sim.px + sim.vx * dt, -12.6, 12.6);
        let nz = clamp(sim.pz + sim.vz * dt, -9.6, 9.6);

        for (const obs of sim.obstacles) {
          const dx = nx - obs.x;
          const dz = nz - obs.z;
          const dist = Math.hypot(dx, dz);
          const minD = obs.r + 0.45;
          if (dist < minD && dist > 0.001) {
            nx = obs.x + (dx / dist) * minD;
            nz = obs.z + (dz / dist) * minD;
          }
        }
        sim.px = nx;
        sim.pz = nz;

        // Animate 3D Person Rig
        const moveSpd = Math.hypot(sim.vx, sim.vz);
        const isMoving = moveSpd > 0.5;
        if (isMoving) sim.walkPhase += dt * moveSpd * 1.8;

        playerRig.group.position.set(sim.px, 0, sim.pz);
        playerRig.group.rotation.y = sim.facing;

        const swing = isMoving ? Math.sin(sim.walkPhase) * 0.65 : 0;
        playerRig.leftArm.rotation.x = swing;
        playerRig.rightArm.rotation.x = -swing;
        playerRig.leftLeg.rotation.x = -swing;
        playerRig.rightLeg.rotation.x = swing;

        if (playerRig.auraRing) {
          const mat = playerRig.auraRing.material as THREE.MeshBasicMaterial;
          mat.color.setHex(
            sim.clarity > 55 ? 0x2f855a : sim.clarity > 25 ? 0xd97706 : 0xd94e34
          );
        }

        // Zone Checks
        let curZone: string | null = null;
        if (Math.hypot(sim.px - -8.5, sim.pz - -6.5) < 3.2) {
          curZone = "Hype Plaza";
        } else if (Math.hypot(sim.px - 8.5, sim.pz - -6.5) < 3.2) {
          curZone = "Quiet Rooftop";
          sim.clarity = clamp(sim.clarity + 10 * dt, 0, 100);
        } else if (Math.hypot(sim.px - -8.5, sim.pz - 6.5) < 3.2) {
          curZone = "Group Circle";
          if (sim.circleCooldown <= 0 && sim.dilemmas.length > 0) {
            sim.paused = true;
            sfx.playAlert();
            const dil = sim.dilemmas[sim.dilemmaIndex % sim.dilemmas.length];
            setSelectedChoice(null);
            setActiveDilemma(dil);
          }
        } else if (Math.hypot(sim.px - 8.5, sim.pz - 6.5) < 3.2) {
          curZone = "Anonymous Open Mic";
          if (sim.micUnlocked) {
            sim.paused = true;
            setShowOpenMic(true);
          }
        }

        if (micPadMesh && micSpotLight) {
          const mat = micPadMesh.material as THREE.MeshStandardMaterial;
          mat.color.setHex(sim.micUnlocked ? 0x95d5b2 : 0xb8d0e6);
          micSpotLight.intensity = sim.micUnlocked ? 2.5 : 0;
        }

        if (!curZone) {
          sim.clarity = clamp(sim.clarity - 1.0 * dt, 0, 100);
        }

        if (sim.clarity <= 0) {
          sim.ended = true;
          setRunEnded({
            escaped: false,
            score: Math.round(sim.score),
            clarity: 0,
            breakthroughs: sim.breakthroughs,
          });
        }

        // Smooth Bruno-Simon-style follow camera
        const targetCamX = sim.px * 0.65;
        const targetCamZ = sim.pz * 0.65 + 14.5;
        camera.position.x += (targetCamX - camera.position.x) * Math.min(1, dt * 5);
        camera.position.z += (targetCamZ - camera.position.z) * Math.min(1, dt * 5);
        camera.lookAt(sim.px * 0.5, 0.5, sim.pz * 0.5);

        hudAcc += dt;
        if (hudAcc >= 0.1) {
          hudAcc = 0;
          setClarity(Math.round(sim.clarity));
          setScore(Math.round(sim.score));
          setZoneLabel(curZone);
        }
      }

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
      renderer.dispose();
    };
  }, [mode, activeScenario, runId]);

  const restartRun = (newMode: GameMode, scenario?: string) => {
    setRunEnded(null);
    setScorePosted(false);
    setActiveDilemma(null);
    setShowOpenMic(false);
    setBreakthroughs(0);
    setMicUnlocked(false);
    setClarity(100);
    setScore(0);
    setActiveScenario(scenario);
    setMode(newMode);
    setRunId((r) => r + 1);
  };

  const handleSubmitScore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!runEnded || scorePosted || nickname.trim().length < 2) return;
    const res = await fetch("/api/leaderboard", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nickname: nickname.trim(),
        mode,
        score: runEnded.score,
        batteryRemaining: runEnded.clarity,
        deflectionsCount: runEnded.breakthroughs,
        escaped: runEnded.escaped,
      }),
    });
    if (res.ok) {
      setScorePosted(true);
      refreshSocialData();
    }
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden select-none bg-[#F4D7B2]">
      {/* Fullscreen 3D World Canvas */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Minimal Floating Top-Left Brand + Mode Switcher */}
      <div className="absolute top-4 left-4 z-20 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-[#1E1B18]/85 text-[#FAF6F0] backdrop-blur-sm shadow-md">
          <Compass className="w-4 h-4 text-[#7FB093]" />
          <span className="text-xs font-bold tracking-tight">{worldTitle}</span>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-2xl bg-[#FFFDF9]/85 backdrop-blur-sm border border-[#E2D8C8] shadow-sm">
          {(["daily", "endless", "chaos"] as GameMode[]).map((m) => (
            <button
              key={m}
              onClick={() => restartRun(m)}
              className={`px-2.5 py-1 rounded-xl text-xs font-semibold capitalize transition-colors cursor-pointer ${
                mode === m && !activeScenario
                  ? "bg-[#1E1B18] text-[#FAF6F0]"
                  : "text-[#4A433B] hover:text-[#1E1B18]"
              }`}
            >
              {m}
            </button>
          ))}
          <button
            onClick={() => setShowCustomModal(true)}
            className={`px-2.5 py-1 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
              mode === "custom"
                ? "bg-[#D94E34] text-white"
                : "text-[#D94E34] hover:bg-[#FCE8E3]"
            }`}
          >
            + Custom
          </button>
        </div>
      </div>

      {/* Minimal Floating Top-Right Stats + Wall/Mute */}
      <div className="absolute top-4 right-4 z-20 flex items-center gap-2 flex-wrap">
        <div className="px-3 py-2 rounded-2xl bg-[#FFFDF9]/88 backdrop-blur-sm border border-[#E2D8C8] text-xs font-bold text-[#1E1B18] flex items-center gap-1.5 shadow-sm">
          <Compass className="w-3.5 h-3.5 text-[#2F855A]" />
          <span>{clarity}%</span>
        </div>
        <div className="px-3 py-2 rounded-2xl bg-[#FFFDF9]/88 backdrop-blur-sm border border-[#E2D8C8] text-xs font-bold text-[#1E1B18] flex items-center gap-1.5 shadow-sm">
          <Flame className="w-3.5 h-3.5 text-[#D94E34]" />
          <span>
            {breakthroughs}/{requiredBreakthroughs}
          </span>
        </div>
        <div className="px-3 py-2 rounded-2xl bg-[#FFFDF9]/88 backdrop-blur-sm border border-[#E2D8C8] text-xs font-bold text-[#1E1B18] flex items-center gap-1.5 shadow-sm">
          <Trophy className="w-3.5 h-3.5 text-[#B86B28]" />
          <span>{score}</span>
        </div>
        <button
          onClick={() => setShowBoardDrawer((v) => !v)}
          className="px-3 py-2 rounded-2xl bg-[#FFFDF9]/88 backdrop-blur-sm border border-[#E2D8C8] text-xs font-semibold text-[#1E1B18] flex items-center gap-1.5 shadow-sm cursor-pointer hover:bg-white"
        >
          <MessageSquareHeart className="w-3.5 h-3.5 text-[#2F855A]" />
          <span className="hidden sm:inline">Open Mic Wall</span>
        </button>
        <button
          onClick={() => {
            const next = !muted;
            sfx.muted = next;
            setMuted(next);
          }}
          className="p-2 rounded-2xl bg-[#FFFDF9]/88 backdrop-blur-sm border border-[#E2D8C8] text-[#1E1B18] shadow-sm cursor-pointer"
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
      </div>

      {/* Bottom Floating Controls Hint */}
      <div className="absolute bottom-4 left-4 z-20 flex items-center gap-2">
        <div className="px-3.5 py-2 rounded-2xl bg-[#1E1B18]/80 text-[#FAF6F0] text-xs font-medium backdrop-blur-sm">
          Move: <strong>WASD / Arrows</strong> • Resist FOMO:{" "}
          <strong>Space</strong>
          {zoneLabel ? ` • In ${zoneLabel}` : ""}
          {micUnlocked ? " • Open Mic Stage Unlocked!" : ""}
        </div>
      </div>

      {/* Live Echo Toast when inside Quiet Rooftop */}
      {zoneLabel === "Quiet Rooftop" && echoes.length > 0 && !activeDilemma && (
        <div className="absolute bottom-16 right-4 z-20 max-w-xs bg-[#FFFDF9]/95 border border-[#7FB093] rounded-2xl p-3.5 shadow-lg">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#2F855A] mb-1">
            <Radio className="w-3.5 h-3.5" />
            <span>Anonymous Echo</span>
          </div>
          <p className="text-xs text-[#1E1B18] italic">
            “{echoes[Math.floor(score / 40) % echoes.length]?.message}”
          </p>
        </div>
      )}

      {/* Reaction Toast */}
      {toast && !activeDilemma && (
        <div
          className={`absolute top-16 left-1/2 -translate-x-1/2 z-30 max-w-md px-4 py-2.5 rounded-2xl shadow-lg border text-xs ${
            toast.positive
              ? "bg-[#EAF6ED] border-[#9FD3AD] text-[#1D4E2B]"
              : "bg-[#FCECE9] border-[#E8A598] text-[#7D2919]"
          }`}
        >
          <div className="font-bold">{toast.title}</div>
          <div>{toast.body}</div>
        </div>
      )}

      {/* Group Circle Filter Ring Modal */}
      {activeDilemma && (
        <div className="absolute inset-0 z-30 bg-[#1E1B18]/45 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#FFFDF9] border border-[#E2D8C8] rounded-3xl p-5 shadow-2xl">
            <div className="text-xs font-bold uppercase tracking-wide text-[#D94E34] mb-1">
              {activeDilemma.circleName}
            </div>
            <p className="text-sm text-[#3F3933] bg-[#F6F1E7] rounded-2xl p-3 mb-4">
              {activeDilemma.pressureLine}
            </p>
            {!selectedChoice ? (
              <div className="grid grid-cols-1 gap-2">
                {activeDilemma.choices.map((ch, idx) => (
                  <button
                    key={ch.id}
                    onClick={() => setSelectedChoice(ch)}
                    className="flex items-center justify-between text-left px-3.5 py-2.5 rounded-xl border border-[#E2D8C8] bg-white hover:bg-[#FAF6F0] hover:border-[#1E1B18] text-sm font-medium text-[#1E1B18] cursor-pointer"
                  >
                    <span>
                      <strong className="mr-2 text-xs text-[#8B8175]">{idx + 1}.</strong>
                      “{ch.label}”
                    </span>
                    <span className="text-[10px] uppercase px-2 py-0.5 rounded-full bg-[#F2ECE1] text-[#6B6257]">
                      {ch.tone}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center gap-4">
                <div className="text-xs font-semibold text-[#1E1B18] text-center">
                  Hit <strong>Space</strong> or tap when the ring hits green:
                </div>
                <div className="relative w-32 h-32 flex items-center justify-center">
                  <div
                    className="absolute rounded-full border-4 border-[#2F855A]/45 bg-[#DFECE4]/40"
                    style={{ width: 48, height: 48 }}
                  />
                  <div
                    className="absolute rounded-full border-4 border-[#D94E34]"
                    style={{
                      width: Math.max(14, 124 * (1 - ringProgress)),
                      height: Math.max(14, 124 * (1 - ringProgress)),
                    }}
                  />
                  <span className="text-xs font-bold text-[#1E1B18]">SPEAK</span>
                </div>
                <button
                  disabled={evaluating}
                  onClick={handleReleaseVoice}
                  className="w-full py-2.5 rounded-xl bg-[#1E1B18] text-[#FAF6F0] text-sm font-semibold cursor-pointer"
                >
                  {evaluating ? "Speaking..." : "Speak Now (Space)"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Anonymous Open Mic Modal */}
      {showOpenMic && (
        <div className="absolute inset-0 z-30 bg-[#1E1B18]/55 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#FFFDF9] border border-[#E2D8C8] rounded-3xl p-6 shadow-2xl flex flex-col gap-4">
            <div className="flex items-center gap-2">
              <MessageSquareHeart className="w-5 h-5 text-[#2F855A]" />
              <h3 className="text-lg font-bold text-[#1E1B18]">
                Anonymous Open Mic
              </h3>
            </div>
            <p className="text-xs text-[#5C544B]">
              Speak or type one honest thought you&apos;ve been holding back. It floats
              anonymously in the Quiet Rooftop for everyone else.
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={micText}
                onChange={(e) => setMicText(e.target.value)}
                placeholder="Say or type something unsaid..."
                maxLength={140}
                className="flex-1 px-3.5 py-2.5 rounded-xl border border-[#DDD4C2] bg-white text-sm text-[#1E1B18]"
              />
              <button
                type="button"
                onClick={toggleVoiceMic}
                className={`px-3 rounded-xl border cursor-pointer ${
                  listening
                    ? "bg-[#D94E34] text-white border-[#D94E34]"
                    : "bg-[#F2ECE1] text-[#1E1B18] border-[#E2D8C8]"
                }`}
              >
                {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
            </div>
            <div className="flex items-center gap-2 text-xs">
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
            <div className="flex gap-2">
              <button
                disabled={postingMic || micText.trim().length < 4}
                onClick={() => handlePostOpenMic(false)}
                className="flex-1 py-2.5 rounded-xl bg-[#2F855A] text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
              >
                {postingMic ? "Sharing..." : "Share Anonymously"}
              </button>
              <button
                onClick={() => handlePostOpenMic(true)}
                className="px-4 py-2.5 rounded-xl bg-[#F2ECE1] text-[#1E1B18] text-sm font-semibold cursor-pointer"
              >
                Skip
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Scenario Modal */}
      {showCustomModal && (
        <div className="absolute inset-0 z-30 bg-[#1E1B18]/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (customInput.trim().length >= 2) {
                setShowCustomModal(false);
                restartRun("custom", customInput.trim());
              }
            }}
            className="w-full max-w-md bg-[#FFFDF9] border border-[#E2D8C8] rounded-3xl p-6 shadow-2xl flex flex-col gap-3"
          >
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#D94E34]" />
              <h3 className="text-base font-bold text-[#1E1B18]">
                Your Real Situation
              </h3>
            </div>
            <input
              type="text"
              value={customInput}
              onChange={(e) => setCustomInput(e.target.value)}
              placeholder="e.g. Saying no to friends before exams..."
              maxLength={80}
              autoFocus
              className="px-4 py-2.5 rounded-xl border border-[#DDD4C2] bg-white text-sm text-[#1E1B18]"
            />
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setShowCustomModal(false)}
                className="px-4 py-2 rounded-xl bg-[#F2ECE1] text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#D94E34] text-white text-xs font-semibold cursor-pointer"
              >
                Spawn World
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Multiplayer Wall & Leaderboard Drawer */}
      {showBoardDrawer && (
        <div className="absolute top-16 right-4 z-30 w-80 max-h-[75vh] overflow-y-auto bg-[#FFFDF9]/95 backdrop-blur-md border border-[#E2D8C8] rounded-3xl p-4 shadow-2xl flex flex-col gap-4">
          <div>
            <div className="text-xs font-bold text-[#2F855A] mb-2">
              Multiplayer Open Mic Wall
            </div>
            <div className="flex flex-col gap-2">
              {echoes.slice(0, 5).map((n) => (
                <div key={n.id} className="rounded-xl bg-[#F6F1E7] p-2.5 text-xs text-[#1E1B18]">
                  “{n.message}”
                </div>
              ))}
            </div>
          </div>
          <div>
            <div className="text-xs font-bold text-[#B86B28] mb-2">
              Top Scores ({mode})
            </div>
            {board.length === 0 ? (
              <div className="text-xs text-[#6B6257]">No scores yet.</div>
            ) : (
              board.slice(0, 5).map((b, i) => (
                <div key={b.id} className="flex justify-between text-xs py-1">
                  <span>
                    #{i + 1} {b.nickname}
                  </span>
                  <span className="font-mono font-bold">{b.score}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* End of Run Modal */}
      {runEnded && (
        <div className="absolute inset-0 z-30 bg-[#1E1B18]/55 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#FFFDF9] border border-[#E2D8C8] rounded-3xl p-6 shadow-2xl flex flex-col gap-4">
            <h2 className="text-xl font-bold text-[#1E1B18]">
              {runEnded.escaped ? "Reached Open Mic!" : "Overwhelmed by FOMO"}
            </h2>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="bg-[#F6F1E7] rounded-xl p-2.5">
                <div className="text-[11px] text-[#6B6257]">Score</div>
                <div className="text-lg font-bold">{runEnded.score}</div>
              </div>
              <div className="bg-[#F6F1E7] rounded-xl p-2.5">
                <div className="text-[11px] text-[#6B6257]">Clarity</div>
                <div className="text-lg font-bold text-[#2F855A]">
                  {runEnded.clarity}%
                </div>
              </div>
              <div className="bg-[#F6F1E7] rounded-xl p-2.5">
                <div className="text-[11px] text-[#6B6257]">Filters</div>
                <div className="text-lg font-bold text-[#D94E34]">
                  {runEnded.breakthroughs}
                </div>
              </div>
            </div>
            {!scorePosted ? (
              <form onSubmit={handleSubmitScore} className="flex gap-2">
                <input
                  type="text"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder="Nickname..."
                  maxLength={20}
                  className="flex-1 px-3 py-2 rounded-xl border border-[#DDD4C2] text-sm"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#2F855A] text-white text-sm font-semibold cursor-pointer"
                >
                  Post
                </button>
              </form>
            ) : (
              <div className="text-xs font-semibold text-[#2F855A]">
                Score saved!
              </div>
            )}
            <button
              onClick={() => restartRun(mode, activeScenario)}
              className="w-full py-2.5 rounded-xl bg-[#1E1B18] text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Play Again
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
