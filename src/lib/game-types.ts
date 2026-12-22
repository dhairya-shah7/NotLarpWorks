import { z } from "zod";

export const GameModeSchema = z.enum(["daily", "endless", "chaos", "custom"]);
export type GameMode = z.infer<typeof GameModeSchema>;

export const ZoneIdSchema = z.enum([
  "snack_table",
  "balcony",
  "kitchen",
  "exit_door",
]);
export type ZoneId = z.infer<typeof ZoneIdSchema>;

export const DeflectionOptionSchema = z.object({
  id: z.string().min(1).max(40),
  label: z.string().min(2).max(48),
  tacticType: z.enum(["redirect", "prop", "exit", "humor"]),
});
export type DeflectionOption = z.infer<typeof DeflectionOptionSchema>;

export const GuestPersonaSchema = z.object({
  id: z.string().min(1).max(40),
  name: z.string().min(2).max(36),
  archetype: z.string().min(2).max(40),
  opener: z.string().min(4).max(160),
  weaknessTag: z.enum(["redirect", "prop", "exit", "humor"]),
  speed: z.number().min(50).max(220),
  visionRange: z.number().min(90).max(220),
  visionAngleDeg: z.number().min(40).max(110),
  drainRate: z.number().min(6).max(28),
  accentColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  deflections: z.array(DeflectionOptionSchema).min(3).max(4),
});
export type GuestPersona = z.infer<typeof GuestPersonaSchema>;

export const DirectorCastResponseSchema = z.object({
  venueTitle: z.string().min(3).max(60),
  twistNote: z.string().min(4).max(140),
  guests: z.array(GuestPersonaSchema).min(3).max(8),
  source: z.enum(["groq", "gemini", "deterministic"]).optional(),
});
export type DirectorCastResponse = z.infer<typeof DirectorCastResponseSchema>;

export const DeflectionEvalRequestSchema = z.object({
  action: z.literal("evaluate_deflection"),
  mode: GameModeSchema,
  guestName: z.string().min(1).max(40),
  guestArchetype: z.string().min(1).max(40),
  guestOpener: z.string().min(1).max(160),
  weaknessTag: z.enum(["redirect", "prop", "exit", "humor"]),
  chosenLabel: z.string().min(1).max(60),
  chosenTactic: z.enum(["redirect", "prop", "exit", "humor"]),
  hasDrinkProp: z.boolean(),
});

export const DeflectionEvalResponseSchema = z.object({
  success: z.boolean(),
  batteryDelta: z.number().min(-25).max(18),
  stunSeconds: z.number().min(1.5).max(7),
  guestReaction: z.string().min(4).max(140),
  playerLine: z.string().min(4).max(120),
  source: z.enum(["groq", "gemini", "deterministic"]).optional(),
});
export type DeflectionEvalResponse = z.infer<typeof DeflectionEvalResponseSchema>;

export interface RoomZone {
  id: ZoneId;
  label: string;
  subtitle: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  borderColor: string;
}

export interface RoomObstacle {
  id: string;
  kind: "sofa" | "table" | "plant" | "counter";
  x: number;
  y: number;
  w: number;
  h: number;
  radius: number;
  color: string;
}
