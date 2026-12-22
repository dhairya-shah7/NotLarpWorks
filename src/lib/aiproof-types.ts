import { z } from "zod";

export const RoleStationSchema = z.object({
  id: z.string().min(1).max(24),
  taskName: z.string().min(2).max(32),
  category: z.enum(["boilerplate", "analysis", "creative", "systems"]),
  vulnerability: z.enum(["high", "medium", "low"]),
  aiThreatNote: z.string().min(4).max(90),
  humanUpgrade: z.string().min(3).max(48),
  trapChoice: z.string().min(4).max(75).optional(),
  smartChoice: z.string().min(4).max(75).optional(),
});

export const RoleCityResponseSchema = z.object({
  roleTitle: z.string().min(2).max(48),
  waveBrief: z.string().min(4).max(140),
  stations: z.array(RoleStationSchema).min(6).max(6),
  source: z.enum(["groq", "gemini", "deterministic"]).optional(),
});

export type RoleStationDef = z.infer<typeof RoleStationSchema>;
export type RoleCityResponse = z.infer<typeof RoleCityResponseSchema>;

export const BlueprintResponseSchema = z.object({
  headline: z.string().min(4).max(110),
  steps: z.array(z.string().min(6).max(150)).min(3).max(3),
  source: z.enum(["groq", "gemini", "deterministic"]).optional(),
});

export type BlueprintResponse = z.infer<typeof BlueprintResponseSchema>;
