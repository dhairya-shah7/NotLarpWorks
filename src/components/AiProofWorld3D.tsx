"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  Briefcase,
  Cpu,
  Flame,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Timer,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from "lucide-react";
import type {
  BlueprintResponse,
  RoleCityResponse,
  RoleStationDef,
} from "@/lib/aiproof-types";
import { sfx } from "@/lib/sound";

interface StationRuntime {
  def: RoleStationDef;
  x: number;
  z: number;
  group: THREE.Group;
  padMesh: THREE.Mesh;
  beaconMesh: THREE.Mesh;
  windowMat: THREE.MeshStandardMaterial;
  status: "vulnerable" | "automated" | "evolved";
}

interface RogueDrone {
  mesh: THREE.Group;
  x: number;
  z: number;
  vx: number;
  vz: number;
  phase: number;
}

interface HumanCore {
  mesh: THREE.Group;
  x: number;
  z: number;
  active: boolean;
  respawnTimer: number;
  phase: number;
}

interface Shockwave {
  mesh: THREE.Mesh;
  life: number;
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

function createCityRoadTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext("2d")!;

  ctx.fillStyle = "#E6BF8D";
  ctx.fillRect(0, 0, 1024, 1024);

  ctx.fillStyle = "#C9D8A8";
  for (const [px, py, pw, ph] of [
    [55, 55, 185, 185],
    [784, 55, 185, 185],
    [55, 784, 185, 185],
    [784, 784, 185, 185],
  ]) {
    ctx.beginPath();
    ctx.roundRect(px, py, pw, ph, 28);
    ctx.fill();
  }

  ctx.fillStyle = "#3A3B40";
  ctx.fillRect(462, 0, 100, 1024);
  ctx.fillRect(0, 462, 1024, 100);
  ctx.fillRect(256, 110, 64, 804);
  ctx.fillRect(704, 110, 64, 804);
  ctx.fillRect(110, 256, 804, 64);
  ctx.fillRect(110, 704, 804, 64);

  ctx.strokeStyle = "#D8C9B4";
  ctx.lineWidth = 6;
  ctx.strokeRect(110, 110, 804, 804);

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

function createSignTexture(title: string, sub: string): THREE.CanvasTexture {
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
  ctx.fillText(title.slice(0, 24), 256, 68);

  ctx.fillStyle = "#7FB093";
  ctx.font = "600 20px system-ui, sans-serif";
  ctx.fillText(`→ ${sub.slice(0, 30)}`, 256, 118);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildStation(def: RoleStationDef, x: number, z: number): StationRuntime {
  const group = new THREE.Group();
  group.position.set(x, 0, z);

  const base = new THREE.Mesh(
    new RoundedBoxGeometry(7.6, 0.7, 7.6, 3, 0.2),
    new THREE.MeshStandardMaterial({ color: 0xd8cfc2, roughness: 0.8 })
  );
  base.position.y = 0.35;
  base.receiveShadow = true;
  base.castShadow = true;
  group.add(base);

  const height = 6.4 + (Math.abs(x + z) % 3) * 1.1;
  const body = new THREE.Mesh(
    new RoundedBoxGeometry(5.8, height, 5.8, 4, 0.35),
    new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.55, metalness: 0.08 })
  );
  body.position.y = height / 2 + 0.5;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const windowMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xd97706,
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
      group.add(win);
    }
  }

  const roof = new THREE.Mesh(
    new RoundedBoxGeometry(6.1, 0.5, 6.1, 3, 0.18),
    new THREE.MeshStandardMaterial({ color: 0x2d2a32, roughness: 0.5 })
  );
  roof.position.y = height + 0.7;
  roof.castShadow = true;
  group.add(roof);

  const beaconMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.6, 20, 20),
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.9,
    })
  );
  beaconMesh.position.y = height + 1.55;
  group.add(beaconMesh);

  const signTex = createSignTexture(def.taskName, def.humanUpgrade);
  const sign = new THREE.Mesh(
    new RoundedBoxGeometry(5.5, 1.65, 0.25, 2, 0.1),
    new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.4 })
  );
  sign.position.set(0, height - 0.5, 3.12);
  sign.castShadow = true;
  group.add(sign);

  const padZ = z < 0 ? 5.9 : -5.9;
  const padMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(2.6, 2.8, 0.16, 32),
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.45,
      roughness: 0.4,
    })
  );
  padMesh.position.set(0, 0.08, padZ);
  padMesh.receiveShadow = true;
  group.add(padMesh);

  return {
    def,
    x,
    z,
    group,
    padMesh,
    beaconMesh,
    windowMat,
    status: "vulnerable",
  };
}

