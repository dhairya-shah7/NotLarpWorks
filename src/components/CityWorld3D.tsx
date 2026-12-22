"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  ExternalLink,
  Flame,
  Plus,
  Radar,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Timer,
  Trophy,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import type { InspectReport } from "@/lib/inspect-types";
import { sfx } from "@/lib/sound";

type PlayMode = "arcade" | "judge";

interface TargetBuildingDef {
  id: string;
  label: string;
  claim?: string;
  isMockLarp?: boolean;
  repoUrl?: string;
  liveUrl?: string;
  x: number;
  z: number;
}

interface BuildingRuntime {
  def: TargetBuildingDef;
  group: THREE.Group;
  padMesh: THREE.Mesh;
  beaconMesh: THREE.Mesh;
  windowMat: THREE.MeshStandardMaterial;
  facadeGroup: THREE.Group;
  status: "unscanned" | "scanning" | "REAL" | "SUSPICIOUS" | "LARP";
  report?: InspectReport;
  collapseAnim: number;
}

interface PhysicsProp {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  rz: number;
  halfH: number;
  radius: number;
}

interface RampDef {
  x: number;
  z: number;
  rotY: number;
  w: number;
  l: number;
  h: number;
}

interface TrafficCar {
  mesh: THREE.Group;
  t: number;
  speed: number;
  laneRadius: number;
}

interface LeaderboardEntry {
  id: string;
  nickname: string;
  score: number;
  deflections_count: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

const ARCADE_TARGETS: TargetBuildingDef[] = [
  {
    id: "a1",
    label: "100x AGI Wrapper",
    claim: "Autonomous AGI with 0 lines of backend",
    isMockLarp: true,
    x: -22,
    z: -22,
  },
  {
    id: "a2",
    label: "NotLarpWorks",
    claim: "Live Three.js + SSRF-safe GitHub repo",
    isMockLarp: false,
    repoUrl: "https://github.com/dhairya-shah7/NotLarpWorks",
    x: 22,
    z: -22,
  },
  {
    id: "a3",
    label: "PitchDeckOS",
    claim: "42 Canva slides, 0 commits",
    isMockLarp: true,
    x: -22,
    z: 22,
  },
  {
    id: "a4",
    label: "Three.js Core",
    claim: "Open-source WebGL/WebGPU engine",
    isMockLarp: false,
    x: 22,
    z: 22,
  },
  {
    id: "a5",
    label: "FakeStream AI",
    claim: "setTimeout() pretending to stream",
    isMockLarp: true,
    x: -50,
    z: -22,
  },
  {
    id: "a6",
    label: "Vercel Next.js",
    claim: "Production React framework",
    isMockLarp: false,
    x: 50,
    z: -22,
  },
  {
    id: "a7",
    label: "CryptoTodo 9000",
    claim: "Hardcoded JSON masquerading as AI",
    isMockLarp: true,
    x: -50,
    z: 22,
  },
  {
    id: "a8",
    label: "Supabase Cloud",
    claim: "Real Postgres + Auth + RLS",
    isMockLarp: false,
    x: 50,
    z: 22,
  },
];

const JUDGE_TARGETS: TargetBuildingDef[] = [
  {
    id: "j1",
    label: "NotLarpWorks (Live)",
    repoUrl: "https://github.com/dhairya-shah7/NotLarpWorks",
    x: -22,
    z: -22,
  },
  {
    id: "j2",
    label: "Three.js Engine",
    repoUrl: "https://github.com/mrdoob/three.js",
    liveUrl: "https://threejs.org",
    x: 22,
    z: -22,
  },
  {
    id: "j3",
    label: "Vercel Next.js",
    repoUrl: "https://github.com/vercel/next.js",
    liveUrl: "https://nextjs.org",
    x: -22,
    z: 22,
  },
  {
    id: "j4",
    label: "Suspect Vaporware",
    repoUrl: "https://github.com/dhairya-shah7/nonexistent-vaporware-999",
    liveUrl: "https://httpstat.us/500",
    x: 22,
    z: 22,
  },
];

function createCityRoadTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext("2d")!;

  // Sunlit sand-terracotta district base
  ctx.fillStyle = "#E6BF8D";
  ctx.fillRect(0, 0, 1024, 1024);

  // Park grass patches in outer blocks
  ctx.fillStyle = "#C9D8A8";
  const parks = [
    [60, 60, 180, 180],
    [784, 60, 180, 180],
    [60, 784, 180, 180],
    [784, 784, 180, 180],
  ];
  for (const [px, py, pw, ph] of parks) {
    ctx.beginPath();
    ctx.roundRect(px, py, pw, ph, 28);
    ctx.fill();
  }

  // Asphalt avenue grid (center cross + outer ring)
  ctx.fillStyle = "#3A3B40";
  // Main NS & EW avenues
  ctx.fillRect(462, 0, 100, 1024);
  ctx.fillRect(0, 462, 1024, 100);
  // Secondary avenues
  ctx.fillRect(260, 120, 64, 784);
  ctx.fillRect(700, 120, 64, 784);
  ctx.fillRect(120, 260, 784, 64);
  ctx.fillRect(120, 700, 784, 64);

  // Curbs
  ctx.strokeStyle = "#D8C9B4";
  ctx.lineWidth = 6;
  ctx.strokeRect(120, 120, 784, 784);

