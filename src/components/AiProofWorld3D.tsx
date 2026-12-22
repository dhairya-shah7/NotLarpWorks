"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  Briefcase,
  Cpu,
  Flame,
  Heart,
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

interface RogueAgent {
  mesh: THREE.Group;
  x: number;
  z: number;
  speed: number;
  phase: number;
  hitCooldown: number;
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

function createMetropolisRoadTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext("2d")!;

  // Clean Light-Cyber Ice/Silver Grid Floor (Mirror's Edge + Tron)
  ctx.fillStyle = "#E8F1F8";
  ctx.fillRect(0, 0, 1024, 1024);

  // Crisp cyan Tron circuit grid lines
  ctx.strokeStyle = "rgba(14, 165, 233, 0.22)";
  ctx.lineWidth = 2;
  for (let i = 0; i <= 1024; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 1024);
    ctx.moveTo(0, i);
    ctx.lineTo(1024, i);
    ctx.stroke();
  }

  // Sleek slate-silver avenues with glowing cyan curbs
  ctx.fillStyle = "#CBD5E1";
  ctx.fillRect(452, 0, 120, 1024);
  ctx.fillRect(0, 452, 1024, 120);
  ctx.fillRect(220, 80, 76, 864);
  ctx.fillRect(728, 80, 76, 864);
  ctx.fillRect(80, 220, 864, 76);
  ctx.fillRect(80, 728, 864, 76);

  // Glowing cyan Tron lane dividers
  ctx.fillStyle = "#0284C7";
  for (let i = 18; i < 1024; i += 48) {
    if (i > 445 && i < 579) continue;
    ctx.fillRect(509, i, 5, 24);
    ctx.fillRect(i, 509, 24, 5);
  }

  ctx.strokeStyle = "#0EA5E9";
  ctx.lineWidth = 6;
  ctx.strokeRect(80, 80, 864, 864);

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

  ctx.fillStyle = "#090D14";
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = "#38BDF8";
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 500, 148);

  ctx.fillStyle = "#F8FAFC";
  ctx.font = "bold 32px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(title.slice(0, 24), 256, 68);

  ctx.fillStyle = "#4ADE80";
  ctx.font = "600 20px system-ui, sans-serif";
  ctx.fillText(`UPGRADE → ${sub.slice(0, 26)}`, 256, 118);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildSkyscraperStation(
  def: RoleStationDef,
  x: number,
  z: number
): StationRuntime {
  const group = new THREE.Group();
  group.position.set(x, 0, z);

  // Clean white-titanium podium
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(9.2, 1.0, 9.2),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4, metalness: 0.25 })
  );
  base.position.y = 0.5;
  base.receiveShadow = true;
  base.castShadow = true;
  group.add(base);

  // Sleek Light-Cyber Glass Tower with Tron Edge Wireframe
  const height = 13 + (Math.abs(x + z) % 3) * 3.5;
  const towerGeo = new THREE.BoxGeometry(6.8, height, 6.8);
  const body = new THREE.Mesh(
    towerGeo,
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25, metalness: 0.2 })
  );
  body.position.y = height / 2 + 1.0;
  body.castShadow = true;
  body.receiveShadow = true;

  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(towerGeo),
    new THREE.LineBasicMaterial({ color: 0x0284c7 })
  );
  edges.position.copy(body.position);
  group.add(body, edges);

  // Glass curtain-wall window strips
  const windowMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.65,
    roughness: 0.15,
    metalness: 0.4,
  });

  const floors = Math.floor(height / 2.0);
  for (let row = 0; row < floors; row++) {
    for (let col = -1; col <= 1; col++) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.9, 0.18), windowMat);
      win.position.set(col * 1.9, 2.5 + row * 1.95, 3.42);
      group.add(win);
    }
  }

  // Rooftop mechanical unit + antenna spire
  const mech = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 1.2, 4.2),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6, metalness: 0.4 })
  );
  mech.position.y = height + 1.6;
  group.add(mech);

  const spire = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.16, 4.5, 8),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.8 })
  );
  spire.position.y = height + 4.2;
  group.add(spire);

  const beaconMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 16, 16),
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.5,
    })
  );
  beaconMesh.position.y = height + 6.5;
  group.add(beaconMesh);

  // Digital Billboard Sign
  const signTex = createSignTexture(def.taskName, def.humanUpgrade);
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(6.6, 2.0, 0.25),
    new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.3 })
  );
  sign.position.set(0, 8.2, 3.55);
  group.add(sign);

  // Glowing Upgrade Zone Pad
  const padZ = z < 0 ? 7.4 : -7.4;
  const padMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(3.0, 3.2, 0.16, 32),
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.6,
      roughness: 0.3,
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