function createBuilderRover(): {
  group: THREE.Group;
  wheels: THREE.Mesh[];
  dish: THREE.Group;
} {
  const group = new THREE.Group();

  const chassis = new THREE.Mesh(
    new RoundedBoxGeometry(1.75, 0.65, 2.8, 4, 0.25),
    new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.35, metalness: 0.18 })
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
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.08, 0.35, 10),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.6 })
  );
  const cup = new THREE.Mesh(
    new THREE.SphereGeometry(0.32, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.45),
    new THREE.MeshStandardMaterial({ color: 0xfaf6f0, side: THREE.DoubleSide, roughness: 0.3 })
  );
  cup.position.y = 0.22;
  cup.rotation.x = Math.PI * 0.72;
  dish.add(pole, cup);
  group.add(dish);

  const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.28, 20);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x222026, roughness: 0.8 });
  const wheels: THREE.Mesh[] = [];
  for (const [wx, wy, wz] of [
    [-0.95, 0.38, 0.88],
    [0.95, 0.38, 0.88],
    [-0.95, 0.38, -0.88],
    [0.95, 0.38, -0.88],
  ]) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(wx, wy, wz);
    w.castShadow = true;
    group.add(w);
    wheels.push(w);
  }

  return { group, wheels, dish };
}

function createDroneMesh(isCopilot: boolean): THREE.Group {
  const g = new THREE.Group();
  const color = isCopilot ? 0x10b981 : 0xef4444;
  const body = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 18, 18),
    new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.55,
      roughness: 0.25,
    })
  );
  body.castShadow = true;
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.85, 0.07, 10, 28),
    new THREE.MeshStandardMaterial({ color: 0x1e1b18, roughness: 0.4 })
  );
  ring.rotation.x = Math.PI / 2;
  g.add(body, ring);
  return g;
}

const STATION_COORDS = [
  { x: -22, z: -22 },
  { x: 22, z: -22 },
  { x: -22, z: 22 },
  { x: 22, z: 22 },
  { x: -50, z: -22 },
  { x: 50, z: -22 },
];

