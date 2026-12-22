"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  ExternalLink,
  Plus,
  Radar,
  ShieldAlert,
  Sparkles,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { InspectReport } from "@/lib/inspect-types";
import { sfx } from "@/lib/sound";

interface TargetBuildingDef {
  id: string;
  label: string;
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
  radius: number;
}

const INITIAL_TARGETS: TargetBuildingDef[] = [
  {
    id: "notlarp",
    label: "NotLarpWorks (Live)",
    repoUrl: "https://github.com/dhairya-shah7/NotLarpWorks",
    x: -16,
    z: -14,
  },
  {
    id: "threejs",
    label: "Three.js Engine",
    repoUrl: "https://github.com/mrdoob/three.js",
    liveUrl: "https://threejs.org",
    x: 16,
    z: -14,
  },
  {
    id: "nextjs",
    label: "Vercel Next.js",
    repoUrl: "https://github.com/vercel/next.js",
    liveUrl: "https://nextjs.org",
    x: -16,
    z: 14,
  },
  {
    id: "vaporware",
    label: "Suspect Vaporware",
    repoUrl: "https://github.com/dhairya-shah7/nonexistent-vaporware-999",
    liveUrl: "https://httpstat.us/500",
    x: 16,
    z: 14,
  },
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function createRoadTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d")!;

  // Warm sunlit courtyard ground
  ctx.fillStyle = "#E8C391";
  ctx.fillRect(0, 0, 512, 512);

  // Subtle terrain grain
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.06)" : "rgba(120,80,40,0.05)";
    ctx.fillRect(Math.random() * 512, Math.random() * 512, 4, 4);
  }

  // Main Cross Avenues (Asphalt)
  ctx.fillStyle = "#3C3D42";
  ctx.fillRect(216, 0, 80, 512);
  ctx.fillRect(0, 216, 512, 80);

  // Sidewalk curbs
  ctx.fillStyle = "#D6C7B2";
  ctx.fillRect(208, 0, 8, 512);
  ctx.fillRect(296, 0, 8, 512);
  ctx.fillRect(0, 208, 512, 8);
  ctx.fillRect(0, 296, 512, 8);

  // Dashed road center markings
  ctx.fillStyle = "#F5E6C4";
  for (let y = 12; y < 512; y += 36) {
    if (y > 205 && y < 305) continue;
    ctx.fillRect(253, y, 6, 18);
  }
  for (let x = 12; x < 512; x += 36) {
    if (x > 205 && x < 305) continue;
    ctx.fillRect(x, 253, 18, 6);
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
  ctx.font = "bold 34px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(title.slice(0, 24), 256, 72);

  ctx.fillStyle = "#94D2BD";
  ctx.font = "600 22px system-ui, sans-serif";
  ctx.fillText(subtitle.slice(0, 34), 256, 118);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildTechBuilding(def: TargetBuildingDef): BuildingRuntime {
  const group = new THREE.Group();
  group.position.set(def.x, 0, def.z);

  const facadeGroup = new THREE.Group();

  // Concrete / stone stepped base
  const base = new THREE.Mesh(
    new RoundedBoxGeometry(7.2, 0.7, 7.2, 3, 0.2),
    new THREE.MeshStandardMaterial({ color: 0xd8cfc2, roughness: 0.8 })
  );
  base.position.y = 0.35;
  base.receiveShadow = true;
  base.castShadow = true;
  group.add(base);

  // Main Tower
  const body = new THREE.Mesh(
    new RoundedBoxGeometry(5.6, 6.2, 5.6, 4, 0.35),
    new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 0.55, metalness: 0.08 })
  );
  body.position.y = 3.5;
  body.castShadow = true;
  body.receiveShadow = true;
  facadeGroup.add(body);

  // Recessed Glowing Windows (front & sides)
  const windowMat = new THREE.MeshStandardMaterial({
    color: 0x64b5f6,
    emissive: 0x2b6cb0,
    emissiveIntensity: 0.55,
    roughness: 0.2,
  });

  for (let row = 0; row < 3; row++) {
    for (let col = -1; col <= 1; col++) {
      const win = new THREE.Mesh(
        new RoundedBoxGeometry(1.1, 1.0, 0.2, 2, 0.08),
        windowMat
      );
      win.position.set(col * 1.55, 2.0 + row * 1.5, 2.82);
      facadeGroup.add(win);
    }
  }

  // Rooftop Accent Cap + Beacon
  const roof = new THREE.Mesh(
    new RoundedBoxGeometry(5.9, 0.5, 5.9, 3, 0.18),
    new THREE.MeshStandardMaterial({ color: 0x2d2a32, roughness: 0.5 })
  );
  roof.position.y = 6.75;
  roof.castShadow = true;
  facadeGroup.add(roof);

  const beaconMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 20, 20),
    new THREE.MeshStandardMaterial({
      color: 0xf6ad55,
      emissive: 0xdd6b20,
      emissiveIntensity: 1.1,
    })
  );
  beaconMesh.position.y = 7.55;
  facadeGroup.add(beaconMesh);

  // Floating 3D Signboard
  const signTex = createSignTexture(
    def.label,
    def.repoUrl ? "GitHub + Live Probe" : "Live URL Probe"
  );
  const sign = new THREE.Mesh(
    new RoundedBoxGeometry(5.2, 1.6, 0.25, 2, 0.1),
    new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.4 })
  );
  sign.position.set(0, 5.5, 3.05);
  sign.castShadow = true;
  facadeGroup.add(sign);

  group.add(facadeGroup);

  // Drive-In Scan Pad in front of building (facing road)
  const padZ = def.z < 0 ? 5.6 : -5.6;
  const padMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(2.3, 2.5, 0.14, 32),
    new THREE.MeshStandardMaterial({
      color: 0x64b5f6,
      emissive: 0x2b6cb0,
      emissiveIntensity: 0.45,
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
  headlights: THREE.Mesh[];
} {
  const group = new THREE.Group();

  // Chassis
  const chassis = new THREE.Mesh(
    new RoundedBoxGeometry(1.7, 0.65, 2.7, 4, 0.25),
    new THREE.MeshStandardMaterial({ color: 0xd94e34, roughness: 0.35, metalness: 0.15 })
  );
  chassis.position.y = 0.65;
  chassis.castShadow = true;
  group.add(chassis);

  // Cabin
  const cabin = new THREE.Mesh(
    new RoundedBoxGeometry(1.32, 0.62, 1.35, 4, 0.24),
    new THREE.MeshStandardMaterial({ color: 0x1e1b18, roughness: 0.2, metalness: 0.3 })
  );
  cabin.position.set(0, 1.18, -0.15);
  cabin.castShadow = true;
  group.add(cabin);

  // Headlights (+Z front)
  const hlMat = new THREE.MeshStandardMaterial({
    color: 0xfff3c4,
    emissive: 0xffd166,
    emissiveIntensity: 1.4,
  });
  const hlGeo = new THREE.SphereGeometry(0.16, 12, 12);
  const hl1 = new THREE.Mesh(hlGeo, hlMat);
  hl1.position.set(-0.52, 0.68, 1.32);
  const hl2 = new THREE.Mesh(hlGeo, hlMat);
  hl2.position.set(0.52, 0.68, 1.32);
  group.add(hl1, hl2);

  // Rooftop Forensic Radar Dish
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

  // 4 Smooth Wheels
  const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.28, 20);
  wheelGeo.rotateZ(Math.PI / 2);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x222026, roughness: 0.8 });
  const offsets = [
    [-0.92, 0.38, 0.85],
    [0.92, 0.38, 0.85],
    [-0.92, 0.38, -0.85],
    [0.92, 0.38, -0.85],
  ];
  const wheels: THREE.Mesh[] = [];
  for (const [wx, wy, wz] of offsets) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(wx, wy, wz);
    w.castShadow = true;
    group.add(w);
    wheels.push(w);
  }

  return { group, wheels, dish, headlights: [hl1, hl2] };
}