  // Dashed lane stripes on main avenues
  ctx.fillStyle = "#F5E6C4";
  for (let i = 16; i < 1024; i += 44) {
    if (i > 450 && i < 574) continue;
    ctx.fillRect(509, i, 6, 22);
    ctx.fillRect(i, 509, 22, 6);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createSignTexture(title: string, subtitle: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext("2d")!;

  ctx.fillStyle = "#1E1B18";
  ctx.beginPath();
  ctx.roundRect(8, 8, 496, 144, 24);
  ctx.fill();
  ctx.strokeStyle = "#E8C391";
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = "#FAF6F0";
  ctx.font = "bold 32px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(title.slice(0, 24), 256, 70);

  ctx.fillStyle = "#94D2BD";
  ctx.font = "600 20px system-ui, sans-serif";
  ctx.fillText(subtitle.slice(0, 36), 256, 118);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildTechBuilding(def: TargetBuildingDef): BuildingRuntime {
  const group = new THREE.Group();
  group.position.set(def.x, 0, def.z);

  const facadeGroup = new THREE.Group();

  const base = new THREE.Mesh(
    new RoundedBoxGeometry(7.6, 0.7, 7.6, 3, 0.2),
    new THREE.MeshStandardMaterial({ color: 0xd8cfc2, roughness: 0.8 })
  );
  base.position.y = 0.35;
  base.receiveShadow = true;
  base.castShadow = true;
  group.add(base);

  const height = 6.2 + (Math.abs(def.x + def.z) % 3) * 1.4;
  const body = new THREE.Mesh(
    new RoundedBoxGeometry(5.8, height, 5.8, 4, 0.35),
    new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.55, metalness: 0.08 })
  );
  body.position.y = height / 2 + 0.5;
  body.castShadow = true;
  body.receiveShadow = true;
  facadeGroup.add(body);

  const windowMat = new THREE.MeshStandardMaterial({
    color: 0x60a5fa,
    emissive: 0x2563eb,
    emissiveIntensity: 0.45,
    roughness: 0.2,
  });

  const rows = Math.floor(height / 1.8);
  for (let row = 0; row < rows; row++) {
    for (let col = -1; col <= 1; col++) {
      const win = new THREE.Mesh(
        new RoundedBoxGeometry(1.1, 0.95, 0.2, 2, 0.08),
        windowMat
      );
      win.position.set(col * 1.55, 2.0 + row * 1.55, 2.92);
      facadeGroup.add(win);
    }
  }

  const roof = new THREE.Mesh(
    new RoundedBoxGeometry(6.1, 0.5, 6.1, 3, 0.18),
    new THREE.MeshStandardMaterial({ color: 0x2d2a32, roughness: 0.5 })
  );
  roof.position.y = height + 0.7;
  roof.castShadow = true;
  facadeGroup.add(roof);

  const beaconMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.6, 20, 20),
    new THREE.MeshStandardMaterial({
      color: 0xf6ad55,
      emissive: 0xdd6b20,
      emissiveIntensity: 0.9,
    })
  );
  beaconMesh.position.y = height + 1.55;
  facadeGroup.add(beaconMesh);

  const signTex = createSignTexture(
    def.label,
    def.claim || (def.repoUrl ? "GitHub + Live Probe" : "Live URL Probe")
  );
  const sign = new THREE.Mesh(
    new RoundedBoxGeometry(5.4, 1.65, 0.25, 2, 0.1),
    new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.4 })
  );
  sign.position.set(0, height - 0.6, 3.12);
  sign.castShadow = true;
  facadeGroup.add(sign);

  group.add(facadeGroup);

  const padZ = def.z < 0 ? 5.9 : -5.9;
  const padMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(2.5, 2.7, 0.14, 32),
    new THREE.MeshStandardMaterial({
      color: 0x60a5fa,
      emissive: 0x2563eb,
      emissiveIntensity: 0.4,
      roughness: 0.4,
    })
  );
  padMesh.position.set(0, 0.08, padZ);
  padMesh.receiveShadow = true;
  group.add(padMesh);

  return {
    def,
    group,
    padMesh,
    beaconMesh,
    windowMat,
    facadeGroup,
    status: "unscanned",
    collapseAnim: 0,
  };
}

function createAuditRover(): {
  group: THREE.Group;
  wheels: THREE.Mesh[];
  dish: THREE.Group;
} {
  const group = new THREE.Group();

  const chassis = new THREE.Mesh(
    new RoundedBoxGeometry(1.75, 0.65, 2.8, 4, 0.25),
    new THREE.MeshStandardMaterial({ color: 0xd94e34, roughness: 0.35, metalness: 0.15 })
  );
  chassis.position.y = 0.65;
  chassis.castShadow = true;
  group.add(chassis);

  const cabin = new THREE.Mesh(
    new RoundedBoxGeometry(1.34, 0.62, 1.38, 4, 0.24),
    new THREE.MeshStandardMaterial({ color: 0x1e1b18, roughness: 0.2, metalness: 0.3 })
  );
  cabin.position.set(0, 1.18, -0.15);
  cabin.castShadow = true;
  group.add(cabin);

  const hlMat = new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: 0xffd166,
    emissiveIntensity: 1.1,
  });
  const hlGeo = new THREE.SphereGeometry(0.16, 12, 12);
  const hl1 = new THREE.Mesh(hlGeo, hlMat);
  hl1.position.set(-0.52, 0.68, 1.36);
  const hl2 = new THREE.Mesh(hlGeo, hlMat);
  hl2.position.set(0.52, 0.68, 1.36);
  group.add(hl1, hl2);

  const dish = new THREE.Group();
  dish.position.set(0, 1.65, -0.2);
  const dishPole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.08, 0.35, 10),
    new THREE.MeshStandardMaterial({ color: 0x8d99ae, metalness: 0.6 })
  );
  const dishCup = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.45),
    new THREE.MeshStandardMaterial({ color: 0xfaf6f0, side: THREE.DoubleSide, roughness: 0.3 })
  );
  dishCup.position.y = 0.22;
  dishCup.rotation.x = Math.PI * 0.72;
  dish.add(dishPole, dishCup);
  group.add(dish);

  const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.28, 20);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x222026, roughness: 0.8 });
  const offsets = [
    [-0.95, 0.38, 0.88],
    [0.95, 0.38, 0.88],
    [-0.95, 0.38, -0.88],
    [0.95, 0.38, -0.88],
  ];
  const wheels: THREE.Mesh[] = [];
  for (const [wx, wy, wz] of offsets) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(wx, wy, wz);
    w.castShadow = true;
    group.add(w);
    wheels.push(w);
  }

  return { group, wheels, dish };
}

