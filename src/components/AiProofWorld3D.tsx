"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import {
  Briefcase,
  Cpu,
  Crosshair,
  Flame,
  Heart,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Timer,
  Trophy,
  UserCheck,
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
  holoRing: THREE.Mesh;
  neonMat: THREE.MeshBasicMaterial;
  edgeMat: THREE.LineBasicMaterial;
  status: "vulnerable" | "automated" | "evolved";
}

interface RibbonTrail {
  points: THREE.Vector3[];
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
}

interface HunterBike {
  id: number;
  mesh: THREE.Group;
  wheels: THREE.Mesh[];
  trail: RibbonTrail;
  x: number;
  z: number;
  angle: number;
  speed: number;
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

function createRibbonTrail(
  scene: THREE.Scene,
  colorHex: number,
  length = 28,
  startX = 0,
  startZ = 0
): RibbonTrail {
  const points = Array.from(
    { length },
    () => new THREE.Vector3(startX, 0.08, startZ)
  );
  const positions = new Float32Array(length * 2 * 3);
  const indices: number[] = [];
  for (let i = 0; i < length - 1; i++) {
    const a = i * 2;
    const b = i * 2 + 1;
    const c = (i + 1) * 2;
    const d = (i + 1) * 2 + 1;
    indices.push(a, b, c, b, d, c);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);

  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.86,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  scene.add(mesh);
  return { points, mesh, geo };
}

function updateRibbonTrail(
  trail: RibbonTrail,
  x: number,
  y: number,
  z: number,
  height = 0.72
) {
  trail.points.pop();
  trail.points.unshift(new THREE.Vector3(x, y, z));
  const attr = trail.geo.getAttribute("position") as THREE.BufferAttribute;
  const arr = attr.array as Float32Array;
  for (let i = 0; i < trail.points.length; i++) {
    const p = trail.points[i];
    const fadeH = height * (1 - i / trail.points.length);
    const idx = i * 6;
    arr[idx] = p.x;
    arr[idx + 1] = p.y;
    arr[idx + 2] = p.z;
    arr[idx + 3] = p.x;
    arr[idx + 4] = p.y + fadeH;
    arr[idx + 5] = p.z;
  }
  attr.needsUpdate = true;
}

function createTronGridTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 1024;
  const ctx = c.getContext("2d")!;

  ctx.fillStyle = "#061024";
  ctx.fillRect(0, 0, 1024, 1024);

  ctx.strokeStyle = "rgba(0, 240, 255, 0.28)";
  ctx.lineWidth = 2;
  for (let i = 0; i <= 1024; i += 32) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 1024);
    ctx.moveTo(0, i);
    ctx.lineTo(1024, i);
    ctx.stroke();
  }

  ctx.strokeStyle = "rgba(56, 189, 248, 0.78)";
  ctx.lineWidth = 4.5;
  for (const pos of [128, 256, 512, 768, 896]) {
    ctx.beginPath();
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos, 1024);
    ctx.moveTo(0, pos);
    ctx.lineTo(1024, pos);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = 8;
  return tex;
}

function createNeonSignTexture(title: string, sub: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 160;
  const ctx = c.getContext("2d")!;

  ctx.fillStyle = "#030712";
  ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = "#00F0FF";
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 500, 148);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "bold 32px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(title.slice(0, 24), 256, 68);

  ctx.fillStyle = "#00F0FF";
  ctx.font = "600 20px system-ui, sans-serif";
  ctx.fillText(`→ ${sub.slice(0, 28)}`, 256, 118);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildTronMonolith(
  def: RoleStationDef,
  x: number,
  z: number
): StationRuntime {
  const group = new THREE.Group();
  group.position.set(x, 0, z);

  const base = new THREE.Mesh(
    new THREE.BoxGeometry(9.2, 0.8, 9.2),
    new THREE.MeshStandardMaterial({ color: 0x090f1d, roughness: 0.3, metalness: 0.8 })
  );
  base.position.y = 0.4;
  group.add(base);

  const edgeMat = new THREE.LineBasicMaterial({ color: 0xffaa00 });
  const neonMat = new THREE.MeshBasicMaterial({ color: 0xffaa00 });

  const height = 14 + (Math.abs(x + z) % 3) * 3.5;
  const bodyGeo = new THREE.BoxGeometry(6.4, height, 6.4);
  const body = new THREE.Mesh(
    bodyGeo,
    new THREE.MeshStandardMaterial({ color: 0x0f1d38, roughness: 0.22, metalness: 0.65 })
  );
  body.position.y = height / 2 + 0.8;
  const bodyEdges = new THREE.LineSegments(new THREE.EdgesGeometry(bodyGeo), edgeMat);
  bodyEdges.position.copy(body.position);
  group.add(body, bodyEdges);

  for (let row = 0; row < 4; row++) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(6.55, 0.16, 6.55), neonMat);
    strip.position.y = 2.8 + row * 3.0;
    group.add(strip);
  }

  const holoRing = new THREE.Mesh(
    new THREE.TorusGeometry(2.6, 0.1, 10, 36),
    neonMat
  );
  holoRing.rotation.x = Math.PI / 2;
  holoRing.position.y = height + 2.4;
  group.add(holoRing);

  const signTex = createNeonSignTexture(def.taskName, def.humanUpgrade);
  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(6.4, 2.0, 0.2),
    new THREE.MeshBasicMaterial({ map: signTex })
  );
  sign.position.set(0, 7.6, 3.38);
  group.add(sign);

  const padZ = z < 0 ? 7.2 : -7.2;
  const padMesh = new THREE.Mesh(
    new THREE.TorusGeometry(2.8, 0.16, 12, 36),
    neonMat
  );
  padMesh.rotation.x = Math.PI / 2;
  padMesh.position.set(0, 0.12, padZ);
  group.add(padMesh);

  return {
    def,
    x,
    z,
    group,
    padMesh,
    holoRing,
    neonMat,
    edgeMat,
    status: "vulnerable",
  };
}

