import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDailyDateKey } from "@/lib/seeded-rng";
import { getSupabaseClient } from "@/lib/supabase";

const GameModeSchema = z.enum(["daily", "endless", "chaos", "custom"]);

const SubmitScoreSchema = z.object({
  nickname: z
    .string()
    .trim()
    .min(2)
    .max(20)
    .regex(/^[A-Za-z0-9 _-]+$/, "Letters, numbers, spaces, - and _ only"),
  mode: GameModeSchema,
  score: z.number().int().min(0).max(100000),
  batteryRemaining: z.number().int().min(0).max(100),
  deflectionsCount: z.number().int().min(0).max(200),
  escaped: z.boolean(),
});

export interface LeaderboardEntry {
  id: string;
  nickname: string;
  mode: string;
  score: number;
  battery_remaining: number;
  deflections_count: number;
  escaped: boolean;
  seed_key: string;
  created_at: string;
}

// In-memory session fallback when Supabase anon/service key isn't configured yet
const memoryBoard: LeaderboardEntry[] = [];

export async function GET(req: NextRequest) {
  const modeParam = req.nextUrl.searchParams.get("mode") || "daily";
  const parsedMode = GameModeSchema.safeParse(modeParam);
  const mode = parsedMode.success ? parsedMode.data : "daily";
  const dailyKey = getDailyDateKey();

  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      let query = supabase
        .from("scores")
        .select(
          "id, nickname, mode, score, battery_remaining, deflections_count, escaped, seed_key, created_at"
        )
        .eq("mode", mode)
        .order("score", { ascending: false })
        .limit(10);

      if (mode === "daily") {
        query = query.eq("seed_key", dailyKey);
      }

      const { data, error } = await query;
      if (!error && data) {
        return NextResponse.json({
          entries: data,
          persisted: "supabase",
        });
      }
    } catch {
      // Fall through cleanly to memory store
    }
  }

  const filtered = memoryBoard
    .filter((e) => e.mode === mode && (mode !== "daily" || e.seed_key === dailyKey))
    .sort((a, b) => b.score - a.score)
    .slice(0, 10);

  return NextResponse.json({
    entries: filtered,
    persisted: "session",
  });
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = SubmitScoreSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid score submission" },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const seedKey = d.mode === "daily" ? getDailyDateKey() : d.mode;
  const supabase = getSupabaseClient();

  if (supabase) {
    try {
      const { data, error } = await supabase
        .from("scores")
        .insert({
          nickname: d.nickname,
          mode: d.mode,
          score: d.score,
          battery_remaining: d.batteryRemaining,
          deflections_count: d.deflectionsCount,
          escaped: d.escaped,
          seed_key: seedKey,
        })
        .select()
        .single();

      if (!error && data) {
        return NextResponse.json({ entry: data, persisted: "supabase" });
      }
    } catch {
      // Fall back cleanly
    }
  }

  const entry: LeaderboardEntry = {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    nickname: d.nickname,
    mode: d.mode,
    score: d.score,
    battery_remaining: d.batteryRemaining,
    deflections_count: d.deflectionsCount,
    escaped: d.escaped,
    seed_key: seedKey,
    created_at: new Date().toISOString(),
  };
  memoryBoard.push(entry);

  return NextResponse.json({ entry, persisted: "session" });
}
