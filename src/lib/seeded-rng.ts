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
      id: "snack_table",
      label: "Snack Table",
      subtitle: "+Battery / Bite",
      x: 44,
      y: 44,
      w: 170,
      h: 96,
      color: "#F2E6D0",
      borderColor: "#D6BC8B",
    },
    {
      id: "balcony",
      label: "Balcony Air",
      subtitle: "Calm Shield +Recharge",
      x: WORLD_WIDTH - 204,
      y: 44,
      w: 160,
      h: 112,
      color: "#DFECE4",
      borderColor: "#7FB093",
    },
    {
      id: "kitchen",
      label: "Chai & Water",
      subtitle: "Grab Drink Excuse",
      x: 44,
      y: WORLD_HEIGHT - 144,
      w: 170,
      h: 100,
      color: "#E8ECEF",
      borderColor: "#9FB3C8",
    },
    {
      id: "exit_door",
      label: "Polite Exit",
      subtitle: "Escape When Ready",
      x: WORLD_WIDTH - 194,
      y: WORLD_HEIGHT - 124,
      w: 150,
      h: 80,
      color: "#FCE8E3",
      borderColor: "#D94E34",
    },
  ];

  // Central smooth rounded furniture pieces placed in safe corridors so nothing blocks spawn or zones
  const centerJitterX = Math.round((rng() - 0.5) * 36);
  const centerJitterY = Math.round((rng() - 0.5) * 24);

  const obstacles: RoomObstacle[] = [
    {
      id: "sofa-north",
      kind: "sofa",
      x: 360 + centerJitterX,
      y: 130,
      w: 210,
      h: 54,
      radius: 22,
      color: "#D8CFC2",
    },
    {
      id: "coffee-table",
      kind: "table",
      x: 415 + centerJitterX,
      y: 265 + centerJitterY,
      w: 130,
      h: 74,
      radius: 24,
      color: "#C8A986",
    },
    {
      id: "sofa-south",
      kind: "sofa",
      x: 360 - Math.round(centerJitterX * 0.5),
      y: 420,
      w: 210,
      h: 54,
      radius: 22,
      color: "#D8CFC2",
    },
    {
      id: "plant-west",
      kind: "plant",
      x: 240,
      y: 265,
      w: 58,
      h: 58,
      radius: 29,
      color: "#76A488",
    },
    {
      id: "plant-east",
      kind: "plant",
      x: 660,
      y: 270,
      w: 58,
      h: 58,
      radius: 29,
      color: "#76A488",
    },
  ];

  if (mode === "chaos") {
    obstacles.push({
      id: "chaos-island",
      kind: "counter",
      x: 640,
      y: 130,
      w: 74,
      h: 74,
      radius: 26,
      color: "#CEBEA8",
    });
  }

  return { zones, obstacles };
}