export default function CityWorld3D() {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [playMode, setPlayMode] = useState<PlayMode>("arcade");
  const [runId, setRunId] = useState(1);

  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(1);
  const [timeLeft, setTimeLeft] = useState(60);
  const [boostFuel, setBoostFuel] = useState(100);
  const [scannedCount, setScannedCount] = useState(0);
  const [nearbyLabel, setNearbyLabel] = useState<string | null>(null);
  const [scanningLabel, setScanningLabel] = useState<string | null>(null);
  const [activeReport, setActiveReport] = useState<InspectReport | null>(null);
  const [muted, setMuted] = useState(false);

  const [arcadeEnded, setArcadeEnded] = useState<{
    score: number;
    busted: number;
    verified: number;
  } | null>(null);
  const [nickname, setNickname] = useState("");
  const [posted, setPosted] = useState(false);
  const [board, setBoard] = useState<LeaderboardEntry[]>([]);

  const [showSpawner, setShowSpawner] = useState(false);
  const [customRepo, setCustomRepo] = useState("");
  const [customLive, setCustomLive] = useState("");

  const sceneApiRef = useRef<{
    spawnBuilding: (repoUrl: string, liveUrl: string) => void;
    triggerScan: () => void;
  } | null>(null);

  const fetchBoard = useCallback(async () => {
    try {
      const res = await fetch("/api/leaderboard?mode=daily");
      const data = await res.json();
      if (Array.isArray(data.entries)) setBoard(data.entries);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    fetchBoard();
  }, [fetchBoard]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;

    // 1. Expansive 3D Scene
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf4d2a8);
    scene.fog = new THREE.Fog(0xf4d2a8, 55, 145);

    const camera = new THREE.PerspectiveCamera(
      48,
      container.clientWidth / container.clientHeight,
      0.1,
      220
    );

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.88;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.42;

    const hemi = new THREE.HemisphereLight(0xfff5e4, 0xc8956c, 0.55);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff2db, 1.15);
    sun.position.set(36, 52, 30);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 5;
    sun.shadow.camera.far = 150;
    const sd = 58;
    sun.shadow.camera.left = -sd;
    sun.shadow.camera.right = sd;
    sun.shadow.camera.top = sd;
    sun.shadow.camera.bottom = -sd;
    sun.shadow.bias = -0.0005;
    scene.add(sun);

    // 2. Large 160x160 City Grid + Distant Skyline + Hills + Clouds
    const roadTex = createCityRoadTexture();
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(160, 160),
      new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.9 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    // Rolling Perimeter Hills + Distant Skyline Silhouettes
    const hillMat = new THREE.MeshStandardMaterial({ color: 0xdfa878, roughness: 0.92 });
    const skylineMat = new THREE.MeshStandardMaterial({ color: 0xdcc3a1, roughness: 0.85 });
    for (let i = 0; i < 22; i++) {
      const ang = (i / 22) * Math.PI * 2;
      const dist = 86 + (i % 3) * 10;
      const hill = new THREE.Mesh(new THREE.SphereGeometry(16 + (i % 4) * 4, 18, 12), hillMat);
      hill.scale.set(1.7, 0.45, 1.7);
      hill.position.set(Math.cos(ang) * dist, -2, Math.sin(ang) * dist);
      scene.add(hill);

      if (i % 2 === 0) {
        const bgTower = new THREE.Mesh(
          new RoundedBoxGeometry(8, 14 + (i % 5) * 4, 8, 2, 0.4),
          skylineMat
        );
        bgTower.position.set(
          Math.cos(ang + 0.1) * (dist - 8),
          6,
          Math.sin(ang + 0.1) * (dist - 8)
        );
        scene.add(bgTower);
      }
    }

    // Lush Rounded Trees across the city parks & boulevards
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x8b5e3c, roughness: 0.85 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x6ba37c, roughness: 0.7 });
    const treeCoords = [
      [-62, -62], [-54, -56], [-64, -48],
      [62, -62], [54, -56], [64, -48],
      [-62, 62], [-54, 56], [-64, 48],
      [62, 62], [54, 56], [64, 48],
      [-10, -36], [10, -36], [-10, 36], [10, 36],
      [-36, -10], [-36, 10], [36, -10], [36, 10],
    ];
    for (const [tx, tz] of treeCoords) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 1.6, 12), trunkMat);
      trunk.position.set(tx, 0.8, tz);
      trunk.castShadow = true;
      const crown = new THREE.Mesh(new THREE.SphereGeometry(1.45, 18, 16), leafMat);
      crown.position.set(tx, 2.4, tz);
      crown.castShadow = true;
      scene.add(trunk, crown);
    }

    // 3D Jump Ramps on the main avenues!
    const ramps: RampDef[] = [
      { x: 0, z: -12, rotY: Math.PI, w: 4.5, l: 6.5, h: 1.5 },
      { x: 0, z: 12, rotY: 0, w: 4.5, l: 6.5, h: 1.5 },
      { x: -12, z: 0, rotY: -Math.PI / 2, w: 4.5, l: 6.5, h: 1.5 },
      { x: 12, z: 0, rotY: Math.PI / 2, w: 4.5, l: 6.5, h: 1.5 },
    ];
    const rampMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45 });
    for (const r of ramps) {
      const rampMesh = new THREE.Mesh(
        new RoundedBoxGeometry(r.w, 0.35, r.l, 2, 0.1),
        rampMat
      );
      rampMesh.position.set(r.x, r.h * 0.45, r.z);
      rampMesh.rotation.y = r.rotY;
      rampMesh.rotateX(-0.23);
      rampMesh.castShadow = true;
      rampMesh.receiveShadow = true;
      scene.add(rampMesh);
    }

    // Streetlamps
    for (const [lx, lz] of [
      [-9, -28], [9, -28], [-9, 28], [9, 28],
      [-28, -9], [28, -9], [-28, 9], [28, 9],
    ]) {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.16, 4.8, 10),
        new THREE.MeshStandardMaterial({ color: 0x2d2a32, metalness: 0.5 })
      );
      pole.position.set(lx, 2.4, lz);
      pole.castShadow = true;
      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.34, 12, 12),
        new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xffd166, emissiveIntensity: 1.0 })
      );
      bulb.position.set(lx, 4.9, lz);
      scene.add(pole, bulb);
    }

    // Moving Ambient Traffic Cars on the outer ring road
    const traffic: TrafficCar[] = [];
    const carColors = [0x3b82f6, 0x10b981, 0xf59e0b, 0x6366f1];
    for (let i = 0; i < 4; i++) {
      const cg = new THREE.Group();
      const cBody = new THREE.Mesh(
        new RoundedBoxGeometry(1.5, 0.7, 2.6, 3, 0.2),
        new THREE.MeshStandardMaterial({ color: carColors[i], roughness: 0.4 })
      );
      cBody.position.y = 0.55;
      cBody.castShadow = true;
      const cTop = new THREE.Mesh(
        new RoundedBoxGeometry(1.15, 0.5, 1.3, 3, 0.18),
        new THREE.MeshStandardMaterial({ color: 0x1e1b18, roughness: 0.3 })
      );
      cTop.position.set(0, 1.0, -0.1);
      cg.add(cBody, cTop);
      scene.add(cg);
      traffic.push({
        mesh: cg,
        t: (i / 4) * Math.PI * 2,
        speed: 0.22 + (i % 2) * 0.06,
        laneRadius: 36,
      });
    }

    // Knockable Physics Cones & Shatter Rubble Pool
    const props: PhysicsProp[] = [];
    const coneGeo = new THREE.ConeGeometry(0.42, 0.9, 14);
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.5 });
    for (let i = 0; i < 20; i++) {
      const cx = (i % 2 === 0 ? -7.5 : 7.5) + (Math.random() - 0.5) * 2;
      const cz = -42 + i * 4.4;
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.set(cx, 0.45, cz);
      cone.castShadow = true;
      scene.add(cone);
      props.push({
        mesh: cone,
        x: cx,
        y: 0.45,
        z: cz,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        rz: 0,
        halfH: 0.45,
        radius: 0.5,
      });
    }

    const spawnLarpShatter = (bx: number, bz: number) => {
      const rubbleGeo = new RoundedBoxGeometry(0.95, 0.95, 0.95, 2, 0.15);
      const rubbleMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.45 });
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * Math.PI * 2 + Math.random() * 0.4;
        const spd = 6 + Math.random() * 8;
        const m = new THREE.Mesh(rubbleGeo, rubbleMat);
        m.position.set(bx, 3.2, bz);
        m.castShadow = true;
        scene.add(m);
        props.push({
          mesh: m,
          x: bx,
          y: 3.2,
          z: bz,
          vx: Math.cos(ang) * spd,
          vy: 5 + Math.random() * 6,
          vz: Math.sin(ang) * spd,
          rx: Math.random() * 2,
          rz: Math.random() * 2,
          halfH: 0.48,
          radius: 0.65,
        });
      }
    };

    // 3. Target Buildings
    const defs = playMode === "arcade" ? ARCADE_TARGETS : JUDGE_TARGETS;
    const buildings: BuildingRuntime[] = defs.map((def) => {
      const b = buildTechBuilding(def);
      scene.add(b.group);
      return b;
    });

    // 4. Drivable Audit Rover
    const rover = createAuditRover();
    rover.group.position.set(0, 0, 22);
    scene.add(rover.group);

    const laserMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.1, 1, 8),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85 })
    );
    laserMesh.visible = false;
    scene.add(laserMesh);

    const car = { x: 0, y: 0, z: 22, vy: 0, angle: Math.PI, speed: 0, boost: 100 };
    const keys = new Set<string>();
    let activeScanTarget: BuildingRuntime | null = null;
    let totalScore = 0;
    let currentCombo = 1;
    let totalScanned = 0;
    let bustedCount = 0;
    let verifiedCount = 0;
    let countdown = 60;
    let ended = false;

    const applyBuildingOutcome = (b: BuildingRuntime, verdict: "REAL" | "SUSPICIOUS" | "LARP", report?: InspectReport) => {
      b.status = verdict;
      if (report) b.report = report;

      if (verdict === "REAL") {
        sfx.playDeflectSuccess();
        b.windowMat.color.setHex(0x4ade80);
        b.windowMat.emissive.setHex(0x16a34a);
        (b.beaconMesh.material as THREE.MeshStandardMaterial).color.setHex(0x22c55e);
        (b.padMesh.material as THREE.MeshStandardMaterial).color.setHex(0x22c55e);
        verifiedCount += 1;
        totalScore += 250 * currentCombo;
        currentCombo = Math.min(5, currentCombo + 1);
        car.boost = Math.min(100, car.boost + 35);
      } else if (verdict === "SUSPICIOUS") {
        sfx.playChaiGrab();
        b.windowMat.color.setHex(0xfbbf24);
        b.windowMat.emissive.setHex(0xd97706);
        (b.padMesh.material as THREE.MeshStandardMaterial).color.setHex(0xf59e0b);
        totalScore += 160 * currentCombo;
      } else {
        sfx.playDeflectFail();
        b.windowMat.color.setHex(0xf87171);
        b.windowMat.emissive.setHex(0xdc2626);
        (b.beaconMesh.material as THREE.MeshStandardMaterial).color.setHex(0xef4444);
        (b.padMesh.material as THREE.MeshStandardMaterial).color.setHex(0xef4444);
        b.collapseAnim = 0.01;
        spawnLarpShatter(b.def.x, b.def.z);
        bustedCount += 1;
        totalScore += 300 * currentCombo;
        currentCombo = Math.min(5, currentCombo + 1);
      }

      totalScanned += 1;
      setScore(totalScore);
      setCombo(currentCombo);
      setScannedCount(totalScanned);
    };

    const runInspection = async (b: BuildingRuntime) => {
      if (b.status !== "unscanned" || ended) return;

      // Instant Arcade Evaluation for mock hype buildings + real /api/inspect for real URLs!
      if (playMode === "arcade" && typeof b.def.isMockLarp === "boolean" && !b.def.repoUrl) {
        b.status = "scanning";
        activeScanTarget = b;
        setScanningLabel(b.def.label);
        sfx.playAlert();
        setTimeout(() => {
          if (disposed) return;
          applyBuildingOutcome(b, b.def.isMockLarp ? "LARP" : "REAL");
          activeScanTarget = null;
          setScanningLabel(null);
          laserMesh.visible = false;
        }, 420);
        return;
      }

      b.status = "scanning";
      activeScanTarget = b;
      setScanningLabel(b.def.label);
      sfx.playAlert();

      try {
        const res = await fetch("/api/inspect", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            repoUrl: b.def.repoUrl,
            liveUrl: b.def.liveUrl,
            label: b.def.label,
          }),
        });
        const report: InspectReport = await res.json();
        applyBuildingOutcome(b, report.verdict, report);
        if (playMode === "judge") setActiveReport(report);
      } catch {
        b.status = "unscanned";
      } finally {
        activeScanTarget = null;
        setScanningLabel(null);
        laserMesh.visible = false;
      }
    };

    sceneApiRef.current = {
      spawnBuilding: (repoUrl: string, liveUrl: string) => {
        const cleanLabel =
          repoUrl.replace(/^https?:\/\/github\.com\//, "").slice(0, 24) ||
          liveUrl.replace(/^https?:\/\//, "").slice(0, 24) ||
          "Custom Target";

        const sx = clamp(car.x + Math.sin(car.angle) * 15, -60, 60);
        const sz = clamp(car.z + Math.cos(car.angle) * 15, -60, 60);

        const newB = buildTechBuilding({
          id: `custom-${Date.now()}`,
          label: cleanLabel,
          repoUrl: repoUrl || undefined,
          liveUrl: liveUrl || undefined,
          x: sx,
          z: sz,
        });
        newB.group.position.y = 16;
        scene.add(newB.group);
        buildings.push(newB);
        runInspection(newB);
      },
      triggerScan: () => {
        let closest: BuildingRuntime | null = null;
        let minDist = 11;
        for (const b of buildings) {
          const padZ = b.def.z + (b.def.z < 0 ? 5.9 : -5.9);
          const dist = Math.hypot(car.x - b.def.x, car.z - padZ);
          if (dist < minDist) {
            minDist = dist;
            closest = b;
          }
        }
        if (closest) {
          if (closest.report) setActiveReport(closest.report);
          else runInspection(closest);
        }
      },
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === "INPUT") return;
      const k = e.key.toLowerCase();
      if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", "shift"].includes(k)) {
        e.preventDefault();
        keys.add(k);
      }
      if (e.code === "Space" || k === "e") {
        e.preventDefault();
        sceneApiRef.current?.triggerScan();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.key.toLowerCase());

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener("resize", onResize);

    // 5. 60 FPS Loop
    let lastTime = performance.now();
    let uiAcc = 0;

    const animate = (now: number) => {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);

      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (playMode === "arcade" && !ended) {
        countdown = Math.max(0, countdown - dt);
        if (countdown <= 0) {
          ended = true;
          sfx.playWin();
          setArcadeEnded({
            score: totalScore,
            busted: bustedCount,
            verified: verifiedCount,
          });
        }
      }

      // Rover Driving + Boost + Jump Ramp Physics
      const boosting = keys.has("shift") && car.boost > 1;
      if (boosting) car.boost = Math.max(0, car.boost - 32 * dt);
      else car.boost = Math.min(100, car.boost + 10 * dt);

      const accel = boosting ? 32 : 21;
      const maxSpeed = boosting ? 28 : 17;

      if (keys.has("w") || keys.has("arrowup")) {
        car.speed = Math.min(maxSpeed, car.speed + accel * dt);
      } else if (keys.has("s") || keys.has("arrowdown")) {
        car.speed = Math.max(-maxSpeed * 0.55, car.speed - accel * dt);
      } else {
        car.speed *= Math.pow(0.04, dt);
      }

      const steerInput =
        (keys.has("a") || keys.has("arrowleft") ? 1 : 0) -
        (keys.has("d") || keys.has("arrowright") ? 1 : 0);

      if (Math.abs(car.speed) > 0.3) {
        car.angle += steerInput * 2.6 * dt * (car.speed >= 0 ? 1 : -1);
      }

      const nx = clamp(car.x + Math.sin(car.angle) * car.speed * dt, -74, 74);
      const nz = clamp(car.z + Math.cos(car.angle) * car.speed * dt, -74, 74);

      let blocked = false;
      for (const b of buildings) {
        if (Math.abs(nx - b.def.x) < 4.4 && Math.abs(nz - b.def.z) < 4.4) {
          blocked = true;
          car.speed *= -0.35;
          break;
        }
      }
      if (!blocked) {
        car.x = nx;
        car.z = nz;
      }

      // Jump Ramp Launch Check
      for (const r of ramps) {
        if (Math.abs(car.x - r.x) < 2.3 && Math.abs(car.z - r.z) < 3.0 && car.y <= 0.1 && Math.abs(car.speed) > 8) {
          car.vy = Math.min(11, Math.abs(car.speed) * 0.52);
          sfx.playChaiGrab();
        }
      }
      if (car.y > 0 || car.vy > 0) {
        car.y += car.vy * dt;
        car.vy -= 22 * dt;
        if (car.y <= 0) {
          car.y = 0;
          car.vy = 0;
        }
      }

      rover.group.position.set(car.x, car.y, car.z);
      rover.group.rotation.y = car.angle;
      rover.group.rotation.x = car.y > 0 ? -car.vy * 0.04 : 0;
      rover.dish.rotation.y += dt * (activeScanTarget ? 10 : 1.6);
      for (const w of rover.wheels) w.rotation.x += car.speed * dt * 1.8;

      // Ambient Traffic Ring Road
      for (const tc of traffic) {
        tc.t += tc.speed * dt;
        const tx = Math.cos(tc.t) * tc.laneRadius;
        const tz = Math.sin(tc.t) * tc.laneRadius;
        tc.mesh.position.set(tx, 0, tz);
        tc.mesh.rotation.y = -tc.t;
      }

      // Knockable Props Physics
      for (const p of props) {
        const dist = Math.hypot(car.x - p.x, car.z - p.z);
        if (dist < 1.65 && car.y < 1.2) {
          const push = Math.max(4.5, Math.abs(car.speed) * 1.2);
          const dx = (p.x - car.x) / (dist || 1);
          const dz = (p.z - car.z) / (dist || 1);
          p.vx = dx * push;
          p.vz = dz * push;
          p.vy = 3.5;
        }
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        p.y = Math.max(p.halfH, p.y + p.vy * dt);
        if (p.y > p.halfH) p.vy -= 16 * dt;
        else p.vy = 0;
        p.vx *= Math.pow(0.08, dt);
        p.vz *= Math.pow(0.08, dt);
        if (Math.hypot(p.vx, p.vz) > 0.5) {
          p.rx += p.vz * dt * 1.3;
          p.rz -= p.vx * dt * 1.3;
        }
        p.mesh.position.set(p.x, p.y, p.z);
        p.mesh.rotation.set(p.rx, 0, p.rz);
      }

      // Buildings + Auto-Scan Pad in Arcade Mode
      let near: BuildingRuntime | null = null;
      for (const b of buildings) {
        if (b.group.position.y > 0) {
          b.group.position.y = Math.max(0, b.group.position.y - dt * 28);
        }
        if (b.status === "LARP" && b.collapseAnim > 0 && b.collapseAnim < 1) {
          b.collapseAnim = Math.min(1, b.collapseAnim + dt * 2.4);
          b.facadeGroup.rotation.z = Math.sin(b.collapseAnim * Math.PI * 0.5) * 0.32;
          b.facadeGroup.position.y = -b.collapseAnim * 0.7;
        }
        const padZ = b.def.z + (b.def.z < 0 ? 5.9 : -5.9);
        if (Math.hypot(car.x - b.def.x, car.z - padZ) < 4.4) {
          near = b;
          if (playMode === "arcade" && b.status === "unscanned") {
            runInspection(b);
          }
        }
      }

      if (activeScanTarget) {
        laserMesh.visible = true;
        const start = new THREE.Vector3(car.x, car.y + 1.85, car.z);
        const end = new THREE.Vector3(
          activeScanTarget.def.x,
          4.2 + Math.sin(now * 0.015) * 1.5,
          activeScanTarget.def.z
        );
        const diff = new THREE.Vector3().subVectors(end, start);
        laserMesh.position.copy(start).addScaledVector(diff, 0.5);
        laserMesh.scale.set(1, diff.length(), 1);
        laserMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), diff.normalize());
      }

      // Chase Camera
      const camOffsetX = -Math.sin(car.angle) * 12.5;
      const camOffsetZ = -Math.cos(car.angle) * 12.5;
      camera.position.x += (car.x + camOffsetX - camera.position.x) * Math.min(1, dt * 4.8);
      camera.position.y += (8.6 + car.y * 0.5 - camera.position.y) * Math.min(1, dt * 4.8);
      camera.position.z += (car.z + camOffsetZ - camera.position.z) * Math.min(1, dt * 4.8);
      camera.lookAt(car.x + Math.sin(car.angle) * 3.5, 1.8 + car.y * 0.4, car.z + Math.cos(car.angle) * 3.5);

      uiAcc += dt;
      if (uiAcc >= 0.12) {
        uiAcc = 0;
        setNearbyLabel(near ? near.def.label : null);
        setBoostFuel(Math.round(car.boost));
        if (playMode === "arcade") setTimeLeft(Math.ceil(countdown));
      }

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("resize", onResize);
      pmrem.dispose();
      renderer.dispose();
    };
  }, [playMode, runId]);

  const switchMode = (m: PlayMode) => {
    setPlayMode(m);
    setScore(0);
    setCombo(1);
    setTimeLeft(60);
    setScannedCount(0);
    setArcadeEnded(null);
    setPosted(false);
    setActiveReport(null);
    setRunId((r) => r + 1);
  };

  const handleSubmitArcadeScore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!arcadeEnded || posted || nickname.trim().length < 2) return;
    const res = await fetch("/api/leaderboard", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nickname: nickname.trim(),
        mode: "daily",
        score: arcadeEnded.score,
        batteryRemaining: boostFuel,
        deflectionsCount: arcadeEnded.busted + arcadeEnded.verified,
        escaped: true,
      }),
    });
    if (res.ok) {
      setPosted(true);
      fetchBoard();
    }
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden select-none bg-[#F4D2A8]">
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Top-Left Brand + Mode Switcher + Spawner */}
      <div className="absolute top-4 left-4 z-20 flex items-center gap-2 flex-wrap">
        <div className="flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-[#1E1B18]/88 text-[#FAF6F0] backdrop-blur-sm shadow-md">
          <Radar className="w-4 h-4 text-[#4ADE80]" />
          <span className="text-xs font-bold">NotLarp.works</span>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-2xl bg-[#FFFDF9]/90 border border-[#E2D8C8] shadow-sm">
          <button
            onClick={() => switchMode("arcade")}
            className={`px-3 py-1 rounded-xl text-xs font-bold cursor-pointer ${
              playMode === "arcade" ? "bg-[#1E1B18] text-white" : "text-[#4A433B]"
            }`}
          >
            60s Arcade
          </button>
          <button
            onClick={() => switchMode("judge")}
            className={`px-3 py-1 rounded-xl text-xs font-bold cursor-pointer ${
              playMode === "judge" ? "bg-[#1E1B18] text-white" : "text-[#4A433B]"
            }`}
          >
            Live Judge
          </button>
        </div>

        <button
          onClick={() => setShowSpawner((s) => !s)}
          className="px-3.5 py-2 rounded-2xl bg-[#D94E34] hover:bg-[#BE422A] text-white text-xs font-bold flex items-center gap-1.5 shadow-md cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Inspect Any GitHub / URL</span>
        </button>
      </div>

      {/* Top-Right HUD */}
      <div className="absolute top-4 right-4 z-20 flex items-center gap-2 flex-wrap">
        {playMode === "arcade" && (
          <div className="px-3 py-2 rounded-2xl bg-[#FFFDF9]/92 border border-[#E2D8C8] text-xs font-bold text-[#1E1B18] flex items-center gap-1.5 shadow-sm">
            <Timer className="w-3.5 h-3.5 text-[#D94E34]" />
            <span>{timeLeft}s</span>
          </div>
        )}
        <div className="px-3 py-2 rounded-2xl bg-[#FFFDF9]/92 border border-[#E2D8C8] text-xs font-bold text-[#1E1B18] flex items-center gap-1.5 shadow-sm">
          <Zap className="w-3.5 h-3.5 text-[#F59E0B]" />
          <span>Boost {boostFuel}%</span>
        </div>
        <div className="px-3 py-2 rounded-2xl bg-[#FFFDF9]/92 border border-[#E2D8C8] text-xs font-bold text-[#1E1B18] flex items-center gap-1.5 shadow-sm">
          <Flame className="w-3.5 h-3.5 text-[#D94E34]" />
          <span>x{combo}</span>
        </div>
        <div className="px-3 py-2 rounded-2xl bg-[#FFFDF9]/92 border border-[#E2D8C8] text-xs font-bold text-[#1E1B18] flex items-center gap-1.5 shadow-sm">
          <Trophy className="w-3.5 h-3.5 text-[#B86B28]" />
          <span>{score}</span>
        </div>
        <div className="px-3 py-2 rounded-2xl bg-[#FFFDF9]/92 border border-[#E2D8C8] text-xs font-bold text-[#1E1B18] flex items-center gap-1.5 shadow-sm">
          <Cpu className="w-3.5 h-3.5 text-[#2563EB]" />
          <span>{scannedCount}</span>
        </div>
        <button
          onClick={() => {
            const next = !muted;
            sfx.muted = next;
            setMuted(next);
          }}
          className="p-2 rounded-2xl bg-[#FFFDF9]/92 border border-[#E2D8C8] text-[#1E1B18] shadow-sm cursor-pointer"
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
      </div>

      {/* Spawner Popover */}
      {showSpawner && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!customRepo.trim() && !customLive.trim()) return;
            sceneApiRef.current?.spawnBuilding(customRepo.trim(), customLive.trim());
            setCustomRepo("");
            setCustomLive("");
            setShowSpawner(false);
          }}
          className="absolute top-16 left-4 z-30 w-80 sm:w-96 bg-[#FFFDF9]/96 backdrop-blur-md border border-[#E2D8C8] rounded-3xl p-4 shadow-2xl flex flex-col gap-2.5"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#1E1B18]">
              Air-Drop a 3D Building to Audit
            </span>
            <button
              type="button"
              onClick={() => setShowSpawner(false)}
              className="p-1 text-[#6B6257] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <input
            type="url"
            value={customRepo}
            onChange={(e) => setCustomRepo(e.target.value)}
            placeholder="GitHub Repo URL (https://github.com/user/repo)"
            className="px-3 py-2 rounded-xl border border-[#DDD4C2] bg-white text-xs"
          />
          <input
            type="url"
            value={customLive}
            onChange={(e) => setCustomLive(e.target.value)}
            placeholder="Live Website URL (https://...)"
            className="px-3 py-2 rounded-xl border border-[#DDD4C2] bg-white text-xs"
          />
          <button
            type="submit"
            disabled={!customRepo.trim() && !customLive.trim()}
            className="py-2 rounded-xl bg-[#1E1B18] text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            Spawn Building &amp; Fire Probe
          </button>
        </form>
      )}

      {/* Nearby Scan Prompt */}
      {nearbyLabel && !scanningLabel && playMode === "judge" && (
        <div className="absolute bottom-16 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-[#1E1B18]/90 text-[#FAF6F0] shadow-xl">
          <span className="text-xs font-semibold">
            At <strong>{nearbyLabel}</strong>
          </span>
          <button
            onClick={() => sceneApiRef.current?.triggerScan()}
            className="px-3 py-1 rounded-xl bg-[#4ADE80] text-[#1E1B18] text-xs font-bold cursor-pointer"
          >
            Probe Now (Space)
          </button>
        </div>
      )}

      {scanningLabel && (
        <div className="absolute bottom-16 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-[#1E1B18]/90 text-[#38BDF8] text-xs font-bold shadow-xl">
          <Sparkles className="w-4 h-4 animate-spin" />
          <span>Probing {scanningLabel}...</span>
        </div>
      )}

      <div className="absolute bottom-4 left-16 z-20 px-3.5 py-2 rounded-2xl bg-[#1E1B18]/80 text-[#FAF6F0] text-xs font-medium backdrop-blur-sm">
        Drive: <strong>WASD / Arrows</strong> • Boost: <strong>Shift</strong> •
        Hit Ramps &amp; Probe Pads!
      </div>

      {/* Live Judge Forensic Dossier */}
      {activeReport && (
        <div className="absolute top-16 right-4 z-30 w-80 sm:w-96 max-h-[78vh] overflow-y-auto bg-[#FFFDF9]/96 backdrop-blur-md border border-[#E2D8C8] rounded-3xl p-5 shadow-2xl flex flex-col gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span
                className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full mb-1 ${
                  activeReport.verdict === "REAL"
                    ? "bg-[#DCFCE7] text-[#166534]"
                    : activeReport.verdict === "SUSPICIOUS"
                    ? "bg-[#FEF3C7] text-[#92400E]"
                    : "bg-[#FEE2E2] text-[#991B1B]"
                }`}
              >
                {activeReport.verdict === "REAL" ? (
                  <CheckCircle2 className="w-3 h-3" />
                ) : activeReport.verdict === "SUSPICIOUS" ? (
                  <AlertTriangle className="w-3 h-3" />
                ) : (
                  <ShieldAlert className="w-3 h-3" />
                )}
                {activeReport.verdict} • LARP Risk {activeReport.larpScore}/100
              </span>
              <h3 className="text-base font-bold text-[#1E1B18]">
                {activeReport.targetLabel}
              </h3>
            </div>
            <button onClick={() => setActiveReport(null)} className="p-1 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-xs text-[#3F3933] bg-[#F6F1E7] rounded-2xl p-3">
            {activeReport.summary}
          </p>
          {activeReport.liveProbe && (
            <div className="text-xs bg-[#F6F1E7] rounded-xl px-3 py-2 flex items-center justify-between">
              <span>
                HTTP <strong>{activeReport.liveProbe.httpStatus ?? "ERR"}</strong>
                {activeReport.liveProbe.latencyMs !== null
                  ? ` • ${activeReport.liveProbe.latencyMs}ms`
                  : ""}
              </span>
              <a
                href={activeReport.liveProbe.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[#2563EB] font-semibold"
              >
                Open <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            {activeReport.evidence.map((ev, idx) => (
              <div key={idx} className="text-xs rounded-xl bg-white border border-[#E6DEC8] px-3 py-2">
                <div className="font-semibold text-[#1E1B18]">{ev.finding}</div>
                {ev.location && (
                  <div className="font-mono text-[10px] text-[#6B6257]">{ev.location}</div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 60s Arcade End Modal */}
      {arcadeEnded && (
        <div className="absolute inset-0 z-30 bg-[#1E1B18]/55 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#FFFDF9] border border-[#E2D8C8] rounded-3xl p-6 shadow-2xl flex flex-col gap-4">
            <h2 className="text-xl font-bold text-[#1E1B18]">
              60s Vaporware Takedown Complete!
            </h2>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="bg-[#F6F1E7] rounded-xl p-2.5">
                <div className="text-[11px] text-[#6B6257]">Score</div>
                <div className="text-lg font-bold">{arcadeEnded.score}</div>
              </div>
              <div className="bg-[#F6F1E7] rounded-xl p-2.5">
                <div className="text-[11px] text-[#6B6257]">LARPs Busted</div>
                <div className="text-lg font-bold text-[#D94E34]">{arcadeEnded.busted}</div>
              </div>
              <div className="bg-[#F6F1E7] rounded-xl p-2.5">
                <div className="text-[11px] text-[#6B6257]">Real Verified</div>
                <div className="text-lg font-bold text-[#2F855A]">{arcadeEnded.verified}</div>
              </div>
            </div>
            {!posted ? (
              <form onSubmit={handleSubmitArcadeScore} className="flex gap-2">
                <input
                  type="text"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder="Enter nickname..."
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
                Score posted!
              </div>
            )}
            {board.length > 0 && (
              <div className="text-xs border-t border-[#ECE4D4] pt-2">
                <div className="font-bold text-[#6B6257] mb-1">Top Truth Hunters</div>
                {board.slice(0, 4).map((b, i) => (
                  <div key={b.id} className="flex justify-between py-0.5">
                    <span>#{i + 1} {b.nickname}</span>
                    <span className="font-mono font-bold">{b.score}</span>
                  </div>
                ))}
              </div>
            )}
            <button
              onClick={() => switchMode("arcade")}
              className="w-full py-2.5 rounded-xl bg-[#1E1B18] text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              One More Try
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