export default function CityWorld3D() {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [score, setScore] = useState(0);
  const [scannedCount, setScannedCount] = useState(0);
  const [nearbyLabel, setNearbyLabel] = useState<string | null>(null);
  const [scanningLabel, setScanningLabel] = useState<string | null>(null);
  const [activeReport, setActiveReport] = useState<InspectReport | null>(null);
  const [muted, setMuted] = useState(false);

  // Custom Building Spawner Bar
  const [showSpawner, setShowSpawner] = useState(false);
  const [customRepo, setCustomRepo] = useState("");
  const [customLive, setCustomLive] = useState("");

  const sceneApiRef = useRef<{
    spawnBuilding: (repoUrl: string, liveUrl: string) => void;
    triggerScan: () => void;
  } | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let disposed = false;
    let rafId = 0;

    // 1. Scene, Sky, Fog, ToneMapping, IBL
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf6d5ae);
    scene.fog = new THREE.Fog(0xf6d5ae, 42, 105);

    const camera = new THREE.PerspectiveCamera(
      48,
      container.clientWidth / container.clientHeight,
      0.1,
      180
    );

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    // Selective HDR Bloom
    const renderTarget = new THREE.WebGLRenderTarget(
      container.clientWidth,
      container.clientHeight,
      { type: THREE.HalfFloatType }
    );
    const composer = new EffectComposer(renderer, renderTarget);
    composer.addPass(new RenderPass(scene, camera));
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(container.clientWidth, container.clientHeight),
      0.28,
      0.6,
      0.92
    );
    composer.addPass(bloom);

    // Sun & Sky Bounce
    const hemi = new THREE.HemisphereLight(0xfff5e4, 0xd8a47f, 0.75);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff2db, 1.8);
    sun.position.set(28, 42, 24);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 4;
    sun.shadow.camera.far = 110;
    const d = 36;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    scene.add(sun);

    // 2. Ground City Grid + Distant Rolling Hills
    const roadTex = createRoadTexture();
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(92, 92),
      new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.9 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    // Distant Perimeter Hills (so it feels like an expansive world, not a floating box)
    const hillMat = new THREE.MeshStandardMaterial({ color: 0xdfa878, roughness: 0.92 });
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2;
      const dist = 54 + (i % 3) * 6;
      const hill = new THREE.Mesh(
        new THREE.SphereGeometry(12 + (i % 4) * 3, 20, 14),
        hillMat
      );
      hill.scale.set(1.6, 0.45, 1.6);
      hill.position.set(Math.cos(ang) * dist, -1.5, Math.sin(ang) * dist);
      scene.add(hill);
    }

    // Streetlamps & Rounded Trees
    const lampPositions = [
      [-6.5, -18],
      [6.5, -18],
      [-6.5, 18],
      [6.5, 18],
      [-18, -6.5],
      [18, -6.5],
      [-18, 6.5],
      [18, 6.5],
    ];
    for (const [lx, lz] of lampPositions) {
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.1, 0.14, 4.2, 10),
        new THREE.MeshStandardMaterial({ color: 0x2d2a32, metalness: 0.5 })
      );
      pole.position.set(lx, 2.1, lz);
      pole.castShadow = true;
      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.3, 12, 12),
        new THREE.MeshStandardMaterial({
          color: 0xfff3c4,
          emissive: 0xffd166,
          emissiveIntensity: 1.5,
        })
      );
      bulb.position.set(lx, 4.3, lz);
      scene.add(pole, bulb);
    }

    // Physics Props (Traffic Cones & Crates you can knock over!)
    const props: PhysicsProp[] = [];
    const coneGeo = new THREE.ConeGeometry(0.38, 0.85, 14);
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.5 });
    for (let i = 0; i < 12; i++) {
      const cx = (i % 2 === 0 ? -5.2 : 5.2) + (Math.random() - 0.5) * 1.5;
      const cz = -24 + i * 4.2;
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.set(cx, 0.42, cz);
      cone.castShadow = true;
      scene.add(cone);
      props.push({
        mesh: cone,
        x: cx,
        y: 0.42,
        z: cz,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        rz: 0,
        radius: 0.45,
      });
    }

    // 3. Target Buildings
    const buildings: BuildingRuntime[] = INITIAL_TARGETS.map((def) => {
      const b = buildTechBuilding(def);
      scene.add(b.group);
      return b;
    });

    // 4. Drivable Audit Rover
    const rover = createAuditRover();
    rover.group.position.set(0, 0, 6);
    scene.add(rover.group);

    // Laser Probe Beam (Rover -> Building during scan)
    const laserMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.85,
    });
    const laserMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 1, 8),
      laserMat
    );
    laserMesh.visible = false;
    scene.add(laserMesh);

    // Rover Physics State
    const car = {
      x: 0,
      z: 6,
      angle: Math.PI, // facing -Z down the avenue
      speed: 0,
      steerAngle: 0,
    };
    const keys = new Set<string>();
    let activeScanTarget: BuildingRuntime | null = null;
    let totalScore = 0;
    let totalScanned = 0;

    const runInspection = async (b: BuildingRuntime) => {
      if (b.status === "scanning") return;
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
        b.report = report;
        b.status = report.verdict;

        if (report.verdict === "REAL") {
          sfx.playDeflectSuccess();
          b.windowMat.color.setHex(0x4ade80);
          b.windowMat.emissive.setHex(0x16a34a);
          (b.beaconMesh.material as THREE.MeshStandardMaterial).color.setHex(0x22c55e);
          (b.beaconMesh.material as THREE.MeshStandardMaterial).emissive.setHex(0x16a34a);
          (b.padMesh.material as THREE.MeshStandardMaterial).color.setHex(0x22c55e);
          totalScore += 300;
        } else if (report.verdict === "SUSPICIOUS") {
          sfx.playChaiGrab();
          b.windowMat.color.setHex(0xfbbf24);
          b.windowMat.emissive.setHex(0xd97706);
          (b.beaconMesh.material as THREE.MeshStandardMaterial).color.setHex(0xf59e0b);
          (b.padMesh.material as THREE.MeshStandardMaterial).color.setHex(0xf59e0b);
          totalScore += 180;
        } else {
          sfx.playDeflectFail();
          b.windowMat.color.setHex(0xf87171);
          b.windowMat.emissive.setHex(0xdc2626);
          (b.beaconMesh.material as THREE.MeshStandardMaterial).color.setHex(0xef4444);
          (b.beaconMesh.material as THREE.MeshStandardMaterial).emissive.setHex(0xdc2626);
          (b.padMesh.material as THREE.MeshStandardMaterial).color.setHex(0xef4444);
          b.collapseAnim = 0.01;
          totalScore += 250;
        }

        totalScanned += 1;
        setScore(totalScore);
        setScannedCount(totalScanned);
        setActiveReport(report);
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

        // Air-drop ahead of the Rover
        const sx = clamp(car.x + Math.sin(car.angle) * 14, -32, 32);
        const sz = clamp(car.z + Math.cos(car.angle) * 14, -32, 32);

        const newB = buildTechBuilding({
          id: `custom-${Date.now()}`,
          label: cleanLabel,
          repoUrl: repoUrl || undefined,
          liveUrl: liveUrl || undefined,
          x: sx,
          z: sz,
        });
        newB.group.position.y = 14; // drop animation!
        scene.add(newB.group);
        buildings.push(newB);
        runInspection(newB);
      },
      triggerScan: () => {
        let closest: BuildingRuntime | null = null;
        let minDist = 10;
        for (const b of buildings) {
          const padZ = b.def.z + (b.def.z < 0 ? 5.6 : -5.6);
          const dist = Math.hypot(car.x - b.def.x, car.z - padZ);
          if (dist < minDist) {
            minDist = dist;
            closest = b;
          }
        }
        if (closest) {
          if (closest.report) {
            setActiveReport(closest.report);
          } else {
            runInspection(closest);
          }
        }
      },
    };

    // Keyboard listeners
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === "INPUT" ||
        document.activeElement?.tagName === "TEXTAREA"
      ) {
        return;
      }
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
      composer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener("resize", onResize);

    // 5. 60 FPS Game Loop
    let lastTime = performance.now();
    let uiAcc = 0;

    const animate = (now: number) => {
      if (disposed) return;
      rafId = requestAnimationFrame(animate);

      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      // Arcade Rover Controls
      const accel = keys.has("shift") ? 28 : 19;
      const maxSpeed = keys.has("shift") ? 22 : 14;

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
        const dir = car.speed >= 0 ? 1 : -1;
        car.angle += steerInput * 2.5 * dt * dir;
      }

      const nx = clamp(car.x + Math.sin(car.angle) * car.speed * dt, -42, 42);
      const nz = clamp(car.z + Math.cos(car.angle) * car.speed * dt, -42, 42);

      // Building Box Collision
      let blocked = false;
      for (const b of buildings) {
        if (Math.abs(nx - b.def.x) < 4.2 && Math.abs(nz - b.def.z) < 4.2) {
          blocked = true;
          car.speed *= -0.35;
          break;
        }
      }
      if (!blocked) {
        car.x = nx;
        car.z = nz;
      }

      rover.group.position.set(car.x, 0, car.z);
      rover.group.rotation.y = car.angle;
      rover.dish.rotation.y += dt * (activeScanTarget ? 9 : 1.5);
      for (const w of rover.wheels) {
        w.rotation.x += car.speed * dt * 1.8;
      }

      // Knockable Cones Physics
      for (const p of props) {
        const dist = Math.hypot(car.x - p.x, car.z - p.z);
        if (dist < 1.55) {
          const push = Math.max(4, Math.abs(car.speed) * 1.15);
          const dx = (p.x - car.x) / (dist || 1);
          const dz = (p.z - car.z) / (dist || 1);
          p.vx = dx * push;
          p.vz = dz * push;
          p.vy = 3.2;
        }
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        p.y = Math.max(0.42, p.y + p.vy * dt);
        if (p.y > 0.42) p.vy -= 14 * dt;
        else p.vy = 0;
        p.vx *= Math.pow(0.08, dt);
        p.vz *= Math.pow(0.08, dt);
        if (Math.hypot(p.vx, p.vz) > 0.5) {
          p.rx += p.vz * dt * 1.2;
          p.rz -= p.vx * dt * 1.2;
        }
        p.mesh.position.set(p.x, p.y, p.z);
        p.mesh.rotation.set(p.rx, 0, p.rz);
      }

      // Building Air-Drop & LARP Collapse Animations + Nearby Pad Detection
      let near: BuildingRuntime | null = null;
      for (const b of buildings) {
        if (b.group.position.y > 0) {
          b.group.position.y = Math.max(0, b.group.position.y - dt * 26);
        }
        if (b.status === "LARP" && b.collapseAnim > 0 && b.collapseAnim < 1) {
          b.collapseAnim = Math.min(1, b.collapseAnim + dt * 2.2);
          b.facadeGroup.rotation.z = Math.sin(b.collapseAnim * Math.PI * 0.5) * 0.28;
          b.facadeGroup.position.y = -b.collapseAnim * 0.55;
        }
        const padZ = b.def.z + (b.def.z < 0 ? 5.6 : -5.6);
        if (Math.hypot(car.x - b.def.x, car.z - padZ) < 4.5) {
          near = b;
        }
      }

      // Laser Sweep during scan
      if (activeScanTarget) {
        laserMesh.visible = true;
        const start = new THREE.Vector3(car.x, 1.85, car.z);
        const end = new THREE.Vector3(
          activeScanTarget.def.x,
          4.2 + Math.sin(now * 0.01) * 1.5,
          activeScanTarget.def.z
        );
        const diff = new THREE.Vector3().subVectors(end, start);
        laserMesh.position.copy(start).addScaledVector(diff, 0.5);
        laserMesh.scale.set(1, diff.length(), 1);
        laserMesh.quaternion.setFromUnitVectors(
          new THREE.Vector3(0, 1, 0),
          diff.normalize()
        );
      }

      // Low-Angle Chase Camera (Bruno Simon feel)
      const camOffsetX = -Math.sin(car.angle) * 11.5;
      const camOffsetZ = -Math.cos(car.angle) * 11.5;
      camera.position.x += (car.x + camOffsetX - camera.position.x) * Math.min(1, dt * 4.5);
      camera.position.y += (8.2 - camera.position.y) * Math.min(1, dt * 4.5);
      camera.position.z += (car.z + camOffsetZ - camera.position.z) * Math.min(1, dt * 4.5);
      camera.lookAt(car.x + Math.sin(car.angle) * 3, 1.6, car.z + Math.cos(car.angle) * 3);

      uiAcc += dt;
      if (uiAcc >= 0.12) {
        uiAcc = 0;
        setNearbyLabel(near ? near.def.label : null);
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
      pmrem.dispose();
      composer.dispose();
      renderer.dispose();
    };
  }, []);

  return (
    <div className="relative w-screen h-screen overflow-hidden select-none bg-[#F6D5AE]">
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* Minimal Top-Left Brand + Spawn Any Repo/URL Button */}
      <div className="absolute top-4 left-4 z-20 flex items-center gap-2 flex-wrap">
        <div className="flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-[#1E1B18]/88 text-[#FAF6F0] backdrop-blur-sm shadow-md">
          <Radar className="w-4 h-4 text-[#4ADE80]" />
          <span className="text-xs font-bold tracking-tight">
            NotLarp.works • 3D Forensic City
          </span>
        </div>

        <button
          onClick={() => setShowSpawner((s) => !s)}
          className="px-3.5 py-2 rounded-2xl bg-[#D94E34] hover:bg-[#BE422A] text-white text-xs font-bold flex items-center gap-1.5 shadow-md cursor-pointer transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Inspect Any GitHub / URL</span>
        </button>
      </div>

      {/* Minimal Top-Right Score & Sound */}
      <div className="absolute top-4 right-4 z-20 flex items-center gap-2">
        <div className="px-3 py-2 rounded-2xl bg-[#FFFDF9]/90 backdrop-blur-sm border border-[#E2D8C8] text-xs font-bold text-[#1E1B18] flex items-center gap-1.5 shadow-sm">
          <Cpu className="w-3.5 h-3.5 text-[#2563EB]" />
          <span>Audited: {scannedCount}</span>
        </div>
        <div className="px-3 py-2 rounded-2xl bg-[#FFFDF9]/90 backdrop-blur-sm border border-[#E2D8C8] text-xs font-bold text-[#1E1B18] flex items-center gap-1.5 shadow-sm">
          <Trophy className="w-3.5 h-3.5 text-[#B86B28]" />
          <span>{score}</span>
        </div>
        <button
          onClick={() => {
            const next = !muted;
            sfx.muted = next;
            setMuted(next);
          }}
          className="p-2 rounded-2xl bg-[#FFFDF9]/90 backdrop-blur-sm border border-[#E2D8C8] text-[#1E1B18] shadow-sm cursor-pointer"
        >
          {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
      </div>

      {/* Dynamic Target Spawner Popover */}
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
          className="absolute top-16 left-4 z-30 w-80 sm:w-96 bg-[#FFFDF9]/95 backdrop-blur-md border border-[#E2D8C8] rounded-3xl p-4 shadow-2xl flex flex-col gap-2.5"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#1E1B18]">
              Air-Drop a 3D Building to Audit
            </span>
            <button
              type="button"
              onClick={() => setShowSpawner(false)}
              className="p-1 text-[#6B6257] hover:text-[#1E1B18] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <input
            type="url"
            value={customRepo}
            onChange={(e) => setCustomRepo(e.target.value)}
            placeholder="GitHub Repo URL (https://github.com/user/repo)"
            className="px-3 py-2 rounded-xl border border-[#DDD4C2] bg-white text-xs text-[#1E1B18]"
          />
          <input
            type="url"
            value={customLive}
            onChange={(e) => setCustomLive(e.target.value)}
            placeholder="Live Website URL (https://...)"
            className="px-3 py-2 rounded-xl border border-[#DDD4C2] bg-white text-xs text-[#1E1B18]"
          />
          <button
            type="submit"
            disabled={!customRepo.trim() && !customLive.trim()}
            className="py-2 rounded-xl bg-[#1E1B18] text-[#FAF6F0] text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            Spawn Building &amp; Fire Probe
          </button>
        </form>
      )}

      {/* Nearby Scan Prompt */}
      {nearbyLabel && !scanningLabel && (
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
          <span>Running GitHub &amp; Live HTTP Forensics on {scanningLabel}...</span>
        </div>
      )}

      {/* Bottom Controls Hint */}
      <div className="absolute bottom-4 left-4 z-20 px-3.5 py-2 rounded-2xl bg-[#1E1B18]/80 text-[#FAF6F0] text-xs font-medium backdrop-blur-sm">
        Drive: <strong>WASD / Arrows</strong> • Boost: <strong>Shift</strong> •
        Probe Building: <strong>Space / E</strong>
      </div>

      {/* Forensic Evidence Dossier Drawer */}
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
            <button
              onClick={() => setActiveReport(null)}
              className="p-1 text-[#6B6257] hover:text-[#1E1B18] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <p className="text-xs text-[#3F3933] leading-relaxed bg-[#F6F1E7] rounded-2xl p-3">
            {activeReport.summary}
          </p>

          {activeReport.repoMetrics && (
            <div className="grid grid-cols-3 gap-1.5 text-center">
              <div className="bg-[#F6F1E7] rounded-xl p-2">
                <div className="text-[10px] text-[#6B6257]">Commits</div>
                <div className="text-sm font-bold">
                  {activeReport.repoMetrics.commitCountSampled}
                </div>
              </div>
              <div className="bg-[#F6F1E7] rounded-xl p-2">
                <div className="text-[10px] text-[#6B6257]">AI/SDK Hits</div>
                <div className="text-sm font-bold text-[#2F855A]">
                  {activeReport.repoMetrics.aiSdkSignals}
                </div>
              </div>
              <div className="bg-[#F6F1E7] rounded-xl p-2">
                <div className="text-[10px] text-[#6B6257]">Stubs</div>
                <div className="text-sm font-bold text-[#D94E34]">
                  {activeReport.repoMetrics.stubOrMockHits}
                </div>
              </div>
            </div>
          )}

          {activeReport.liveProbe && (
            <div className="text-xs bg-[#F6F1E7] rounded-xl px-3 py-2 flex items-center justify-between">
              <span>
                HTTP{" "}
                <strong>{activeReport.liveProbe.httpStatus ?? "ERR"}</strong>
                {activeReport.liveProbe.latencyMs !== null
                  ? ` • ${activeReport.liveProbe.latencyMs}ms`
                  : ""}
              </span>
              <a
                href={activeReport.liveProbe.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[#2563EB] font-semibold hover:underline"
              >
                Open <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <div className="text-[11px] font-bold text-[#6B6257] uppercase">
              Verified Evidence
            </div>
            {activeReport.evidence.map((ev, idx) => (
              <div
                key={idx}
                className="text-xs rounded-xl bg-white border border-[#E6DEC8] px-3 py-2 flex flex-col gap-0.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#1E1B18]">
                    {ev.finding}
                  </span>
                  <span
                    className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                      ev.status === "pass"
                        ? "bg-[#DCFCE7] text-[#166534]"
                        : ev.status === "warn"
                        ? "bg-[#FEF3C7] text-[#92400E]"
                        : "bg-[#FEE2E2] text-[#991B1B]"
                    }`}
                  >
                    {ev.status}
                  </span>
                </div>
                {ev.location && (
                  <span className="font-mono text-[10px] text-[#6B6257]">
                    {ev.location}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