function createInterceptorRover(): {
  group: THREE.Group;
  wheels: THREE.Mesh[];
  radar: THREE.Group;
} {
  const group = new THREE.Group();

  // Sharp angular cyber-interceptor body
  const chassis = new THREE.Mesh(
    new THREE.BoxGeometry(1.85, 0.58, 3.2),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.3, metalness: 0.65 })
  );
  chassis.position.y = 0.62;
  chassis.castShadow = true;
  group.add(chassis);

  // Sloped armored canopy
  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(1.38, 0.52, 1.55),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15, metalness: 0.85 })
  );
  cabin.position.set(0, 1.12, -0.2);
  cabin.castShadow = true;
  group.add(cabin);

  // Cyan LED lightbar on front
  const lightbar = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 0.14, 0.14),
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.8,
    })
  );
  lightbar.position.set(0, 0.66, 1.6);
  group.add(lightbar);

  // Tail light strip
  const tailbar = new THREE.Mesh(
    new THREE.BoxGeometry(1.5, 0.12, 0.12),
    new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 1.5,
    })
  );
  tailbar.position.set(0, 0.68, -1.6);
  group.add(tailbar);

  // Rotating roof scanner
  const radar = new THREE.Group();
  radar.position.set(0, 1.55, -0.25);
  const bar = new THREE.Mesh(
    new THREE.BoxGeometry(0.95, 0.12, 0.2),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.9 })
  );
  radar.add(bar);
  group.add(radar);

  const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.34, 20);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x090d14, roughness: 0.85 });
  const wheels: THREE.Mesh[] = [];
  for (const [wx, wy, wz] of [
    [-1.02, 0.42, 1.05],
    [1.02, 0.42, 1.05],
    [-1.02, 0.42, -1.05],
    [1.02, 0.42, -1.05],
  ]) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(wx, wy, wz);
    w.castShadow = true;
    group.add(w);
    wheels.push(w);
  }

  return { group, wheels, radar };
}

function createHunterAgentMesh(isCopilot: boolean): THREE.Group {
  const g = new THREE.Group();
  const color = isCopilot ? 0x10b981 : 0xef4444;

  // Sharp angular diamond interceptor drone
  const core = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.68, 0),
    new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: 0.85,
      metalness: 0.6,
      roughness: 0.2,
    })
  );
  core.castShadow = true;

  const wing = new THREE.Mesh(
    new THREE.BoxGeometry(1.75, 0.1, 0.45),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.8, roughness: 0.3 })
  );

  g.add(core, wing);
  return g;
}

const STATION_COORDS = [
  { x: -30, z: -30 },
  { x: 30, z: -30 },
  { x: -30, z: 30 },
  { x: 30, z: 30 },
  { x: -72, z: -30 },
  { x: 72, z: -30 },
];

