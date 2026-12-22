import { z } from "zod";

export const InspectRequestSchema = z.object({
  repoUrl: z.string().trim().max(200).optional(),
  liveUrl: z.string().trim().max(200).optional(),
  label: z.string().trim().max(60).optional(),
});

export const EvidenceItemSchema = z.object({
  category: z.enum(["git", "code", "live", "ai_craft"]),
  status: z.enum(["pass", "warn", "flag"]),
  finding: z.string().min(3).max(180),
  location: z.string().max(80).optional(),
});

export const InspectReportSchema = z.object({
  targetLabel: z.string(),
  verdict: z.enum(["REAL", "SUSPICIOUS", "LARP"]),
  larpScore: z.number().int().min(0).max(100), // 0 = 100% real, 100 = pure LARP
  summary: z.string().min(6).max(260),
  repoMetrics: z
    .object({
      fullName: z.string(),
      createdAt: z.string(),
      stars: z.number(),
      commitCountSampled: z.number(),
      filesScanned: z.number(),
      aiSdkSignals: z.number(),
      stubOrMockHits: z.number(),
    })
    .nullable(),
  liveProbe: z
    .object({
      url: z.string(),
      httpStatus: z.number().nullable(),
      latencyMs: z.number().nullable(),
      hasRealHtml: z.boolean(),
      title: z.string().nullable(),
      error: z.string().nullable(),
    })
    .nullable(),
  evidence: z.array(EvidenceItemSchema).min(2).max(10),
  source: z.enum(["groq", "gemini", "deterministic"]),
});

export type EvidenceItem = z.infer<typeof EvidenceItemSchema>;
export type InspectReport = z.infer<typeof InspectReportSchema>;