// Iconic Curved Tron: Legacy Light-Cycle Silhouette!
function createTronLightCycle(colorHex: number): {
  group: THREE.Group;
  wheels: THREE.Mesh[];
} {
  const group = new THREE.Group();
  const darkArmor = new THREE.MeshStandardMaterial({
    color: 0x060911,
    roughness: 0.18,
    metalness: 0.92,
  });
  const neonMat = new THREE.MeshBasicMaterial({ color: colorHex });

  // Sculpted arched Light-Cycle fairing (side profile extruded along X)
  const shape = new THREE.Shape();
  shape.moveTo(-1.45, 0.35);
  shape.quadraticCurveTo(-1.1, 1.35, -0.1, 1.32); // rear arch over back wheel
  shape.quadraticCurveTo(0.85, 1.28, 1.55, 0.62); // nose sweep toward front wheel
  shape.lineTo(1.25, 0.25);
  shape.lineTo(-1.25, 0.25);
  shape.closePath();

  const fairingGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.56,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 3,
  });
  // Rotate so length is along Z (+Z front) and centered on X
  fairingGeo.rotateY(-Math.PI / 2);
  fairingGeo.translate(0.28, 0, 0);

  const fairing = new THREE.Mesh(fairingGeo, darkArmor);
  group.add(fairing);

  // Glowing neon arch trim along the spine & sides
  const neonArch = new THREE.Mesh(
    new THREE.TorusGeometry(1.18, 0.055, 8, 28, Math.PI * 0.72),
    neonMat
  );
  neonArch.rotation.y = Math.PI / 2;
  neonArch.rotation.z = 0.38;
  neonArch.position.set(0, 0.42, 0.05);
  group.add(neonArch);

  const sideStripL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 2.3), neonMat);
  sideStripL.position.set(-0.36, 0.62, 0.05);
  const sideStripR = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 2.3), neonMat);
  sideStripR.position.set(0.36, 0.62, 0.05);
  group.add(sideStripL, sideStripR);

  // Rider Helmet & Visor leaning into the cycle
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.24, 16, 16), darkArmor);
  helmet.position.set(0, 1.38, 0.12);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.09, 0.2), neonMat);
  visor.position.set(0, 1.4, 0.28);
  group.add(helmet, visor);

  // 2 Wide Hubless Glowing Neon Wheels (front +Z, rear -Z)
  const tireGeo = new THREE.CylinderGeometry(0.62, 0.62, 0.48, 28);
  tireGeo.rotateZ(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x090d16, roughness: 0.4, metalness: 0.8 });
  const rimGeo = new THREE.TorusGeometry(0.57, 0.075, 10, 32);
  rimGeo.rotateY(Math.PI / 2);

  const wheels: THREE.Mesh[] = [];
  for (const wz of [1.28, -1.22]) {
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.position.set(0, 0.62, wz);
    const rimL = new THREE.Mesh(rimGeo, neonMat);
    rimL.position.set(-0.25, 0.62, wz);
    const rimR = new THREE.Mesh(rimGeo, neonMat);
    rimR.position.set(0.25, 0.62, wz);
    group.add(tire, rimL, rimR);
    wheels.push(tire);
  }

  return { group, wheels };
}

function createWingmanDrone(): THREE.Group {
  const g = new THREE.Group();
  const cyanMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff });
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), cyanMat);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.06, 8, 24), cyanMat);
  ring.rotation.x = Math.PI / 2;
  g.add(core, ring);
  return g;
}

const STATION_COORDS = [
  { x: -32, z: -32 },
  { x: 32, z: -32 },
  { x: -32, z: 32 },
  { x: 32, z: 32 },
  { x: -74, z: -32 },
  { x: 74, z: -32 },
];