export default function AiProofWorld3D() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const radarCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [role, setRole] = useState("CS Student");
  const [customRoleInput, setCustomRoleInput] = useState("");
  const [showRoleModal, setShowRoleModal] = useState(false);
  const [runId, setRunId] = useState(1);

  const [waveBrief, setWaveBrief] = useState(
    "Collect Green Cores → Rescue & Evolve Towers → Scale Wingman Save Chance (10% → 50%)!"
  );
  const [score, setScore] = useState(0);
  const [integrity, setIntegrity] = useState(100);
  const [timeLeft, setTimeLeft] = useState(90);
  const [coresHeld, setCoresHeld] = useState(1);
  const [evolvedCount, setEvolvedCount] = useState(0);
  const [wingmanChancePct, setWingmanChancePct] = useState(0);
  const [boostFuel, setBoostFuel] = useState(100);
  const [alertBanner, setAlertBanner] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);

  const [runEnded, setRunEnded] = useState<{
    survived: boolean;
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
    const t = setTimeout(() => setAlertBanner(null), 3200);
    return () => clearTimeout(t);
  }, [alertBanner]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;

    // 1. Light Cyber-Tron Scene
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xdbeafe);
    scene.fog = new THREE.Fog(0xdbeafe, 75, 200);

    const camera = new THREE.PerspectiveCamera(
      50,
      container.clientWidth / container.clientHeight,
      0.1,
      280
    );

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.38;

    const hemi = new THREE.HemisphereLight(0xffffff, 0x93c5fd, 0.72);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffffff, 1.1);
    sun.position.set(48, 72, 40);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 5;
    sun.shadow.camera.far = 200;
    const sd = 85;
    sun.shadow.camera.left = -sd;
    sun.shadow.camera.right = sd;
    sun.shadow.camera.top = sd;
    sun.shadow.camera.bottom = -sd;
    sun.shadow.bias = -0.0005;
    scene.add(sun);

    // 2. Vast 220x220 Metropolis Ground + Background Skyscraper Ring
    const roadTex = createMetropolisRoadTexture();
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(220, 220),
      new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.8, metalness: 0.15 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    // Light-Cyber Skyline Perimeter Towers with Tron Edge Outlines
    const bgMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45, metalness: 0.2 });
    const bgEdgeMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45 });
    for (let i = 0; i < 28; i++) {
      const ang = (i / 28) * Math.PI * 2;
      const dist = 108 + (i % 3) * 14;
      const h = 18 + (i % 6) * 6;
      const tGeo = new THREE.BoxGeometry(10 + (i % 3) * 3, h, 10 + (i % 2) * 3);
      const tower = new THREE.Mesh(tGeo, bgMat);
      tower.position.set(Math.cos(ang) * dist, h / 2, Math.sin(ang) * dist);
      const tEdge = new THREE.LineSegments(new THREE.EdgesGeometry(tGeo), bgEdgeMat);
      tEdge.position.copy(tower.position);
      scene.add(tower, tEdge);
    }

    // 6 Steel Jump Ramps across the avenues
    const ramps = [
      { x: 0, z: -18, rotY: Math.PI },
      { x: 0, z: 18, rotY: 0 },
      { x: -18, z: 0, rotY: -Math.PI / 2 },
      { x: 18, z: 0, rotY: Math.PI / 2 },
      { x: -48, z: 0, rotY: -Math.PI / 2 },
      { x: 48, z: 0, rotY: Math.PI / 2 },
    ];
    const rampMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      roughness: 0.35,
      metalness: 0.4,
    });
    for (const r of ramps) {
      const rampMesh = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.35, 7.5), rampMat);
      rampMesh.position.set(r.x, 0.72, r.z);
      rampMesh.rotation.y = r.rotY;
      rampMesh.rotateX(-0.22);
      rampMesh.castShadow = true;
      rampMesh.receiveShadow = true;
      scene.add(rampMesh);
    }

    // Industrial Streetlamps
    for (const [lx, lz] of [
      [-11, -36], [11, -36], [-11, 36], [11, 36],
      [-36, -11], [36, -11], [-36, 11], [36, 11],
      [-60, -11], [60, -11], [-60, 11], [60, 11],
    ]) {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.14, 0.2, 6.2, 10),
        new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7 })
      );
      pole.position.set(lx, 3.1, lz);
      pole.castShadow = true;
      const bulb = new THREE.Mesh(
        new THREE.BoxGeometry(0.7, 0.22, 0.4),
        new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 1.6 })
      );
      bulb.position.set(lx, 6.25, lz);
      scene.add(pole, bulb);
    }

    // 3. Human-Edge Cores across the vast map
    const cores: HumanCore[] = [];
    for (const [cx, cz] of [
      [0, -40], [0, 40], [-44, 0], [44, 0], [-56, 36], [56, 36], [-56, -54], [56, -54],
    ]) {
      const cg = new THREE.Group();
      const gem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.85, 0),
        new THREE.MeshStandardMaterial({
          color: 0x10b981,
          emissive: 0x10b981,
          emissiveIntensity: 0.9,
          roughness: 0.15,
        })
      );
      gem.position.y = 1.2;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.3, 0.08, 8, 24),
        new THREE.MeshBasicMaterial({ color: 0x34d399 })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.08;
      cg.add(gem, ring);
      cg.position.set(cx, 0, cz);
      scene.add(cg);
      cores.push({ mesh: cg, x: cx, z: cz, active: true, respawnTimer: 0, phase: cx });
    }

    // Sky-Beam
    const skyBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(2.0, 2.8, 52, 20, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.5,
        side: THREE.DoubleSide,
      })
    );
    skyBeam.visible = false;
    scene.add(skyBeam);
    let skyBeamTimer = 0;

    // 4. Interceptor Rover + Orbiting Co-Pilot Wingmen
    const rover = createInterceptorRover();
    rover.group.position.set(0, 0, 28);
    scene.add(rover.group);

    // Tron Light-Cycle Ribbon Trail behind Rover
    const TRAIL_LEN = 36;
    const trailPts: THREE.Vector3[] = Array.from(
      { length: TRAIL_LEN },
      () => new THREE.Vector3(0, 0.35, 28)
    );
    const trailGeo = new THREE.BufferGeometry().setFromPoints(trailPts);
    const trailLine = new THREE.Line(
      trailGeo,
      new THREE.LineBasicMaterial({ color: 0x0ea5e9, linewidth: 2 })
    );
    scene.add(trailLine);

    const copilots: THREE.Group[] = [];
    const rogueAgents: RogueAgent[] = [];
    const shockwaves: Shockwave[] = [];
    const props: PhysicsProp[] = [];
    const stations: StationRuntime[] = [];

    const spawnShatter = (x: number, z: number, colorHex: number) => {
      const geo = new THREE.BoxGeometry(0.75, 0.75, 0.75);
      const mat = new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.4 });
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2 + Math.random() * 0.3;
        const spd = 7 + Math.random() * 9;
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
          vy: 5 + Math.random() * 6,
          vz: Math.sin(ang) * spd,
          rx: Math.random() * 2,
          rz: Math.random() * 2,
          halfH: 0.4,
        });
      }
    };

    const spawnShockwave = (x: number, z: number, colorHex: number) => {
      const m = new THREE.Mesh(
        new THREE.TorusGeometry(1.6, 0.2, 10, 32),
        new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.9 })
      );
      m.rotation.x = Math.PI / 2;
      m.position.set(x, 0.4, z);
      scene.add(m);
      shockwaves.push({ mesh: m, life: 1.0 });
    };

    // Load Role Stations from /api/aiproof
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
        const runtime = buildSkyscraperStation(st, c.x, c.z);
        scene.add(runtime.group);
        stations.push(runtime);
      });
    })();

    const car = { x: 0, y: 0, z: 28, vy: 0, angle: Math.PI, speed: 0, boost: 100 };
    const keys = new Set<string>();
    let curScore = 0;
    let curIntegrity = 100;
    let curCores = 1;
    let curEvolved = 0;
    let curCopilots = 0;
    let countdown = 90;
    let modelDropTimer = 2.5; // fast first attack!
    let ended = false;

    const finishGame = (survived: boolean) => {
      if (ended) return;
      ended = true;
      if (survived) sfx.playWin();
      else sfx.playDeflectFail();

      const evolvedTasks = stations.filter((s) => s.status === "evolved").map((s) => s.def.taskName);
      const lostTasks = stations.filter((s) => s.status !== "evolved").map((s) => s.def.taskName);
      const finalScore = Math.round(curScore + curEvolved * 250 + curCopilots * 150);
      setRunEnded({
        survived,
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
    };

    const triggerModelDrop = () => {
      const candidates = stations.filter((s) => s.status === "vulnerable");
      const target =
        candidates.length > 0
          ? candidates[Math.floor(Math.random() * candidates.length)]
          : stations[0];
      if (!target) return;

      // Corrupt/Automate vulnerable tower visually!
      if (target.status === "vulnerable") {
        target.status = "automated";
        target.windowMat.color.setHex(0xef4444);
        target.windowMat.emissive.setHex(0x991b1b);
        (target.beaconMesh.material as THREE.MeshStandardMaterial).color.setHex(0xef4444);
        (target.beaconMesh.material as THREE.MeshStandardMaterial).emissive.setHex(0xdc2626);
        (target.padMesh.material as THREE.MeshStandardMaterial).color.setHex(0xef4444);
      }

      skyBeam.position.set(target.x, 26, target.z);
      skyBeam.visible = true;
      skyBeamTimer = 1.4;
      sfx.playAlert();
      setAlertBanner(`AUTOMATED! "${target.def.taskName}" struck — AI Hunter launched!`);

      // Spawn FAST Hunter Agent (15.5..20 speed)
      const droneMesh = createHunterAgentMesh(false);
      droneMesh.position.set(target.x, 1.6, target.z + (target.z < 0 ? 5.5 : -5.5));
      scene.add(droneMesh);
      rogueAgents.push({
        mesh: droneMesh,
        x: droneMesh.position.x,
        z: droneMesh.position.z,
        speed: 15.5 + Math.random() * 4.5,
        phase: Math.random() * 6,
        hitCooldown: 0,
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
          modelDropTimer = 9.5; // fast wave cadence!
          triggerModelDrop();
        }
        if (countdown <= 0) {
          finishGame(true);
        }
      }

      if (skyBeamTimer > 0) {
        skyBeamTimer -= dt;
        if (skyBeamTimer <= 0) skyBeam.visible = false;
      }

      // Rover Controls (fast, responsive cyber-interceptor)
      const boosting = keys.has("shift") && car.boost > 1;
      if (boosting) car.boost = Math.max(0, car.boost - 28 * dt);
      else car.boost = Math.min(100, car.boost + 12 * dt);

      const accel = boosting ? 42 : 28;
      const maxSpeed = boosting ? 36 : 23;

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
        car.angle += steerInput * 2.7 * dt * (car.speed >= 0 ? 1 : -1);
      }

      const nx = clamp(car.x + Math.sin(car.angle) * car.speed * dt, -98, 98);
      const nz = clamp(car.z + Math.cos(car.angle) * car.speed * dt, -98, 98);

      let blocked = false;
      for (const s of stations) {
        if (Math.abs(nx - s.x) < 5.0 && Math.abs(nz - s.z) < 5.0) {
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
        if (Math.abs(car.x - r.x) < 2.8 && Math.abs(car.z - r.z) < 3.6 && car.y <= 0.1 && Math.abs(car.speed) > 8) {
          car.vy = Math.min(13, Math.abs(car.speed) * 0.5);
          sfx.playChaiGrab();
        }
      }
      if (car.y > 0 || car.vy > 0) {
        car.y += car.vy * dt;
        car.vy -= 24 * dt;
        if (car.y <= 0) {
          car.y = 0;
          car.vy = 0;
        }
      }

      rover.group.position.set(car.x, car.y, car.z);
      rover.group.rotation.y = car.angle;
      rover.group.rotation.x = car.y > 0 ? -car.vy * 0.035 : 0;
      rover.radar.rotation.y += dt * 4;
      for (const w of rover.wheels) w.rotation.x += car.speed * dt * 1.8;

      // Update Tron Light-Cycle Trail
      trailPts.pop();
      trailPts.unshift(new THREE.Vector3(car.x, car.y + 0.35, car.z));
      trailGeo.setFromPoints(trailPts);

      // Orbiting Co-Pilot Wingmen
      copilots.forEach((cp, idx) => {
        const ang = now * 0.0032 + (idx / copilots.length) * Math.PI * 2;
        cp.position.set(
          car.x + Math.cos(ang) * 3.4,
          2.3 + Math.sin(now * 0.005 + idx) * 0.25,
          car.z + Math.sin(ang) * 3.4
        );
        cp.rotation.y = -ang;
      });

      // Human-Edge Cores Pickup
      for (const c of cores) {
        c.phase += dt * 3;
        if (c.active) {
          c.mesh.rotation.y += dt * 2.4;
          c.mesh.position.y = Math.sin(c.phase) * 0.28;
          if (Math.hypot(car.x - c.x, car.z - c.z) < 2.5) {
            c.active = false;
            c.mesh.visible = false;
            c.respawnTimer = 9;
            curCores += 1;
            curScore += 100;
            car.boost = Math.min(100, car.boost + 35);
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

      // Station Evolution (Single Wingman + 10%->50% scaling save chance)
      for (const s of stations) {
        const padZ = s.z + (s.z < 0 ? 7.4 : -7.4);
        if (
          s.status !== "evolved" &&
          curCores > 0 &&
          Math.hypot(car.x - s.x, car.z - padZ) < 4.5
        ) {
          curCores -= 1;
          s.status = "evolved";
          curEvolved += 1;
          curScore += 450;
          sfx.playDeflectSuccess();

          s.windowMat.color.setHex(0x22c55e);
          s.windowMat.emissive.setHex(0x16a34a);
          (s.beaconMesh.material as THREE.MeshStandardMaterial).color.setHex(0x22c55e);
          (s.beaconMesh.material as THREE.MeshStandardMaterial).emissive.setHex(0x16a34a);
          (s.padMesh.material as THREE.MeshStandardMaterial).color.setHex(0x22c55e);

          spawnShockwave(s.x, s.z, 0x10b981);

          // Recruit 1 Wingman only (on first evolution)
          if (copilots.length === 0) {
            const wingman = createHunterAgentMesh(true);
            scene.add(wingman);
            copilots.push(wingman);
            curCopilots = 1;
          }

          const pct = Math.round(Math.min(0.5, 0.1 + (curScore / 2500) * 0.4) * 100);
          setCoresHeld(curCores);
          setEvolvedCount(curEvolved);
          setWingmanChancePct(pct);
          setScore(curScore);
          setAlertBanner(
            `Evolved "${s.def.taskName}" → ${s.def.humanUpgrade}! Wingman Save: ${pct}%`
          );
        }
      }

      // FAST Attacking AI Hunter Agents + Dynamic 10%-50% Wingman Save!
      for (let i = rogueAgents.length - 1; i >= 0; i--) {
        const d = rogueAgents[i];
        d.phase += dt * 5;
        d.hitCooldown = Math.max(0, d.hitCooldown - dt);

        const dx = car.x - d.x;
        const dz = car.z - d.z;
        const dist = Math.hypot(dx, dz) || 1;
        d.x += (dx / dist) * d.speed * dt;
        d.z += (dz / dist) * d.speed * dt;
        d.mesh.position.set(d.x, 1.5 + Math.sin(d.phase) * 0.35, d.z);
        d.mesh.rotation.y = Math.atan2(dx, dz);

        if (dist < 2.6 && d.hitCooldown <= 0 && !ended) {
          const saveProb =
            curCopilots > 0 ? Math.min(0.5, 0.1 + (curScore / 2500) * 0.4) : 0;
          const pctLabel = Math.round(saveProb * 100);
          const wingmanSaved = curCopilots > 0 && Math.random() < saveProb;

          if (wingmanSaved) {
            scene.remove(d.mesh);
            rogueAgents.splice(i, 1);
            spawnShatter(d.x, d.z, 0x10b981);
            spawnShockwave(d.x, d.z, 0x38bdf8);
            curScore += 200;
            setScore(curScore);
            setWingmanChancePct(Math.round(Math.min(0.5, 0.1 + (curScore / 2500) * 0.4) * 100));
            setAlertBanner(`Wingman Intercepted! (${pctLabel}% Save Triggered +200)`);
            sfx.playDeflectSuccess();
          } else {
            d.hitCooldown = 1.8;
            curIntegrity = clamp(curIntegrity - 25, 0, 100);
            car.speed *= -0.55;
            scene.remove(d.mesh);
            rogueAgents.splice(i, 1);
            spawnShatter(d.x, d.z, 0xef4444);
            setIntegrity(curIntegrity);
            setAlertBanner(
              curCopilots > 0
                ? `Wingman Missed (${pctLabel}% Roll)! Hunter Hit -25% Integrity!`
                : "AI Hunter Hit! -25% Integrity!"
            );
            sfx.playDeflectFail();
            if (curIntegrity <= 0) {
              finishGame(false);
            }
          }
        }
      }

      for (let i = shockwaves.length - 1; i >= 0; i--) {
        const sw = shockwaves[i];
        sw.life -= dt * 1.4;
        const sc = 1 + (1 - sw.life) * 9;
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
        if (p.y > p.halfH) p.vy -= 18 * dt;
        else p.vy = 0;
        p.vx *= Math.pow(0.08, dt);
        p.vz *= Math.pow(0.08, dt);
        p.mesh.position.set(p.x, p.y, p.z);
        p.mesh.rotation.set(p.rx, 0, p.rz);
      }

      // Low-angle Cyber Chase Camera
      const camOffsetX = -Math.sin(car.angle) * 14.5;
      const camOffsetZ = -Math.cos(car.angle) * 14.5;
      camera.position.x += (car.x + camOffsetX - camera.position.x) * Math.min(1, dt * 5.2);
      camera.position.y += (9.5 + car.y * 0.5 - camera.position.y) * Math.min(1, dt * 5.2);
      camera.position.z += (car.z + camOffsetZ - camera.position.z) * Math.min(1, dt * 5.2);
      camera.lookAt(car.x + Math.sin(car.angle) * 4, 2.0 + car.y * 0.4, car.z + Math.cos(car.angle) * 4);

      uiAcc += dt;
      if (uiAcc >= 0.12) {
        uiAcc = 0;
        setTimeLeft(Math.ceil(countdown));
        setBoostFuel(Math.round(car.boost));
        if (curCopilots > 0) {
          setWingmanChancePct(
            Math.round(Math.min(0.5, 0.1 + (curScore / 2500) * 0.4) * 100)
          );
        }

        // Draw Live Tron Mini-Radar
        const rc = radarCanvasRef.current;
        if (rc) {
          const rctx = rc.getContext("2d");
          if (rctx) {
            const S = 136;
            const toMap = (v: number) => ((v + 110) / 220) * S;
            rctx.clearRect(0, 0, S, S);
            rctx.fillStyle = "rgba(15, 23, 42, 0.88)";
            rctx.fillRect(0, 0, S, S);

            // Grid crosshairs
            rctx.strokeStyle = "rgba(56, 189, 248, 0.18)";
            rctx.lineWidth = 1;
            rctx.beginPath();
            rctx.moveTo(S / 2, 0);
            rctx.lineTo(S / 2, S);
            rctx.moveTo(0, S / 2);
            rctx.lineTo(S, S / 2);
            rctx.stroke();

            // Cores (emerald dots)
            for (const c of cores) {
              if (!c.active) continue;
              rctx.fillStyle = "#10B981";
              rctx.beginPath();
              rctx.arc(toMap(c.x), toMap(c.z), 2.5, 0, Math.PI * 2);
              rctx.fill();
            }

            // Stations (squares)
            for (const s of stations) {
              rctx.fillStyle =
                s.status === "evolved"
                  ? "#22C55E"
                  : s.status === "automated"
                  ? "#EF4444"
                  : "#F59E0B";
              rctx.fillRect(toMap(s.x) - 3.5, toMap(s.z) - 3.5, 7, 7);
            }

            // Fast AI Hunters (pulsing red)
            rctx.fillStyle = "#F87171";
            for (const d of rogueAgents) {
              rctx.beginPath();
              rctx.arc(toMap(d.x), toMap(d.z), 3, 0, Math.PI * 2);
              rctx.fill();
            }

            // Player Rover (bright cyan)
            rctx.fillStyle = "#38BDF8";
            rctx.beginPath();
            rctx.arc(toMap(car.x), toMap(car.z), 4, 0, Math.PI * 2);
            rctx.fill();
          }
        }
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
    setIntegrity(100);
    setTimeLeft(90);
    setCoresHeld(1);
    setEvolvedCount(0);
    setWingmanChancePct(0);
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
        batteryRemaining: integrity,
        deflectionsCount: runEnded.evolvedTasks.length,
        escaped: runEnded.survived,
      }),
    });
    if (res.ok) {
      setPosted(true);
      fetchBoard();
    }
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden select-none bg-[#DBEAFE]">
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Top-Left Brand + Role Selector */}
      <div className="absolute top-4 left-4 z-20 flex items-center gap-2 flex-wrap">
        <div className="flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-[#090D14]/90 text-[#F8FAFC] border border-slate-700/70 backdrop-blur-sm shadow-md">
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
        <div className="px-3 py-2 rounded-2xl bg-[#090D14]/90 border border-slate-700/70 text-xs font-bold text-[#F8FAFC] flex items-center gap-1.5 shadow-sm">
          <Heart className="w-3.5 h-3.5 text-[#EF4444]" />
          <span>{integrity}%</span>
        </div>
        <div className="px-3 py-2 rounded-2xl bg-[#090D14]/90 border border-slate-700/70 text-xs font-bold text-[#F8FAFC] flex items-center gap-1.5 shadow-sm">
          <Timer className="w-3.5 h-3.5 text-[#F59E0B]" />
          <span>{timeLeft}s</span>
        </div>
        <div className="px-3 py-2 rounded-2xl bg-[#090D14]/90 border border-slate-700/70 text-xs font-bold text-[#F8FAFC] flex items-center gap-1.5 shadow-sm">
          <Sparkles className="w-3.5 h-3.5 text-[#10B981]" />
          <span>Cores: {coresHeld}</span>
        </div>
        <div className="px-3 py-2 rounded-2xl bg-[#090D14]/90 border border-slate-700/70 text-xs font-bold text-[#F8FAFC] flex items-center gap-1.5 shadow-sm">
          <Cpu className="w-3.5 h-3.5 text-[#38BDF8]" />
          <span>Wingman Save: {wingmanChancePct}%</span>
        </div>
        <div className="px-3 py-2 rounded-2xl bg-[#090D14]/90 border border-slate-700/70 text-xs font-bold text-[#F8FAFC] flex items-center gap-1.5 shadow-sm">
          <Flame className="w-3.5 h-3.5 text-[#4ADE80]" />
          <span>{evolvedCount}/6</span>
        </div>
        <div className="px-3 py-2 rounded-2xl bg-[#090D14]/90 border border-slate-700/70 text-xs font-bold text-[#F8FAFC] flex items-center gap-1.5 shadow-sm">
          <Zap className="w-3.5 h-3.5 text-[#FACC15]" />
          <span>{boostFuel}%</span>
        </div>
        <div className="px-3 py-2 rounded-2xl bg-[#090D14]/90 border border-slate-700/70 text-xs font-bold text-[#F8FAFC] flex items-center gap-1.5 shadow-sm">
          <Trophy className="w-3.5 h-3.5 text-[#F59E0B]" />
          <span>{score}</span>
        </div>
        <button
          onClick={() => {
            const next = !muted;
            sfx.muted = next;
            setMuted(next);
          }}
          className="p-2 rounded-2xl bg-[#090D14]/90 border border-slate-700/70 text-[#F8FAFC] shadow-sm cursor-pointer"
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
      </div>

      {/* Live Alert Banner */}
      {alertBanner && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-20 max-w-lg px-4 py-2.5 rounded-2xl bg-[#090D14]/92 border border-slate-700 text-[#F8FAFC] text-xs font-semibold shadow-xl text-center">
          {alertBanner}
        </div>
      )}

      {/* Brief & Controls Footer */}
      <div className="absolute bottom-4 left-16 z-20 flex flex-wrap items-center gap-2 max-w-[70vw]">
        <div className="px-3.5 py-2 rounded-2xl bg-[#090D14]/88 border border-slate-700/70 text-[#F8FAFC] text-xs font-medium backdrop-blur-sm">
          <strong>WASD / Arrows</strong> Drive • <strong>Shift</strong> Boost •
          Grab Green Cores → Evolve Towers (Wingman: 10%→50%)
        </div>
        <div className="hidden md:block px-3.5 py-2 rounded-2xl bg-[#090D14]/88 border border-slate-700/70 text-slate-300 text-xs font-medium">
          {waveBrief}
        </div>
      </div>

      {/* Live Tron Mini-Radar */}
      <div className="absolute bottom-4 right-4 z-20 rounded-2xl overflow-hidden border-2 border-[#38BDF8]/60 shadow-xl bg-[#0F172A]">
        <canvas ref={radarCanvasRef} width={136} height={136} className="block" />
        <div className="text-[9px] font-mono text-center text-sky-300 bg-[#090D14] py-0.5 tracking-wider">
          RADAR • 220m
        </div>
      </div>

      {/* Role Selector Modal */}
      {showRoleModal && (
        <div className="absolute inset-0 z-30 bg-black/60 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#111827] border border-slate-700 text-[#F8FAFC] rounded-3xl p-6 shadow-2xl flex flex-col gap-4">
            <h3 className="text-lg font-bold">Choose or Type Your Real Role</h3>
            <div className="grid grid-cols-2 gap-2">
              {["CS Student", "Junior Frontend Dev", "Product Designer", "Data Analyst"].map((preset) => (
                <button
                  key={preset}
                  onClick={() => restartWithRole(preset)}
                  className="px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-[#2563EB] text-xs font-bold transition-colors cursor-pointer"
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
                className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white"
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
              className="text-xs text-slate-400 hover:text-white cursor-pointer"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* End-of-Run Personalized AI-Proof Blueprint */}
      {runEnded && (
        <div className="absolute inset-0 z-30 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-lg max-h-[88vh] overflow-y-auto bg-[#111827] border border-slate-700 text-[#F8FAFC] rounded-3xl p-6 shadow-2xl flex flex-col gap-4">
            <h2 className="text-xl font-bold">
              {runEnded.survived
                ? `Survived! AI-Proof Report: ${role}`
                : `Overwhelmed by AI Hunters: ${role}`}
            </h2>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="bg-slate-800/80 rounded-xl p-2.5">
                <div className="text-[11px] text-slate-400">Score</div>
                <div className="text-lg font-bold">{runEnded.score}</div>
              </div>
              <div className="bg-slate-800/80 rounded-xl p-2.5">
                <div className="text-[11px] text-slate-400">Skills Evolved</div>
                <div className="text-lg font-bold text-[#4ADE80]">
                  {runEnded.evolvedTasks.length}/6
                </div>
              </div>
              <div className="bg-slate-800/80 rounded-xl p-2.5">
                <div className="text-[11px] text-slate-400">AI Wingmen</div>
                <div className="text-lg font-bold text-[#38BDF8]">
                  {runEnded.copilotsCount}
                </div>
              </div>
            </div>

            {blueprint ? (
              <div className="bg-emerald-950/60 border border-emerald-700/70 rounded-2xl p-4 flex flex-col gap-2">
                <div className="text-xs font-bold text-emerald-300">
                  {blueprint.headline}
                </div>
                <ul className="text-xs text-slate-200 list-disc pl-4 space-y-1">
                  {blueprint.steps.map((st, idx) => (
                    <li key={idx}>{st}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="text-xs text-slate-400">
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
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-sm text-white"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#10B981] text-slate-950 text-sm font-bold cursor-pointer"
                >
                  Post Score
                </button>
              </form>
            ) : (
              <div className="text-xs font-semibold text-[#4ADE80]">
                Score posted!
              </div>
            )}

            {board.length > 0 && (
              <div className="text-xs border-t border-slate-800 pt-2">
                <div className="font-bold text-slate-400 mb-1">Leaderboard</div>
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
              className="w-full py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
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