export default function AiProofWorld3D() {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [role, setRole] = useState("CS Student");
  const [customRoleInput, setCustomRoleInput] = useState("");
  const [showRoleModal, setShowRoleModal] = useState(false);
  const [runId, setRunId] = useState(1);

  const [waveBrief, setWaveBrief] = useState(
    "Collect Human-Edge Cores & evolve vulnerable tasks into AI-Proof Hybrids!"
  );
  const [score, setScore] = useState(0);
  const [timeLeft, setTimeLeft] = useState(90);
  const [coresHeld, setCoresHeld] = useState(1);
  const [evolvedCount, setEvolvedCount] = useState(0);
  const [copilotsCount, setCopilotsCount] = useState(0);
  const [boostFuel, setBoostFuel] = useState(100);
  const [alertBanner, setAlertBanner] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);

  const [runEnded, setRunEnded] = useState<{
    score: number;
    evolvedTasks: string[];
    lostTasks: string[];
    copilotsCount: number;
  } | null>(null);
  const [blueprint, setBlueprint] = useState<BlueprintResponse | null>(null);
  const [nickname, setNickname] = useState("");
  const [posted, setPosted] = useState(false);
  const [board, setBoard] = useState<LeaderboardEntry[]>([]);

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
    if (!alertBanner) return;
    const t = setTimeout(() => setAlertBanner(null), 3400);
    return () => clearTimeout(t);
  }, [alertBanner]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;

    // 1. Scene & Lighting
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

    // 2. 160x160 Campus + Hills + Skyline + Ramps + Trees
    const roadTex = createCityRoadTexture();
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(160, 160),
      new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.9 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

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

    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x8b5e3c, roughness: 0.85 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x6ba37c, roughness: 0.7 });
    for (const [tx, tz] of [
      [-62, -62], [-54, -56], [62, -62], [54, -56],
      [-62, 62], [-54, 56], [62, 62], [54, 56],
      [-10, -36], [10, -36], [-10, 36], [10, 36],
      [-36, -10], [-36, 10], [36, -10], [36, 10],
    ]) {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 1.6, 12), trunkMat);
      trunk.position.set(tx, 0.8, tz);
      trunk.castShadow = true;
      const crown = new THREE.Mesh(new THREE.SphereGeometry(1.45, 18, 16), leafMat);
      crown.position.set(tx, 2.4, tz);
      crown.castShadow = true;
      scene.add(trunk, crown);
    }

    const ramps = [
      { x: 0, z: -12, rotY: Math.PI },
      { x: 0, z: 12, rotY: 0 },
      { x: -12, z: 0, rotY: -Math.PI / 2 },
      { x: 12, z: 0, rotY: Math.PI / 2 },
    ];
    const rampMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45 });
    for (const r of ramps) {
      const rampMesh = new THREE.Mesh(
        new RoundedBoxGeometry(4.5, 0.35, 6.5, 2, 0.1),
        rampMat
      );
      rampMesh.position.set(r.x, 0.68, r.z);
      rampMesh.rotation.y = r.rotY;
      rampMesh.rotateX(-0.23);
      rampMesh.castShadow = true;
      rampMesh.receiveShadow = true;
      scene.add(rampMesh);
    }

    // 3. Human-Edge Cores (Collectibles)
    const cores: HumanCore[] = [];
    const coreCoords = [
      [0, -28], [0, 28], [-34, 0], [34, 0], [-36, 26], [36, 26],
    ];
    for (let i = 0; i < coreCoords.length; i++) {
      const [cx, cz] = coreCoords[i];
      const cg = new THREE.Group();
      const gem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.75, 0),
        new THREE.MeshStandardMaterial({
          color: 0x10b981,
          emissive: 0x059669,
          emissiveIntensity: 0.65,
          roughness: 0.2,
        })
      );
      gem.position.y = 1.1;
      gem.castShadow = true;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.1, 0.06, 8, 24),
        new THREE.MeshBasicMaterial({ color: 0x10b981 })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.08;
      cg.add(gem, ring);
      cg.position.set(cx, 0, cz);
      scene.add(cg);
      cores.push({ mesh: cg, x: cx, z: cz, active: true, respawnTimer: 0, phase: i });
    }

    // 4. Sky-Beam Mesh (for dramatic Model Drops!)
    const skyBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(1.8, 2.4, 38, 20, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
      })
    );
    skyBeam.visible = false;
    scene.add(skyBeam);
    let skyBeamTimer = 0;

    // 5. Rover + Orbiting Co-Pilot Wingmen
    const rover = createBuilderRover();
    rover.group.position.set(0, 0, 22);
    scene.add(rover.group);

    const copilots: THREE.Group[] = [];
    const rogueDrones: RogueDrone[] = [];
    const shockwaves: Shockwave[] = [];
    const props: PhysicsProp[] = [];
    const stations: StationRuntime[] = [];

    const spawnShatter = (x: number, z: number, colorHex: number) => {
      const geo = new RoundedBoxGeometry(0.8, 0.8, 0.8, 2, 0.14);
      const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.45 });
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2 + Math.random() * 0.3;
        const spd = 6 + Math.random() * 7;
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, 1.8, z);
        m.castShadow = true;
        scene.add(m);
        props.push({
          mesh: m,
          x,
          y: 1.8,
          z,
          vx: Math.cos(ang) * spd,
          vy: 5 + Math.random() * 5,
          vz: Math.sin(ang) * spd,
          rx: Math.random() * 2,
          rz: Math.random() * 2,
          halfH: 0.42,
        });
      }
    };

    const spawnShockwave = (x: number, z: number, colorHex: number) => {
      const m = new THREE.Mesh(
        new THREE.TorusGeometry(1.5, 0.18, 10, 32),
        new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.9 })
      );
      m.rotation.x = Math.PI / 2;
      m.position.set(x, 0.35, z);
      scene.add(m);
      shockwaves.push({ mesh: m, life: 1.0 });
    };

    // Load Role Stations dynamically from /api/aiproof
    (async () => {
      let data: RoleCityResponse;
      try {
        const res = await fetch("/api/aiproof", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "generate_role_city", role }),
        });
        data = await res.json();
      } catch {
        return;
      }
      if (disposed) return;

      setWaveBrief(data.waveBrief);
      data.stations.forEach((st, idx) => {
        const c = STATION_COORDS[idx % STATION_COORDS.length];
        const runtime = buildStation(st, c.x, c.z);
        scene.add(runtime.group);
        stations.push(runtime);
      });
    })();

    // Game Simulation State
    const car = { x: 0, y: 0, z: 22, vy: 0, angle: Math.PI, speed: 0, boost: 100 };
    const keys = new Set<string>();
    let curScore = 0;
    let curCores = 1;
    let curEvolved = 0;
    let curCopilots = 0;
    let countdown = 90;
    let modelDropTimer = 4.0; // first Model Drop hits 4s in!
    let ended = false;

    const triggerModelDrop = () => {
      const candidates = stations.filter((s) => s.status === "vulnerable");
      if (candidates.length === 0) return;
      const target = candidates[Math.floor(Math.random() * candidates.length)];

      // Dramatic Sky-Beam!
      skyBeam.position.set(target.x, 19, target.z);
      skyBeam.visible = true;
      skyBeamTimer = 1.6;
      sfx.playAlert();
      setAlertBanner(`Model Drop! "${target.def.taskName}" threatened: ${target.def.aiThreatNote}`);

      // Spawn Rogue Automation Drone
      const droneMesh = createDroneMesh(false);
      droneMesh.position.set(target.x, 1.5, target.z + (target.z < 0 ? 4.5 : -4.5));
      scene.add(droneMesh);
      rogueDrones.push({
        mesh: droneMesh,
        x: droneMesh.position.x,
        z: droneMesh.position.z,
        vx: 0,
        vz: 0,
        phase: Math.random() * 6,
      });
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === "INPUT") return;
      const k = e.key.toLowerCase();
      if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", "shift"].includes(k)) {
        e.preventDefault();
        keys.add(k);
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

    let lastTime = performance.now();
    let uiAcc = 0;

    const animate = (now: number) => {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);

      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (!ended) {
        countdown = Math.max(0, countdown - dt);
        modelDropTimer -= dt;
        if (modelDropTimer <= 0 && stations.length > 0) {
          modelDropTimer = 14;
          triggerModelDrop();
        }

        if (countdown <= 0) {
          ended = true;
          sfx.playWin();
          const evolvedTasks = stations.filter((s) => s.status === "evolved").map((s) => s.def.taskName);
          const lostTasks = stations.filter((s) => s.status !== "evolved").map((s) => s.def.taskName);
          const finalScore = Math.round(curScore + curEvolved * 250 + curCopilots * 150);
          setRunEnded({
            score: finalScore,
            evolvedTasks,
            lostTasks,
            copilotsCount: curCopilots,
          });
          fetch("/api/aiproof", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "generate_blueprint",
              role,
              evolvedTasks,
              lostTasks,
              copilotsCount: curCopilots,
              score: finalScore,
            }),
          })
            .then((r) => r.json())
            .then((bp) => {
              if (!disposed) setBlueprint(bp);
            })
            .catch(() => {});
        }
      }

      if (skyBeamTimer > 0) {
        skyBeamTimer -= dt;
        if (skyBeamTimer <= 0) skyBeam.visible = false;
      }

      // Rover Driving + Boost + Ramps
      const boosting = keys.has("shift") && car.boost > 1;
      if (boosting) car.boost = Math.max(0, car.boost - 30 * dt);
      else car.boost = Math.min(100, car.boost + 11 * dt);

      const accel = boosting ? 33 : 22;
      const maxSpeed = boosting ? 29 : 18;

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
      for (const s of stations) {
        if (Math.abs(nx - s.x) < 4.4 && Math.abs(nz - s.z) < 4.4) {
          blocked = true;
          car.speed *= -0.35;
          break;
        }
      }
      if (!blocked) {
        car.x = nx;
        car.z = nz;
      }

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
      rover.dish.rotation.y += dt * 3;
      for (const w of rover.wheels) w.rotation.x += car.speed * dt * 1.8;

      // Orbiting Co-Pilot Wingmen around Rover!
      copilots.forEach((cp, idx) => {
        const ang = now * 0.0028 + (idx / copilots.length) * Math.PI * 2;
        cp.position.set(
          car.x + Math.cos(ang) * 3.0,
          2.2 + Math.sin(now * 0.005 + idx) * 0.25,
          car.z + Math.sin(ang) * 3.0
        );
        cp.rotation.y = -ang;
      });

      // Human-Edge Cores Pickup
      for (const c of cores) {
        c.phase += dt * 3;
        if (c.active) {
          c.mesh.rotation.y += dt * 2.2;
          c.mesh.position.y = Math.sin(c.phase) * 0.25;
          if (Math.hypot(car.x - c.x, car.z - c.z) < 2.2) {
            c.active = false;
            c.mesh.visible = false;
            c.respawnTimer = 10;
            curCores += 1;
            curScore += 100;
            car.boost = Math.min(100, car.boost + 30);
            sfx.playChaiGrab();
            setCoresHeld(curCores);
            setScore(curScore);
          }
        } else {
          c.respawnTimer -= dt;
          if (c.respawnTimer <= 0) {
            c.active = true;
            c.mesh.visible = true;
          }
        }
      }

      // Station Evolution Check (The Co-Pilot Flip!)
      for (const s of stations) {
        const padZ = s.z + (s.z < 0 ? 5.9 : -5.9);
        if (
          s.status !== "evolved" &&
          curCores > 0 &&
          Math.hypot(car.x - s.x, car.z - padZ) < 4.2
        ) {
          curCores -= 1;
          s.status = "evolved";
          curEvolved += 1;
          curScore += 400;
          sfx.playDeflectSuccess();

          s.windowMat.color.setHex(0x4ade80);
          s.windowMat.emissive.setHex(0x16a34a);
          (s.beaconMesh.material as THREE.MeshStandardMaterial).color.setHex(0x22c55e);
          (s.beaconMesh.material as THREE.MeshStandardMaterial).emissive.setHex(0x16a34a);
          (s.padMesh.material as THREE.MeshStandardMaterial).color.setHex(0x22c55e);

          spawnShockwave(s.x, s.z, 0x10b981);

          // Spawn an Orbiting Co-Pilot Wingman Drone!
          const wingman = createDroneMesh(true);
          scene.add(wingman);
          copilots.push(wingman);
          curCopilots = copilots.length;

          setCoresHeld(curCores);
          setEvolvedCount(curEvolved);
          setCopilotsCount(curCopilots);
          setScore(curScore);
          setAlertBanner(
            `Evolved "${s.def.taskName}" → ${s.def.humanUpgrade}! +1 AI Co-Pilot Wingman!`
          );
        }
      }

      // Rogue Drones Chase + Co-Pilot Zap!
      for (let i = rogueDrones.length - 1; i >= 0; i--) {
        const d = rogueDrones[i];
        d.phase += dt * 4;
        const dx = car.x - d.x;
        const dz = car.z - d.z;
        const dist = Math.hypot(dx, dz) || 1;
        d.x += (dx / dist) * 6.5 * dt;
        d.z += (dz / dist) * 6.5 * dt;
        d.mesh.position.set(d.x, 1.5 + Math.sin(d.phase) * 0.3, d.z);
        d.mesh.rotation.y += dt * 4;

        // If player has Co-Pilots & boosts near Rogue Drone -> Shatter & Convert!
        if (dist < (curCopilots > 0 ? 4.2 : 2.0) && (curCopilots > 0 || boosting)) {
          scene.remove(d.mesh);
          rogueDrones.splice(i, 1);
          spawnShatter(d.x, d.z, 0xef4444);
          spawnShockwave(d.x, d.z, 0x38bdf8);
          curScore += 180;
          setScore(curScore);
          sfx.playDeflectFail();
          continue;
        }

        if (dist < 1.8) {
          car.speed *= -0.5;
          car.boost = Math.max(0, car.boost - 25);
          scene.remove(d.mesh);
          rogueDrones.splice(i, 1);
          spawnShatter(d.x, d.z, 0xef4444);
          sfx.playDeflectFail();
        }
      }

      // Shockwaves & Shatter Physics
      for (let i = shockwaves.length - 1; i >= 0; i--) {
        const sw = shockwaves[i];
        sw.life -= dt * 1.4;
        const sc = 1 + (1 - sw.life) * 8;
        sw.mesh.scale.set(sc, sc, 1);
        (sw.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, sw.life);
        if (sw.life <= 0) {
          scene.remove(sw.mesh);
          shockwaves.splice(i, 1);
        }
      }

      for (const p of props) {
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        p.y = Math.max(p.halfH, p.y + p.vy * dt);
        if (p.y > p.halfH) p.vy -= 16 * dt;
        else p.vy = 0;
        p.vx *= Math.pow(0.08, dt);
        p.vz *= Math.pow(0.08, dt);
        p.mesh.position.set(p.x, p.y, p.z);
        p.mesh.rotation.set(p.rx, 0, p.rz);
      }

      // Chase Camera
      const camOffsetX = -Math.sin(car.angle) * 12.5;
      const camOffsetZ = -Math.cos(car.angle) * 12.5;
      camera.position.x += (car.x + camOffsetX - camera.position.x) * Math.min(1, dt * 4.8);
      camera.position.y += (8.8 + car.y * 0.5 - camera.position.y) * Math.min(1, dt * 4.8);
      camera.position.z += (car.z + camOffsetZ - camera.position.z) * Math.min(1, dt * 4.8);
      camera.lookAt(car.x + Math.sin(car.angle) * 3.5, 1.8 + car.y * 0.4, car.z + Math.cos(car.angle) * 3.5);

      uiAcc += dt;
      if (uiAcc >= 0.12) {
        uiAcc = 0;
        setTimeLeft(Math.ceil(countdown));
        setBoostFuel(Math.round(car.boost));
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
  }, [role, runId]);

  const restartWithRole = (newRole: string) => {
    setRole(newRole);
    setRunEnded(null);
    setBlueprint(null);
    setPosted(false);
    setScore(0);
    setTimeLeft(90);
    setCoresHeld(1);
    setEvolvedCount(0);
    setCopilotsCount(0);
    setShowRoleModal(false);
    setRunId((r) => r + 1);
  };

  const handlePostScore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!runEnded || posted || nickname.trim().length < 2) return;
    const res = await fetch("/api/leaderboard", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nickname: nickname.trim(),
        mode: "daily",
        score: runEnded.score,
        batteryRemaining: boostFuel,
        deflectionsCount: runEnded.evolvedTasks.length,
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

      {/* Top-Left Brand + Role Selector */}
      <div className="absolute top-4 left-4 z-20 flex items-center gap-2 flex-wrap">
        <div className="flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-[#1E1B18]/90 text-[#FAF6F0] backdrop-blur-sm shadow-md">
          <ShieldCheck className="w-4 h-4 text-[#4ADE80]" />
          <span className="text-xs font-bold">AI-PROOF • {role}</span>
        </div>

        <button
          onClick={() => setShowRoleModal(true)}
          className="px-3.5 py-2 rounded-2xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold flex items-center gap-1.5 shadow-md cursor-pointer"
        >
          <Briefcase className="w-3.5 h-3.5" />
          <span>Switch Role / Job</span>
        </button>
      </div>

      {/* Top-Right Stats */}
      <div className="absolute top-4 right-4 z-20 flex items-center gap-2 flex-wrap">
        <div className="px-3 py-2 rounded-2xl bg-[#FFFDF9]/92 border border-[#E2D8C8] text-xs font-bold text-[#1E1B18] flex items-center gap-1.5 shadow-sm">
          <Timer className="w-3.5 h-3.5 text-[#D94E34]" />
          <span>{timeLeft}s</span>
        </div>
        <div className="px-3 py-2 rounded-2xl bg-[#FFFDF9]/92 border border-[#E2D8C8] text-xs font-bold text-[#1E1B18] flex items-center gap-1.5 shadow-sm">
          <Sparkles className="w-3.5 h-3.5 text-[#10B981]" />
          <span>Human Cores: {coresHeld}</span>
        </div>
        <div className="px-3 py-2 rounded-2xl bg-[#FFFDF9]/92 border border-[#E2D8C8] text-xs font-bold text-[#1E1B18] flex items-center gap-1.5 shadow-sm">
          <Cpu className="w-3.5 h-3.5 text-[#2563EB]" />
          <span>Wingmen: {copilotsCount}</span>
        </div>
        <div className="px-3 py-2 rounded-2xl bg-[#FFFDF9]/92 border border-[#E2D8C8] text-xs font-bold text-[#1E1B18] flex items-center gap-1.5 shadow-sm">
          <Flame className="w-3.5 h-3.5 text-[#2F855A]" />
          <span>Evolved: {evolvedCount}/6</span>
        </div>
        <div className="px-3 py-2 rounded-2xl bg-[#FFFDF9]/92 border border-[#E2D8C8] text-xs font-bold text-[#1E1B18] flex items-center gap-1.5 shadow-sm">
          <Zap className="w-3.5 h-3.5 text-[#F59E0B]" />
          <span>{boostFuel}%</span>
        </div>
        <div className="px-3 py-2 rounded-2xl bg-[#FFFDF9]/92 border border-[#E2D8C8] text-xs font-bold text-[#1E1B18] flex items-center gap-1.5 shadow-sm">
          <Trophy className="w-3.5 h-3.5 text-[#B86B28]" />
          <span>{score}</span>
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

      {/* Live Disruption / Evolution Banner */}
      {alertBanner && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-20 max-w-lg px-4 py-2.5 rounded-2xl bg-[#1E1B18]/90 text-[#FAF6F0] text-xs font-semibold shadow-xl text-center">
          {alertBanner}
        </div>
      )}

      {/* Brief & Controls Footer */}
      <div className="absolute bottom-4 left-16 z-20 flex flex-wrap items-center gap-2">
        <div className="px-3.5 py-2 rounded-2xl bg-[#1E1B18]/82 text-[#FAF6F0] text-xs font-medium backdrop-blur-sm">
          <strong>WASD / Arrows</strong> Drive • <strong>Shift</strong> Boost •
          Grab Green Cores → Drive onto Orange Pads to Evolve!
        </div>
        <div className="hidden md:block px-3.5 py-2 rounded-2xl bg-[#FFFDF9]/88 text-[#1E1B18] text-xs font-medium border border-[#E2D8C8]">
          {waveBrief}
        </div>
      </div>

      {/* Role Selector Modal */}
      {showRoleModal && (
        <div className="absolute inset-0 z-30 bg-[#1E1B18]/55 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#FFFDF9] border border-[#E2D8C8] rounded-3xl p-6 shadow-2xl flex flex-col gap-4">
            <h3 className="text-lg font-bold text-[#1E1B18]">
              Choose or Type Your Real Role
            </h3>
            <div className="grid grid-cols-2 gap-2">
              {["CS Student", "Junior Frontend Dev", "Product Designer", "Data Analyst"].map((preset) => (
                <button
                  key={preset}
                  onClick={() => restartWithRole(preset)}
                  className="px-3 py-2.5 rounded-xl bg-[#F2ECE1] hover:bg-[#1E1B18] hover:text-white text-xs font-bold text-[#1E1B18] transition-colors cursor-pointer"
                >
                  {preset}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (customRoleInput.trim().length >= 2) {
                  restartWithRole(customRoleInput.trim());
                }
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={customRoleInput}
                onChange={(e) => setCustomRoleInput(e.target.value)}
                placeholder="Or type any role (e.g. Video Editor)..."
                maxLength={50}
                className="flex-1 px-3 py-2 rounded-xl border border-[#DDD4C2] text-sm"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#2563EB] text-white text-xs font-bold cursor-pointer"
              >
                Spawn
              </button>
            </form>
            <button
              onClick={() => setShowRoleModal(false)}
              className="text-xs text-[#6B6257] hover:text-[#1E1B18] cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* End-of-Run Personalized AI-Proof Blueprint */}
      {runEnded && (
        <div className="absolute inset-0 z-30 bg-[#1E1B18]/60 flex items-center justify-center p-4">
          <div className="w-full max-w-lg max-h-[88vh] overflow-y-auto bg-[#FFFDF9] border border-[#E2D8C8] rounded-3xl p-6 shadow-2xl flex flex-col gap-4">
            <h2 className="text-xl font-bold text-[#1E1B18]">
              AI-Proof Report: {role}
            </h2>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="bg-[#F6F1E7] rounded-xl p-2.5">
                <div className="text-[11px] text-[#6B6257]">Score</div>
                <div className="text-lg font-bold">{runEnded.score}</div>
              </div>
              <div className="bg-[#F6F1E7] rounded-xl p-2.5">
                <div className="text-[11px] text-[#6B6257]">Skills Evolved</div>
                <div className="text-lg font-bold text-[#2F855A]">
                  {runEnded.evolvedTasks.length}/6
                </div>
              </div>
              <div className="bg-[#F6F1E7] rounded-xl p-2.5">
                <div className="text-[11px] text-[#6B6257]">AI Wingmen</div>
                <div className="text-lg font-bold text-[#2563EB]">
                  {runEnded.copilotsCount}
                </div>
              </div>
            </div>

            {blueprint ? (
              <div className="bg-[#EAF6ED] border border-[#9FD3AD] rounded-2xl p-4 flex flex-col gap-2">
                <div className="text-xs font-bold text-[#1D4E2B]">
                  {blueprint.headline}
                </div>
                <ul className="text-xs text-[#1E1B18] list-disc pl-4 space-y-1">
                  {blueprint.steps.map((st, idx) => (
                    <li key={idx}>{st}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="text-xs text-[#6B6257]">
                Generating your personalized AI-Proof Blueprint...
              </div>
            )}

            {!posted ? (
              <form onSubmit={handlePostScore} className="flex gap-2">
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
                  Post Score
                </button>
              </form>
            ) : (
              <div className="text-xs font-semibold text-[#2F855A]">
                Score posted!
              </div>
            )}

            {board.length > 0 && (
              <div className="text-xs border-t border-[#ECE4D4] pt-2">
                <div className="font-bold text-[#6B6257] mb-1">Leaderboard</div>
                {board.slice(0, 4).map((b, i) => (
                  <div key={b.id} className="flex justify-between py-0.5">
                    <span>#{i + 1} {b.nickname}</span>
                    <span className="font-mono font-bold">{b.score}</span>
                  </div>
                ))}
              </div>
            )}

            <button
              onClick={() => restartWithRole(role)}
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
