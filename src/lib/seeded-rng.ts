import type { GameMode, RoomObstacle, RoomZone } from "./game-types";

export function hashSeed(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createRng(seedStr: string): () => number {
  let a = hashSeed(seedStr) || 1337;
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getDailyDateKey(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export const WORLD_WIDTH = 960;
export const WORLD_HEIGHT = 600;

export function buildRoomLayout(mode: GameMode, seedKey: string): {
  zones: RoomZone[];
  obstacles: RoomObstacle[];
} {
  const rng = createRng(`${mode}:${seedKey}`);

  const zones: RoomZone[] = [
    {
      id: "hype_plaza",
      label: "Hype Plaza",
      subtitle: "FOMO Spawns Here",
      x: 42,
      y: 42,
      w: 175,
      h: 96,
      color: "#FCE8E3",
      borderColor: "#E09F90",
    },
    {
      id: "quiet_rooftop",
      label: "Quiet Rooftop",
      subtitle: "+Clarity & Shared Echoes",
      x: WORLD_WIDTH - 216,
      y: 42,
      w: 174,
      h: 112,
      color: "#DFECE4",
      borderColor: "#7FB093",
    },
    {
      id: "group_circle",
      label: "The Group Circle",
      subtitle: "Press E to Speak Up",
      x: 42,
      y: WORLD_HEIGHT - 144,
      w: 185,
      h: 102,
      color: "#F2E8D5",
      borderColor: "#C8A986",
    },
    {
      id: "open_mic",
      label: "Anonymous Open Mic",
      subtitle: "Unlock by Speaking Up",
      x: WORLD_WIDTH - 210,
      y: WORLD_HEIGHT - 130,
      w: 168,
      h: 88,
      color: "#E8ECEF",
      borderColor: "#5C7C99",
    },
  ];

  const jitterX = Math.round((rng() - 0.5) * 32);
  const jitterY = Math.round((rng() - 0.5) * 20);

  const obstacles: RoomObstacle[] = [
    {
      id: "bench-north",
      kind: "bench",
      x: 365 + jitterX,
      y: 135,
      w: 200,
      h: 52,
      radius: 24,
      color: "#D8CFC2",
    },
    {
      id: "center-wall",
      kind: "wall",
      x: 410 + jitterX,
      y: 265 + jitterY,
      w: 136,
      h: 72,
      radius: 26,
      color: "#C8A986",
    },
    {
      id: "bench-south",
      kind: "bench",
      x: 365 - Math.round(jitterX * 0.5),
      y: 422,
      w: 200,
      h: 52,
      radius: 24,
      color: "#D8CFC2",
    },
    {
      id: "planter-west",
      kind: "planter",
      x: 246,
      y: 266,
      w: 58,
      h: 58,
      radius: 29,
      color: "#76A488",
    },
    {
      id: "planter-east",
      kind: "planter",
      x: 656,
      y: 266,
      w: 58,
      h: 58,
      radius: 29,
      color: "#76A488",
    },
  ];

  if (mode === "chaos") {
    obstacles.push({
      id: "chaos-pillar",
      kind: "planter",
      x: 635,
      y: 135,
      w: 68,
      h: 68,
      radius: 34,
      color: "#B8846D",
    });
  }

  return { zones, obstacles };
}