export default function AiProofWorld3D() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const radarCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const touchInputRef = useRef({
    up: false,
    down: false,
    left: false,
    right: false,
    boost: false,
  });

  const [role, setRole] = useState("CS Student");
  const [customRoleInput, setCustomRoleInput] = useState("");
  const [showRoleModal, setShowRoleModal] = useState(false);
  const [runId, setRunId] = useState(1);

  const [waveBrief, setWaveBrief] = useState(
    "Ride the Orange Light-Cycle • Evolve all 6 Monoliths to destroy Pink Hunters!"
  );
  const [score, setScore] = useState(0);
  const [integrity, setIntegrity] = useState(100);
  const [wave, setWave] = useState(1);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [coresHeld, setCoresHeld] = useState(1);
  const [evolvedCount, setEvolvedCount] = useState(0);
  const [wingmanChancePct, setWingmanChancePct] = useState(0);
  const [boostFuel, setBoostFuel] = useState(100);
  const [combo, setCombo] = useState(1);
  const [bestScore, setBestScore] = useState(0);
  const [floatingCallout, setFloatingCallout] = useState<string | null>(null);
  const [alertBanner, setAlertBanner] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);

  // Slow-Motion Standoff Duel State!
  const [standoff, setStandoff] = useState<{
    hunterId: number;
    progress: number;
  } | null>(null);
  const standoffActionRef = useRef<((shotSuccess: boolean, hunterId: number) => void) | null>(null);

  // 2-Choice Real-Life Tactical Pivot State!
  const [pivotPrompt, setPivotPrompt] = useState<{
    stationId: string;
    station: StationRuntime;
    options: Array<{ label: string; isSmart: boolean }>;
  } | null>(null);
  const pivotResolveRef = useRef<((isSmart: boolean, stationId: string) => void) | null>(null);
  const finishNowRef = useRef<(() => void) | null>(null);

  const [runEnded, setRunEnded] = useState<{
    survived: boolean;
    wonAllSix: boolean;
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
    try {
      const saved = Number(localStorage.getItem("aiproof_best") || "0");
      if (saved > 0) setBestScore(saved);
    } catch {
      // ignore
    }
  }, [fetchBoard]);

  useEffect(() => {
    if (!floatingCallout) return;
    const t = setTimeout(() => setFloatingCallout(null), 1400);
    return () => clearTimeout(t);
  }, [floatingCallout]);

  useEffect(() => {
    if (!alertBanner) return;
    const t = setTimeout(() => setAlertBanner(null), 3000);
    return () => clearTimeout(t);
  }, [alertBanner]);

  const fireStandoffShot = useCallback(() => {
    if (!standoff || !standoffActionRef.current) return;
    // Sweet spot: 0.45..0.82
    const hit = standoff.progress >= 0.42 && standoff.progress <= 0.85;
    standoffActionRef.current(hit, standoff.hunterId);
    setStandoff(null);
  }, [standoff]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;

    // 1. Brighter Crisp Tron Cyber-Navy Scene + Neon Bloom
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x071226);
    scene.fog = new THREE.FogExp2(0x071226, 0.0062);

    const camera = new THREE.PerspectiveCamera(
      54,
      container.clientWidth / container.clientHeight,
      0.1,
      300
    );

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const renderTarget = new THREE.WebGLRenderTarget(
      container.clientWidth,
      container.clientHeight,
      { type: THREE.HalfFloatType }
    );
    const composer = new EffectComposer(renderer, renderTarget);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(container.clientWidth, container.clientHeight),
      0.42,
      0.38,
      0.86
    );
    composer.addPass(bloom);

    scene.add(new THREE.AmbientLight(0x7dd3fc, 0.95));
    const hemiLight = new THREE.HemisphereLight(0xbae6fd, 0x1e3a8a, 0.85);
    scene.add(hemiLight);
    const dirLight = new THREE.DirectionalLight(0xf0f9ff, 1.35);
    dirLight.position.set(40, 60, 30);
    scene.add(dirLight);

    // 2. 240x240 Tron Cyber Grid
    const gridTex = createTronGridTexture();
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(240, 240),
      new THREE.MeshBasicMaterial({ map: gridTex })
    );
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);

    const skylineBodyMat = new THREE.MeshBasicMaterial({ color: 0x040812 });
    const skylineEdgeCyan = new THREE.LineBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.42 });
    const skylineEdgePink = new THREE.LineBasicMaterial({ color: 0xff2a85, transparent: true, opacity: 0.35 });
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2;
      const dist = 118 + (i % 3) * 14;
      const h = 22 + (i % 5) * 8;
      const geo = new THREE.BoxGeometry(10, h, 10);
      const mesh = new THREE.Mesh(geo, skylineBodyMat);
      mesh.position.set(Math.cos(ang) * dist, h / 2, Math.sin(ang) * dist);
      const edge = new THREE.LineSegments(
        new THREE.EdgesGeometry(geo),
        i % 3 === 0 ? skylineEdgePink : skylineEdgeCyan
      );
      edge.position.copy(mesh.position);
      scene.add(mesh, edge);
    }

    // 3 Randomly Placed Neon Energy Ramps across outer/mid grid
    const ramps: Array<{ x: number; z: number }> = [];
    const rampMat = new THREE.MeshBasicMaterial({ color: 0xff6b00, transparent: true, opacity: 0.85 });
    const rampEdgeMat = new THREE.LineBasicMaterial({ color: 0x00f0ff });
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2 + Math.random() * 1.1;
      const dist = 38 + Math.random() * 44;
      const rx = Math.round(Math.cos(ang) * dist);
      const rz = Math.round(Math.sin(ang) * dist);
      const rotY = Math.random() * Math.PI * 2;

      const rGeo = new THREE.BoxGeometry(5.5, 0.32, 7.5);
      const rMesh = new THREE.Mesh(rGeo, rampMat);
      rMesh.position.set(rx, 0.72, rz);
      rMesh.rotation.y = rotY;
      rMesh.rotateX(-0.22);

      const rEdge = new THREE.LineSegments(new THREE.EdgesGeometry(rGeo), rampEdgeMat);
      rEdge.position.copy(rMesh.position);
      rEdge.rotation.copy(rMesh.rotation);
      scene.add(rMesh, rEdge);
      ramps.push({ x: rx, z: rz });
    }

    // 3. Human-Edge Cores
    const cores: HumanCore[] = [];
    for (const [cx, cz] of [
      [0, -44], [0, 44], [-48, 0], [48, 0], [-58, 38], [58, 38], [-58, -56], [58, -56],
    ]) {
      const cg = new THREE.Group();
      const gem = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.95, 0),
        new THREE.MeshBasicMaterial({ color: 0x10b981 })
      );
      gem.position.y = 1.3;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.4, 0.08, 8, 24),
        new THREE.MeshBasicMaterial({ color: 0x00f0ff })
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.08;
      cg.add(gem, ring);
      cg.position.set(cx, 0, cz);
      scene.add(cg);
      cores.push({ mesh: cg, x: cx, z: cz, active: true, respawnTimer: 0, phase: cx });
    }

    const skyBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(2.0, 2.8, 60, 20, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xff2a85,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      })
    );
    skyBeam.visible = false;
    scene.add(skyBeam);
    let skyBeamTimer = 0;

    // 4. Orange Player Light-Cycle + Thick 3D Glowing Orange Ribbon Wall + 3D Guide Chevron!
    const playerBike = createTronLightCycle(0xff6b00);
    playerBike.group.position.set(0, 0, 28);
    scene.add(playerBike.group);
    const playerTrail = createRibbonTrail(scene, 0xff6b00, 32, 0, 28);

    // Floating 3D Directional Guide Chevron (points to nearest Core or Tower!)
    const guideArrow = new THREE.Mesh(
      new THREE.ConeGeometry(0.42, 1.1, 4),
      new THREE.MeshBasicMaterial({ color: 0x00f0ff })
    );
    guideArrow.rotation.x = Math.PI / 2;
    scene.add(guideArrow);

    const copilots: THREE.Group[] = [];
    const hunterBikes: HunterBike[] = [];
    const shockwaves: Shockwave[] = [];
    const props: PhysicsProp[] = [];
    const stations: StationRuntime[] = [];

    const spawnShatter = (x: number, z: number, colorHex: number) => {
      const geo = new THREE.BoxGeometry(0.75, 0.75, 0.75);
      const mat = new THREE.MeshBasicMaterial({ color: colorHex });
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2 + Math.random() * 0.3;
        const spd = 8 + Math.random() * 9;
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, 1.4, z);
        scene.add(m);
        props.push({
          mesh: m,
          x,
          y: 1.4,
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
        const runtime = buildTronMonolith(st, c.x, c.z);
        scene.add(runtime.group);
        stations.push(runtime);
      });
    })();

    const bike = { x: 0, y: 0, z: 28, vy: 0, angle: Math.PI, speed: 0, boost: 100 };
    const keys = new Set<string>();
    const touchState = touchInputRef.current;
    let curScore = 0;
    let curCombo = 1;
    let curIntegrity = 100;
    let curCores = 1;
    let curEvolved = 0;
    let curCopilots = 0;
    let curWave = 1;
    let elapsed = 0;
    let modelDropTimer = 2.5;
    let ended = false;
    let hunterIdSeq = 1;
    let pivotCooldown = 0;
    let pivotOpen = false;
    let airAwarded = false;

    // Slow-Mo Standoff runtime
    let standoffActive: { hunterId: number; progress: number } | null = null;

    const finishGame = (survived: boolean, wonAllSix = false) => {
      if (ended) return;
      ended = true;
      standoffActive = null;
      setStandoff(null);
      sfx.stopEngine();
      if (survived) sfx.playWin();
      else sfx.playDeflectFail();

      const evolvedTasks = stations.filter((s) => s.status === "evolved").map((s) => s.def.taskName);
      const lostTasks = stations.filter((s) => s.status !== "evolved").map((s) => s.def.taskName);
      const finalScore = Math.round(
        curScore + curEvolved * 250 + curCopilots * 150 + (wonAllSix ? 800 : 0)
      );
      try {
        const prev = Number(localStorage.getItem("aiproof_best") || "0");
        if (finalScore > prev) {
          localStorage.setItem("aiproof_best", String(finalScore));
          setBestScore(finalScore);
        }
      } catch {
        // ignore
      }
      setRunEnded({
        survived,
        wonAllSix,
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

    const destroyHunter = (idx: number, colorHex: number) => {
      const h = hunterBikes[idx];
      if (!h) return;
      scene.remove(h.mesh);
      scene.remove(h.trail.mesh);
      spawnShatter(h.x, h.z, colorHex);
      spawnShockwave(h.x, h.z, colorHex);
      hunterBikes.splice(idx, 1);
    };

    finishNowRef.current = () => finishGame(true, curEvolved >= 6);

    standoffActionRef.current = (shotSuccess: boolean, hunterId: number) => {
      const idx = hunterBikes.findIndex((h) => h.id === hunterId);
      standoffActive = null;
      if (idx === -1) return;

      if (shotSuccess) {
        destroyHunter(idx, 0x00f0ff);
        sfx.playBikeDestroy();
        const pts = 300 * curCombo;
        curScore += pts;
        curCombo = Math.min(5, curCombo + 1);
        setScore(curScore);
        setCombo(curCombo);
        setFloatingCallout(`+${pts} • x${curCombo} STANDOFF SHATTER!`);
        setAlertBanner(`PERFECT SHOT! Pink Hunter Shattered (+${pts})!`);
      } else {
        curIntegrity = clamp(curIntegrity - 25, 0, 100);
        curCombo = 1;
        setCombo(1);
        bike.speed *= -0.5;
        destroyHunter(idx, 0xff2a85);
        setIntegrity(curIntegrity);
        setFloatingCallout("COMBO RESET • -25%");
        setAlertBanner("Missed Standoff Shot! Pink Hunter Hit -25%!");
        sfx.playDeflectFail();
        if (curIntegrity <= 0) finishGame(false, false);
      }
    };

    const triggerModelDrop = () => {
      if (ended) return;
      const candidates = stations.filter((s) => s.status === "vulnerable");
      const target =
        candidates.length > 0
          ? candidates[Math.floor(Math.random() * candidates.length)]
          : stations[0];
      if (!target) return;

      if (target.status === "vulnerable") {
        target.status = "automated";
        target.neonMat.color.setHex(0xff2a85);
        target.edgeMat.color.setHex(0xff2a85);
      }

      skyBeam.position.set(target.x, 30, target.z);
      skyBeam.visible = true;
      skyBeamTimer = 1.4;
      sfx.playAlert();
      setAlertBanner(`CORRUPTED! "${target.def.taskName}" spawned a Pink Hunter Bike!`);

      const hBike = createTronLightCycle(0xff2a85);
      const sx = target.x;
      const sz = target.z + (target.z < 0 ? 6.0 : -6.0);
      hBike.group.position.set(sx, 0, sz);
      scene.add(hBike.group);
      const hTrail = createRibbonTrail(scene, 0xff2a85, 24, sx, sz);

      hunterBikes.push({
        id: hunterIdSeq++,
        mesh: hBike.group,
        wheels: hBike.wheels,
        trail: hTrail,
        x: sx,
        z: sz,
        angle: 0,
        speed: 17.5 + (curWave - 1) * 2.5 + Math.random() * 4.0,
        hitCooldown: 0,
      });
    };

    pivotResolveRef.current = (isSmart: boolean, stationId: string) => {
      const target = stations.find((st) => st.def.id === stationId);
      pivotOpen = false;
      pivotCooldown = 2.0;
      setPivotPrompt(null);

      if (!target) return;

      if (isSmart) {
        curCores = Math.max(0, curCores - 1);
        target.status = "evolved";
        curEvolved += 1;
        const pts = 450 * curCombo;
        curScore += pts;
        curCombo = Math.min(5, curCombo + 1);
        setCombo(curCombo);
        setFloatingCallout(`+${pts} • x${curCombo} SKILL EVOLVED!`);
        sfx.playDeflectSuccess();

        target.neonMat.color.setHex(0x00f0ff);
        target.edgeMat.color.setHex(0x00f0ff);
        spawnShockwave(target.x, target.z, 0x00f0ff);

        if (copilots.length === 0) {
          const wingman = createWingmanDrone();
          scene.add(wingman);
          copilots.push(wingman);
          curCopilots = 1;
        }

        const pct = Math.round(Math.min(0.5, 0.1 + (curScore / 2500) * 0.4) * 100);
        setCoresHeld(curCores);
        setEvolvedCount(curEvolved);
        setWingmanChancePct(pct);
        setScore(curScore);

        if (curEvolved >= 6) {
          for (let k = hunterBikes.length - 1; k >= 0; k--) {
            destroyHunter(k, 0x00f0ff);
          }
          sfx.playBikeDestroy();
          sfx.playWin();
          curWave += 1;
          curScore += 800;
          curIntegrity = Math.min(100, curIntegrity + 25);
          curEvolved = 0;
          curCores = Math.max(1, curCores);
          for (const st of stations) {
            st.status = "vulnerable";
            st.neonMat.color.setHex(0xffaa00);
            st.edgeMat.color.setHex(0xffaa00);
          }
          setWave(curWave);
          setEvolvedCount(0);
          setIntegrity(curIntegrity);
          setCoresHeld(curCores);
          setScore(curScore);
          setFloatingCallout(`WAVE ${curWave - 1} CLEARED! +800 EMP BONUS!`);
          setAlertBanner(`ALL 6 EVOLVED! Entering Wave ${curWave} — Hunters Faster!`);
        } else {
          setAlertBanner(`Smart Pivot! "${target.def.taskName}" → ${target.def.humanUpgrade} (Wingman: ${pct}%)`);
        }
      } else {
        bike.boost = Math.max(0, bike.boost - 20);
        curScore = Math.max(0, curScore - 50);
        setScore(curScore);
        sfx.playDeflectFail();
        setAlertBanner(`Out-typing AI fails! ${target.def.aiThreatNote}`);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (document.activeElement?.tagName === "INPUT") return;
      if (pivotOpen) {
        if (e.key === "1" || e.key === "2") {
          e.preventDefault();
          const idx = e.key === "1" ? 0 : 1;
          setPivotPrompt((cur) => {
            if (cur && cur.options[idx]) {
              pivotResolveRef.current?.(cur.options[idx].isSmart, cur.stationId);
            }
            return null;
          });
        }
        return;
      }
      if (standoffActive && e.code === "Space") {
        e.preventDefault();
        const hit = standoffActive.progress >= 0.42 && standoffActive.progress <= 0.85;
        standoffActionRef.current?.(hit, standoffActive.hunterId);
        setStandoff(null);
        return;
      }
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
      composer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener("resize", onResize);

    let lastTime = performance.now();
    let uiAcc = 0;

    const animate = (now: number) => {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);

      const rawDt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      if (pivotOpen || ended) {
        sfx.stopEngine();
        composer.render();
        return;
      }

      // Slow-Motion Time Scale during Standoff!
      const dt = standoffActive ? rawDt * 0.12 : rawDt;
      pivotCooldown = Math.max(0, pivotCooldown - rawDt);

      if (standoffActive && !ended) {
        standoffActive.progress += rawDt * 0.65;
        setStandoff({ ...standoffActive });
        if (standoffActive.progress >= 1.0) {
          standoffActionRef.current?.(false, standoffActive.hunterId);
          setStandoff(null);
        }
      }

      if (!ended && !standoffActive) {
        elapsed += dt;
        modelDropTimer -= dt;
        if (modelDropTimer <= 0 && stations.length > 0) {
          modelDropTimer = Math.max(5.0, 9.0 - (curWave - 1) * 1.2);
          triggerModelDrop();
        }
      }

      if (skyBeamTimer > 0) {
        skyBeamTimer -= dt;
        if (skyBeamTimer <= 0) skyBeam.visible = false;
      }

      // Orange Light-Cycle Driving (Keyboard + Mobile/iOS Touch)
      const boosting = (keys.has("shift") || touchState.boost) && bike.boost > 1;
      if (boosting) bike.boost = Math.max(0, bike.boost - 28 * dt);
      else bike.boost = Math.min(100, bike.boost + 12 * dt);

      const accel = boosting ? 44 : 30;
      const maxSpeed = boosting ? 38 : 25;

      if (keys.has("w") || keys.has("arrowup") || touchState.up) {
        bike.speed = Math.min(maxSpeed, bike.speed + accel * dt);
      } else if (keys.has("s") || keys.has("arrowdown") || touchState.down) {
        bike.speed = Math.max(-maxSpeed * 0.5, bike.speed - accel * dt);
      } else {
        bike.speed *= Math.pow(0.04, dt);
      }

      const steerInput =
        (keys.has("a") || keys.has("arrowleft") || touchState.left ? 1 : 0) -
        (keys.has("d") || keys.has("arrowright") || touchState.right ? 1 : 0);

      if (Math.abs(bike.speed) > 0.3) {
        bike.angle += steerInput * 2.8 * dt * (bike.speed >= 0 ? 1 : -1);
      }

      const nx = clamp(bike.x + Math.sin(bike.angle) * bike.speed * dt, -108, 108);
      const nz = clamp(bike.z + Math.cos(bike.angle) * bike.speed * dt, -108, 108);

      let blocked = false;
      for (const s of stations) {
        if (Math.abs(nx - s.x) < 4.9 && Math.abs(nz - s.z) < 4.9) {
          blocked = true;
          bike.speed *= -0.35;
          break;
        }
      }
      if (!blocked) {
        bike.x = nx;
        bike.z = nz;
      }

      for (const r of ramps) {
        if (Math.abs(bike.x - r.x) < 3.0 && Math.abs(bike.z - r.z) < 3.8 && bike.y <= 0.1 && Math.abs(bike.speed) > 8) {
          bike.vy = Math.min(13.5, Math.abs(bike.speed) * 0.5);
          if (!airAwarded) {
            airAwarded = true;
            const pts = 150 * curCombo;
            curScore += pts;
            setScore(curScore);
            setFloatingCallout(`+${pts} AIR TIME!`);
          }
          sfx.playRampLaunch();
        }
      }
      if (bike.y > 0 || bike.vy > 0) {
        bike.y += bike.vy * dt;
        bike.vy -= 24 * dt;
        if (bike.y <= 0) {
          bike.y = 0;
          bike.vy = 0;
          airAwarded = false;
        }
      }

      // Point 3D Guide Chevron toward nearest Target Tower (if holding core) or nearest Green Core!
      let gx = 0;
      let gz = 0;
      let foundGuide = false;
      if (curCores > 0) {
        let bestD = Infinity;
        for (const s of stations) {
          if (s.status === "evolved") continue;
          const d = Math.hypot(s.x - bike.x, s.z - bike.z);
          if (d < bestD) {
            bestD = d;
            gx = s.x;
            gz = s.z;
            foundGuide = true;
          }
        }
      } else {
        let bestD = Infinity;
        for (const c of cores) {
          if (!c.active) continue;
          const d = Math.hypot(c.x - bike.x, c.z - bike.z);
          if (d < bestD) {
            bestD = d;
            gx = c.x;
            gz = c.z;
            foundGuide = true;
          }
        }
      }
      guideArrow.visible = foundGuide && !ended;
      if (foundGuide) {
        const ang = Math.atan2(gx - bike.x, gz - bike.z);
        guideArrow.position.set(
          bike.x + Math.sin(ang) * 3.2,
          1.35 + Math.sin(now * 0.006) * 0.15,
          bike.z + Math.cos(ang) * 3.2
        );
        guideArrow.rotation.set(Math.PI / 2, 0, -ang);
        (guideArrow.material as THREE.MeshBasicMaterial).color.setHex(
          curCores > 0 ? 0xffaa00 : 0x10b981
        );
      }

      playerBike.group.position.set(bike.x, bike.y, bike.z);
      playerBike.group.rotation.y = bike.angle;
      playerBike.group.rotation.z = -steerInput * Math.min(0.28, Math.abs(bike.speed) * 0.012);
      playerBike.group.rotation.x = bike.y > 0 ? -bike.vy * 0.035 : 0;
      for (const w of playerBike.wheels) w.rotation.x += bike.speed * dt * 1.8;

      if (!standoffActive) {
        sfx.updateEngine(bike.speed / 25, boosting);
        updateRibbonTrail(playerTrail, bike.x, bike.y + 0.08, bike.z, 0.78);
      }

      copilots.forEach((cp, idx) => {
        const ang = now * 0.0034 + idx;
        cp.position.set(
          bike.x + Math.cos(ang) * 3.4,
          2.2 + Math.sin(now * 0.005) * 0.25,
          bike.z + Math.sin(ang) * 3.4
        );
        cp.rotation.y = -ang;
      });

      for (const s of stations) {
        s.holoRing.rotation.z += dt * 1.4;
      }

      for (const c of cores) {
        c.phase += dt * 3;
        if (c.active) {
          c.mesh.rotation.y += dt * 2.4;
          c.mesh.position.y = Math.sin(c.phase) * 0.28;
          if (Math.hypot(bike.x - c.x, bike.z - c.z) < 2.6) {
            c.active = false;
            c.mesh.visible = false;
            c.respawnTimer = 9;
            curCores += 1;
            curScore += 100;
            bike.boost = Math.min(100, bike.boost + 35);
            sfx.playRampLaunch();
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

      // Station Evolution -> Trigger 2-Choice Real-Life Tactical Pivot!
      for (const s of stations) {
        const padZ = s.z + (s.z < 0 ? 7.2 : -7.2);
        if (
          s.status !== "evolved" &&
          curCores > 0 &&
          pivotCooldown <= 0 &&
          !pivotOpen &&
          !standoffActive &&
          Math.hypot(bike.x - s.x, bike.z - padZ) < 4.5
        ) {
          pivotOpen = true;
          bike.speed = 0;
          sfx.playAlert();
          const trapLabel =
            s.def.trapChoice || `Grind ${s.def.taskName} faster manually`;
          const smartLabel =
            s.def.smartChoice || `Own ${s.def.humanUpgrade} + use AI as co-pilot`;
          const opts =
            Math.random() < 0.5
              ? [
                  { label: trapLabel, isSmart: false },
                  { label: smartLabel, isSmart: true },
                ]
              : [
                  { label: smartLabel, isSmart: true },
                  { label: trapLabel, isSmart: false },
                ];
          setPivotPrompt({ stationId: s.def.id, station: s, options: opts });
          break;
        }
      }

      // Fast Pink Neon Hunter Bikes + Wingman Save + Slow-Mo Standoff!
      for (let i = hunterBikes.length - 1; i >= 0; i--) {
        const h = hunterBikes[i];
        h.hitCooldown = Math.max(0, h.hitCooldown - dt);

        const dx = bike.x - h.x;
        const dz = bike.z - h.z;
        const dist = Math.hypot(dx, dz) || 1;
        h.x += (dx / dist) * h.speed * dt;
        h.z += (dz / dist) * h.speed * dt;
        h.angle = Math.atan2(dx, dz);
        h.mesh.position.set(h.x, 0, h.z);
        h.mesh.rotation.y = h.angle;
        for (const w of h.wheels) w.rotation.x += h.speed * dt * 1.8;

        if (!standoffActive) {
          updateRibbonTrail(h.trail, h.x, 0.08, h.z, 0.72);
        }

        // Trigger Slow-Mo Standoff (or Wingman Intercept) when Hunter closes in!
        if (dist < 4.5 && h.hitCooldown <= 0 && !ended && !standoffActive) {
          const saveProb =
            curCopilots > 0 ? Math.min(0.5, 0.1 + (curScore / 2500) * 0.4) : 0;
          const pctLabel = Math.round(saveProb * 100);

          if (curCopilots > 0 && Math.random() < saveProb) {
            destroyHunter(i, 0x00f0ff);
            sfx.playBikeDestroy();
            curScore += 200;
            setScore(curScore);
            setWingmanChancePct(Math.round(Math.min(0.5, 0.1 + (curScore / 2500) * 0.4) * 100));
            setAlertBanner(`Wingman Intercepted! (${pctLabel}% Save +200)`);
          } else {
            // Enter Slow-Motion Standoff Duel!
            standoffActive = { hunterId: h.id, progress: 0 };
            setStandoff({ hunterId: h.id, progress: 0 });
            sfx.playStandoffEnter();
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

      const camOffsetX = -Math.sin(bike.angle) * 14.0;
      const camOffsetZ = -Math.cos(bike.angle) * 14.0;
      camera.position.x += (bike.x + camOffsetX - camera.position.x) * Math.min(1, rawDt * 5.5);
      camera.position.y += (8.6 + bike.y * 0.5 - camera.position.y) * Math.min(1, rawDt * 5.5);
      camera.position.z += (bike.z + camOffsetZ - camera.position.z) * Math.min(1, rawDt * 5.5);
      camera.lookAt(bike.x + Math.sin(bike.angle) * 4.5, 1.8 + bike.y * 0.4, bike.z + Math.cos(bike.angle) * 4.5);

      uiAcc += rawDt;
      if (uiAcc >= 0.12) {
        uiAcc = 0;
        setElapsedSec(Math.floor(elapsed));
        setBoostFuel(Math.round(bike.boost));
        if (curCopilots > 0) {
          setWingmanChancePct(
            Math.round(Math.min(0.5, 0.1 + (curScore / 2500) * 0.4) * 100)
          );
        }

        const rc = radarCanvasRef.current;
        if (rc) {
          const rctx = rc.getContext("2d");
          if (rctx) {
            const S = 136;
            const toMap = (v: number) => ((v + 120) / 240) * S;
            rctx.clearRect(0, 0, S, S);
            rctx.fillStyle = "rgba(3, 7, 18, 0.92)";
            rctx.fillRect(0, 0, S, S);
            rctx.strokeStyle = "rgba(0, 240, 255, 0.22)";
            rctx.lineWidth = 1;
            rctx.beginPath();
            rctx.moveTo(S / 2, 0);
            rctx.lineTo(S / 2, S);
            rctx.moveTo(0, S / 2);
            rctx.lineTo(S, S / 2);
            rctx.stroke();

            for (const c of cores) {
              if (!c.active) continue;
              rctx.fillStyle = "#10B981";
              rctx.beginPath();
              rctx.arc(toMap(c.x), toMap(c.z), 2.5, 0, Math.PI * 2);
              rctx.fill();
            }

            for (const s of stations) {
              rctx.fillStyle =
                s.status === "evolved"
                  ? "#00F0FF"
                  : s.status === "automated"
                  ? "#FF2A85"
                  : "#FFAA00";
              rctx.fillRect(toMap(s.x) - 3.5, toMap(s.z) - 3.5, 7, 7);
            }

            rctx.fillStyle = "#FF2A85";
            for (const h of hunterBikes) {
              rctx.beginPath();
              rctx.arc(toMap(h.x), toMap(h.z), 3.2, 0, Math.PI * 2);
              rctx.fill();
            }

            rctx.fillStyle = "#FF6B00";
            rctx.beginPath();
            rctx.arc(toMap(bike.x), toMap(bike.z), 4.2, 0, Math.PI * 2);
            rctx.fill();
          }
        }
      }

      composer.render();
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("resize", onResize);
      sfx.stopEngine();
      composer.dispose();
      renderer.dispose();
    };
  }, [role, runId]);

  const restartWithRole = (newRole: string) => {
    setRole(newRole);
    setRunEnded(null);
    setStandoff(null);
    setBlueprint(null);
    setPosted(false);
    setScore(0);
    setCombo(1);
    setIntegrity(100);
    setWave(1);
    setElapsedSec(0);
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
    <div className="relative w-screen h-[100dvh] overflow-hidden select-none touch-none overscroll-none bg-[#030712]">
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Unified Non-Overlapping Top HUD Bar */}
      <div className="absolute top-3 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        {/* Left: Brand + Role Selector */}
        <div className="flex items-center gap-1.5 flex-wrap pointer-events-auto">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#030712]/90 text-[#F8FAFC] border border-cyan-500/40 backdrop-blur-sm shadow-md">
            <ShieldCheck className="w-3.5 h-3.5 text-[#00F0FF]" />
            <span className="text-[11px] font-bold">AI-PROOF • {role}</span>
          </div>

          <button
            onClick={() => setShowRoleModal(true)}
            style={{ backgroundColor: "#FF6B00", color: "#FFFFFF" }}
            className="px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 shadow-md cursor-pointer hover:opacity-90"
          >
            <Briefcase className="w-3.5 h-3.5" />
            <span>Switch Role</span>
          </button>
        </div>

        {/* Right: Compact Stats */}
        <div className="flex items-center gap-1.5 flex-wrap pointer-events-auto">
          <div className="px-2.5 py-1.5 rounded-xl bg-[#030712]/90 border border-cyan-500/30 text-[11px] font-bold text-[#F8FAFC] flex items-center gap-1 shadow-sm">
            <Heart className="w-3.5 h-3.5 text-[#FF2A85]" />
            <span>{integrity}%</span>
          </div>
          <div className="px-2.5 py-1.5 rounded-xl bg-[#030712]/90 border border-cyan-500/30 text-[11px] font-bold text-[#F8FAFC] flex items-center gap-1 shadow-sm">
            <Timer className="w-3.5 h-3.5 text-[#FFAA00]" />
            <span>W{wave} • {elapsedSec}s</span>
          </div>
          <div className="px-2.5 py-1.5 rounded-xl bg-[#030712]/90 border border-cyan-500/30 text-[11px] font-bold text-[#F8FAFC] flex items-center gap-1 shadow-sm">
            <Sparkles className="w-3.5 h-3.5 text-[#10B981]" />
            <span>Cores {coresHeld}</span>
          </div>
          <div className="px-2.5 py-1.5 rounded-xl bg-[#030712]/90 border border-cyan-500/30 text-[11px] font-bold text-[#F8FAFC] flex items-center gap-1 shadow-sm">
            <Cpu className="w-3.5 h-3.5 text-[#00F0FF]" />
            <span>Save {wingmanChancePct}%</span>
          </div>
          <div className="px-2.5 py-1.5 rounded-xl bg-[#030712]/90 border border-cyan-500/30 text-[11px] font-bold text-[#F8FAFC] flex items-center gap-1 shadow-sm">
            <Flame className="w-3.5 h-3.5 text-[#00F0FF]" />
            <span>{evolvedCount}/6</span>
          </div>
          <div className="px-2.5 py-1.5 rounded-xl bg-[#030712]/90 border border-cyan-500/30 text-[11px] font-bold text-[#F8FAFC] flex items-center gap-1 shadow-sm">
            <Zap className="w-3.5 h-3.5 text-[#FF6B00]" />
            <span>{boostFuel}%</span>
          </div>
          <div className="px-2.5 py-1.5 rounded-xl bg-[#030712]/90 border border-cyan-500/30 text-[11px] font-bold text-[#F8FAFC] flex items-center gap-1 shadow-sm">
            <Trophy className="w-3.5 h-3.5 text-[#FFAA00]" />
            <span>{score}</span>
            <span className="text-[#00F0FF]">x{combo}</span>
            {bestScore > 0 && (
              <span className="text-[10px] text-slate-400">({bestScore})</span>
            )}
          </div>
          <button
            onClick={() => finishNowRef.current?.()}
            className="px-2.5 py-1.5 rounded-xl bg-[#00F0FF]/15 hover:bg-[#00F0FF]/30 border border-[#00F0FF]/50 text-[11px] font-bold text-[#00F0FF] cursor-pointer"
          >
            Blueprint
          </button>
          <button
            onClick={() => {
              const next = !muted;
              sfx.muted = next;
              setMuted(next);
            }}
            className="p-1.5 rounded-xl bg-[#030712]/90 border border-cyan-500/30 text-[#F8FAFC] shadow-sm cursor-pointer"
          >
            {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Live Alert Banner */}
      {alertBanner && !standoff && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-20 max-w-lg px-4 py-2.5 rounded-2xl bg-[#030712]/92 border border-pink-500/60 text-[#F8FAFC] text-xs font-semibold shadow-xl text-center">
          {alertBanner}
        </div>
      )}

      {/* Juicy Combo / Score Callout */}
      {floatingCallout && !standoff && (
        <div className="absolute top-28 left-1/2 -translate-x-1/2 z-20 px-4 py-1.5 rounded-full bg-[#FF6B00] text-white text-xs font-black tracking-wider shadow-lg animate-bounce">
          {floatingCallout}
        </div>
      )}

      {/* 2-CHOICE VISUAL HOLOGRAM TACTICAL PIVOT HUD */}
      {pivotPrompt && (
        <div className="absolute inset-0 z-30 bg-slate-950/55 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div
            style={{ backgroundColor: "rgba(12, 24, 48, 0.96)" }}
            className="w-full max-w-lg border-2 border-[#00F0FF] text-[#F8FAFC] rounded-3xl p-6 shadow-[0_0_40px_rgba(0,240,255,0.28)] flex flex-col gap-4"
          >
            {/* Visual Header + Upgrade Path */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-xl bg-[#FFAA00]/20 border border-[#FFAA00]/50 flex items-center justify-center">
                  <Zap className="w-4 h-4 text-[#FFAA00]" />
                </span>
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#FFAA00]">
                    Skill Evolution Gate
                  </div>
                  <div className="text-sm font-bold text-white">
                    {pivotPrompt.station.def.taskName}{" "}
                    <span className="text-[#00F0FF]">→ {pivotPrompt.station.def.humanUpgrade}</span>
                  </div>
                </div>
              </div>
              <span className="text-[10px] font-bold uppercase px-2.5 py-1 rounded-full bg-[#FF2A85]/20 border border-[#FF2A85]/60 text-[#FF7AB8]">
                {pivotPrompt.station.def.vulnerability} AI Risk
              </span>
            </div>

            {/* Visual Threat Meter Bar */}
            <div className="bg-slate-900/90 border border-cyan-500/25 rounded-2xl p-3 flex flex-col gap-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-cyan-200 font-semibold">Automation Threat</span>
                <span className="text-[#FF2A85] font-mono font-bold">
                  {pivotPrompt.station.def.vulnerability === "high"
                    ? "92%"
                    : pivotPrompt.station.def.vulnerability === "medium"
                    ? "64%"
                    : "32%"}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#FFAA00] to-[#FF2A85]"
                  style={{
                    width:
                      pivotPrompt.station.def.vulnerability === "high"
                        ? "92%"
                        : pivotPrompt.station.def.vulnerability === "medium"
                        ? "64%"
                        : "32%",
                  }}
                />
              </div>
              <p className="text-xs text-slate-200 leading-snug">
                {pivotPrompt.station.def.aiThreatNote}
              </p>
            </div>

            <div className="text-xs font-bold text-[#00F0FF] flex items-center gap-1.5">
              <UserCheck className="w-4 h-4" />
              <span>Pick your real-life move (Keys 1 or 2):</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {pivotPrompt.options.map((opt, idx) => (
                <button
                  key={idx}
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    pivotResolveRef.current?.(opt.isSmart, pivotPrompt.stationId);
                  }}
                  className="group text-left p-3.5 rounded-2xl bg-slate-900/95 border border-cyan-400/35 hover:border-[#00F0FF] hover:bg-sky-950/70 text-xs font-semibold text-white cursor-pointer transition-all flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="px-2 py-0.5 rounded-md bg-[#FF6B00] text-white text-[10px] font-black">
                      KEY {idx + 1}
                    </span>
                    <Sparkles className="w-3.5 h-3.5 text-cyan-300 opacity-70 group-hover:opacity-100" />
                  </div>
                  <span className="leading-snug text-slate-100">{opt.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SLOW-MOTION STANDOFF TARGET RETICLE */}
      {standoff && (
        <div
          onClick={fireStandoffShot}
          className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-cyan-950/25 cursor-crosshair"
        >
          <div className="px-5 py-2 rounded-full bg-[#FF6B00] border-2 border-[#00F0FF] text-sm font-black text-white mb-4 tracking-wider uppercase shadow-[0_0_25px_rgba(255,107,0,0.7)] animate-pulse">
            TAP SPACE (or Click) TO ATTACK THE BIKE!
          </div>
          <div className="relative w-44 h-44 flex items-center justify-center">
            {/* Sweet spot ring */}
            <div
              className="absolute rounded-full border-4 border-[#00F0FF] bg-[#00F0FF]/15"
              style={{ width: 64, height: 64 }}
            />
            {/* Shrinking target lock ring */}
            <div
              className="absolute rounded-full border-4 border-[#FF2A85]"
              style={{
                width: Math.max(16, 172 * (1 - standoff.progress)),
                height: Math.max(16, 172 * (1 - standoff.progress)),
              }}
            />
            <Crosshair className="w-8 h-8 text-[#FF6B00]" />
          </div>
        </div>
      )}

      {/* Desktop Brief & Controls Footer */}
      <div className="hidden md:flex absolute bottom-4 left-16 z-20 flex-wrap items-center gap-2 max-w-[68vw]">
        <div className="px-3.5 py-2 rounded-2xl bg-[#030712]/88 border border-cyan-500/35 text-[#F8FAFC] text-xs font-medium backdrop-blur-sm">
          <strong>WASD / Arrows</strong> Ride Light-Cycle • <strong>Shift</strong> Boost •
          <strong>Space / Click</strong> in Slow-Mo Standoff!
        </div>
        <div className="px-3.5 py-2 rounded-2xl bg-[#030712]/88 border border-cyan-500/35 text-cyan-200 text-xs font-medium">
          {waveBrief}
        </div>
      </div>

      {/* Mobile / Tablet / iOS Touch Driving Controls */}
      <div className="md:hidden absolute bottom-4 left-3 z-20 flex items-end gap-2 touch-none">
        <div className="grid grid-cols-3 gap-1.5">
          <div />
          <button
            type="button"
            onPointerDown={() => { touchInputRef.current.up = true; }}
            onPointerUp={() => { touchInputRef.current.up = false; }}
            onPointerCancel={() => { touchInputRef.current.up = false; }}
            onPointerLeave={() => { touchInputRef.current.up = false; }}
            className="w-12 h-12 rounded-2xl bg-[#030712]/85 border border-cyan-400/50 text-[#00F0FF] font-black text-base active:bg-cyan-900/60"
          >
            ▲
          </button>
          <div />
          <button
            type="button"
            onPointerDown={() => { touchInputRef.current.left = true; }}
            onPointerUp={() => { touchInputRef.current.left = false; }}
            onPointerCancel={() => { touchInputRef.current.left = false; }}
            onPointerLeave={() => { touchInputRef.current.left = false; }}
            className="w-12 h-12 rounded-2xl bg-[#030712]/85 border border-cyan-400/50 text-[#00F0FF] font-black text-base active:bg-cyan-900/60"
          >
            ◀
          </button>
          <button
            type="button"
            onPointerDown={() => { touchInputRef.current.down = true; }}
            onPointerUp={() => { touchInputRef.current.down = false; }}
            onPointerCancel={() => { touchInputRef.current.down = false; }}
            onPointerLeave={() => { touchInputRef.current.down = false; }}
            className="w-12 h-12 rounded-2xl bg-[#030712]/85 border border-cyan-400/50 text-[#00F0FF] font-black text-base active:bg-cyan-900/60"
          >
            ▼
          </button>
          <button
            type="button"
            onPointerDown={() => { touchInputRef.current.right = true; }}
            onPointerUp={() => { touchInputRef.current.right = false; }}
            onPointerCancel={() => { touchInputRef.current.right = false; }}
            onPointerLeave={() => { touchInputRef.current.right = false; }}
            className="w-12 h-12 rounded-2xl bg-[#030712]/85 border border-cyan-400/50 text-[#00F0FF] font-black text-base active:bg-cyan-900/60"
          >
            ▶
          </button>
        </div>
        <button
          type="button"
          onPointerDown={() => { touchInputRef.current.boost = true; }}
          onPointerUp={() => { touchInputRef.current.boost = false; }}
          onPointerCancel={() => { touchInputRef.current.boost = false; }}
          onPointerLeave={() => { touchInputRef.current.boost = false; }}
          className="h-12 px-4 rounded-2xl bg-[#FF6B00]/90 border border-[#FFAA00] text-white font-black text-xs tracking-wider active:opacity-80"
        >
          BOOST
        </button>
      </div>

      {/* Live Tron Mini-Radar (compact on mobile) */}
      <div className="absolute bottom-3 right-3 z-20 rounded-2xl overflow-hidden border-2 border-[#00F0FF]/70 shadow-xl bg-[#030712] scale-90 sm:scale-100 origin-bottom-right">
        <canvas ref={radarCanvasRef} width={136} height={136} className="block" />
        <div className="text-[9px] font-mono text-center text-[#00F0FF] bg-[#030712] py-0.5 tracking-wider">
          TRON RADAR • 240m
        </div>
      </div>

      {/* Role Selector Modal */}
      {showRoleModal && (
        <div className="absolute inset-0 z-30 bg-black/80 flex items-center justify-center p-4">
          <div
            style={{ backgroundColor: "#070B14" }}
            className="w-full max-w-md border border-cyan-500/40 text-[#F8FAFC] rounded-3xl p-6 shadow-2xl flex flex-col gap-4"
          >
            <h3 className="text-lg font-bold">Choose or Type Your Real Role</h3>
            <div className="grid grid-cols-2 gap-2">
              {["CS Student", "Junior Frontend Dev", "Product Designer", "Data Analyst"].map((preset) => (
                <button
                  key={preset}
                  onClick={() => restartWithRole(preset)}
                  className="px-3 py-2.5 rounded-xl bg-slate-900 border border-cyan-500/25 hover:bg-[#FF6B00] hover:border-[#FF6B00] text-xs font-bold transition-colors cursor-pointer"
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
                className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-cyan-500/30 text-sm text-white"
              />
              <button
                type="submit"
                style={{ backgroundColor: "#FF6B00", color: "#FFFFFF" }}
                className="px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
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
        <div className="absolute inset-0 z-30 bg-black/85 flex items-center justify-center p-4">
          <div
            style={{ backgroundColor: "#070B14" }}
            className="w-full max-w-lg max-h-[88vh] overflow-y-auto border border-cyan-500/40 text-[#F8FAFC] rounded-3xl p-6 shadow-2xl flex flex-col gap-4"
          >
            <h2 className="text-xl font-bold">
              {runEnded.wonAllSix
                ? `TOTAL VICTORY! All 6 Skills AI-Proofed (${role})`
                : runEnded.survived
                ? `Survived! AI-Proof Report: ${role}`
                : `Overwhelmed by Pink Hunters: ${role}`}
            </h2>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="bg-slate-900 border border-cyan-500/20 rounded-xl p-2.5">
                <div className="text-[11px] text-slate-400">Score</div>
                <div className="text-lg font-bold">{runEnded.score}</div>
              </div>
              <div className="bg-slate-900 border border-cyan-500/20 rounded-xl p-2.5">
                <div className="text-[11px] text-slate-400">Skills Evolved</div>
                <div className="text-lg font-bold text-[#00F0FF]">
                  {runEnded.evolvedTasks.length}/6
                </div>
              </div>
              <div className="bg-slate-900 border border-cyan-500/20 rounded-xl p-2.5">
                <div className="text-[11px] text-slate-400">Wingman Max</div>
                <div className="text-lg font-bold text-[#FF6B00]">
                  {wingmanChancePct}%
                </div>
              </div>
            </div>

            {blueprint ? (
              <div className="bg-cyan-950/60 border border-cyan-500/40 rounded-2xl p-4 flex flex-col gap-2">
                <div className="text-xs font-bold text-cyan-300">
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
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-cyan-500/30 text-sm text-white"
                />
                <button
                  type="submit"
                  style={{ backgroundColor: "#00F0FF", color: "#030712" }}
                  className="px-4 py-2 rounded-xl text-sm font-bold cursor-pointer"
                >
                  Post Score
                </button>
              </form>
            ) : (
              <div className="text-xs font-semibold text-[#00F0FF]">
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
              style={{ backgroundColor: "#FF6B00", color: "#FFFFFF" }}
              className="w-full py-2.5 rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer hover:opacity-90"
            >
              <RotateCcw className="w-4 h-4" />
              Ride Again
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
