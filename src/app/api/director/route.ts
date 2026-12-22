import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  DeflectionEvalRequestSchema,
  DeflectionEvalResponseSchema,
  DirectorCastResponseSchema,
  GameModeSchema,
} from "@/lib/game-types";
import {
  buildDeterministicCast,
  evaluateDeterministicDeflection,
} from "@/lib/director-fallback";

const CastRequestSchema = z.object({
  action: z.literal("generate_cast"),
  mode: GameModeSchema,
  seedKey: z.string().min(1).max(64),
  wave: z.number().int().min(1).max(20).default(1),
  customScenario: z.string().trim().min(2).max(80).optional(),
});

const RequestSchema = z.discriminatedUnion("action", [
  CastRequestSchema,
  DeflectionEvalRequestSchema,
]);

// Simple in-memory sliding window rate limiter per IP
const ipHits = new Map<string, number[]>();
function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const windowMs = 60_000;
  const maxReq = 45;
  const hits = (ipHits.get(ip) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= maxReq) return true;
  hits.push(now);
  ipHits.set(ip, hits);
  return false;
}

async function callGroqJson(prompt: string): Promise<unknown | null> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) return null;

  try {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "openai/gpt-oss-20b",
        temperature: 0.75,
        max_tokens: 2400,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "You are the AI Game Director for Social Battery Survival, a witty stealth-and-escape browser game about surviving awkward small talk. Respond ONLY with valid JSON matching the requested schema.",
          },
          { role: "user", content: prompt },
        ],
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) return null;
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content;
    return typeof text === "string" ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

async function callGeminiJson(prompt: string): Promise<unknown | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(
      apiKey
    )}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.75,
        },
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) return null;
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    return typeof text === "string" ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (isRateLimited(ip)) {
    return NextResponse.json(
      { error: "Too many requests. Catch your breath!" },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request payload" },
      { status: 400 }
    );
  }

  const payload = parsed.data;

  if (payload.action === "generate_cast") {
    const count =
      payload.mode === "chaos"
        ? 5
        : Math.min(3 + Math.floor(payload.wave - 1), 6);

    const scenarioContext = payload.customScenario
      ? `Custom scenario requested by player: "${payload.customScenario}". Tailor every guest's name, archetype, awkward opener, and deflection options specifically to this real-life setting!`
      : `Mode: ${payload.mode}, wave ${payload.wave}, seed "${payload.seedKey}".`;

    const prompt = `Generate a JSON object for a round (${scenarioContext}) with ${count} distinct, hilarious, relatable small-talk guests at a gathering.
Schema:
{
  "venueTitle": "short 3-6 word room title",
  "twistNote": "1 short witty sentence about the room vibe",
  "guests": [
    {
      "id": "guest-1",
      "name": "short name",
      "archetype": "short 2-4 word role",
      "opener": "1 punchy awkward small-talk question under 130 chars",
      "weaknessTag": "redirect" | "prop" | "exit" | "humor",
      "speed": number between 75 and 175,
      "visionRange": number between 120 and 195,
      "visionAngleDeg": number between 55 and 85,
      "drainRate": number between 10 and 22,
      "accentColor": "#RRGGBB" (warm vivid hex, avoid purple neon),
      "deflections": [
        { "id": "d1", "label": "short 3-6 word excuse", "tacticType": "redirect" },
        { "id": "d2", "label": "short 3-6 word excuse", "tacticType": "prop" },
        { "id": "d3", "label": "short 3-6 word excuse", "tacticType": "humor" },
        { "id": "d4", "label": "short 3-6 word excuse", "tacticType": "exit" }
      ]
    }
  ]
}`;

    // Skip live LLM call for daily seed only if we want deterministic cast, OR let AI enrich non-daily & keep daily deterministic/consistent:
    if (payload.mode !== "daily") {
      const groqRaw = await callGroqJson(prompt);
      const groqChecked = DirectorCastResponseSchema.safeParse(groqRaw);
      if (groqChecked.success) {
        return NextResponse.json({ ...groqChecked.data, source: "groq" });
      }

      const geminiRaw = await callGeminiJson(prompt);
      const geminiChecked = DirectorCastResponseSchema.safeParse(geminiRaw);
      if (geminiChecked.success) {
        return NextResponse.json({ ...geminiChecked.data, source: "gemini" });
      }
    }

    const fallback = buildDeterministicCast(
      payload.mode,
      payload.seedKey,
      payload.wave
    );
    return NextResponse.json(fallback);
  }

  // action === "evaluate_deflection"
  const evalPrompt = `Evaluate a player's quick deflection move in Social Battery Survival.
Guest: ${payload.guestName} (${payload.guestArchetype})
Guest said: "${payload.guestOpener}"
Guest's real weakness tactic: "${payload.weaknessTag}"
Player chose: "${payload.chosenLabel}" (tactic: "${payload.chosenTactic}")
Player holds a drink prop: ${payload.hasDrinkProp}

Rules:
- If chosenTactic matches weaknessTag OR (chosenTactic === "prop" && hasDrinkProp), success = true, batteryDelta between 4 and 12, stunSeconds between 4.0 and 6.0.
- Otherwise success = false, batteryDelta between -14 and -6, stunSeconds between 1.8 and 2.8.
Return ONLY JSON:
{
  "success": boolean,
  "batteryDelta": number,
  "stunSeconds": number,
  "playerLine": "short witty line player says (max 90 chars)",
  "guestReaction": "short witty reaction from guest (max 110 chars)"
}`;

  const groqEval = await callGroqJson(evalPrompt);
  const groqEvalChecked = DeflectionEvalResponseSchema.safeParse(groqEval);
  if (groqEvalChecked.success) {
    return NextResponse.json({ ...groqEvalChecked.data, source: "groq" });
  }

  const geminiEval = await callGeminiJson(evalPrompt);
  const geminiEvalChecked = DeflectionEvalResponseSchema.safeParse(geminiEval);
  if (geminiEvalChecked.success) {
    return NextResponse.json({ ...geminiEvalChecked.data, source: "gemini" });
  }

  const fallbackEval = evaluateDeterministicDeflection({
    guestName: payload.guestName,
    weaknessTag: payload.weaknessTag,
    chosenTactic: payload.chosenTactic,
    chosenLabel: payload.chosenLabel,
    hasDrinkProp: payload.hasDrinkProp,
  });
  return NextResponse.json(fallbackEval);
}
