import { z } from "zod";

export const GameModeSchema = z.enum(["daily", "endless", "chaos", "custom"]);
export type GameMode = z.infer<typeof GameModeSchema>;

export const ZoneIdSchema = z.enum([
  "hype_plaza",
  "quiet_rooftop",
  "group_circle",
  "open_mic",
]);
export type ZoneId = z.infer<typeof ZoneIdSchema>;

export const HonestChoiceSchema = z.object({
  id: z.string().min(1).max(20),
  label: z.string().min(3).max(64),
  tone: z.enum(["direct", "vulnerable", "boundary"]),
});
export type HonestChoice = z.infer<typeof HonestChoiceSchema>;

export const FomoLureSchema = z.object({
  id: z.string().min(1).max(32),
  label: z.string().min(3).max(42),
  hookLine: z.string().min(4).max(110),
  pullStrength: z.number().min(30).max(150),
  speed: z.number().min(45).max(165),
  accentColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
});
export type FomoLure = z.infer<typeof FomoLureSchema>;

export const GroupDilemmaSchema = z.object({
  id: z.string().min(1).max(32),
  circleName: z.string().min(3).max(40),
  pressureLine: z.string().min(4).max(150),
  filterSpeed: z.number().min(1.0).max(2.6),
  choices: z.array(HonestChoiceSchema).min(3).max(3),
});
export type GroupDilemma = z.infer<typeof GroupDilemmaSchema>;

export const DirectorWorldResponseSchema = z.object({
  worldTitle: z.string().min(3).max(60),
  moodNote: z.string().min(4).max(140),
  lures: z.array(FomoLureSchema).min(3).max(7),
  dilemmas: z.array(GroupDilemmaSchema).min(2).max(4),
  source: z.enum(["groq", "gemini", "deterministic"]).optional(),
});
export type DirectorWorldResponse = z.infer<typeof DirectorWorldResponseSchema>;

export const UnsaidEvalRequestSchema = z.object({
  action: z.literal("evaluate_breakthrough"),
  mode: GameModeSchema,
  circleName: z.string().min(1).max(40),
  pressureLine: z.string().min(1).max(150),
  chosenLabel: z.string().min(1).max(80),
  chosenTone: z.enum(["direct", "vulnerable", "boundary"]),
  timingHit: z.enum(["perfect", "good", "missed"]),
});

export const UnsaidEvalResponseSchema = z.object({
  brokeThrough: z.boolean(),
  clarityDelta: z.number().min(-22).max(25),
  unsaidRelief: z.number().min(0).max(45),
  crowdReaction: z.string().min(4).max(140),
  source: z.enum(["groq", "gemini", "deterministic"]).optional(),
});
export type UnsaidEvalResponse = z.infer<typeof UnsaidEvalResponseSchema>;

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
  kind: "bench" | "planter" | "wall";
  x: number;
  y: number;
  w: number;
  h: number;
  radius: number;
  color: string;
}
