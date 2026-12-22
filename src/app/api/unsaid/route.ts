import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSupabaseClient } from "@/lib/supabase";

const PostNoteSchema = z.object({
  message: z.string().trim().min(4).max(140),
  mood: z.enum(["fomo", "unsaid", "relief"]).default("unsaid"),
});

export interface UnsaidNote {
  id: string;
  message: string;
  mood: string;
  created_at: string;
}

// Initial ambient echoes + in-memory fallback when Supabase table isn't provisioned yet
const memoryNotes: UnsaidNote[] = [
  {
    id: "seed-1",
    message: "I always say 'I'm down' even when I'm completely drained.",
    mood: "unsaid",
    created_at: new Date().toISOString(),
  },
  {
    id: "seed-2",
    message: "Scrolling everyone else's highlight reel makes me feel behind.",
    mood: "fomo",
    created_at: new Date().toISOString(),
  },
  {
    id: "seed-3",
    message: "Finally told my friends I needed a quiet weekend—best decision.",
    mood: "relief",
    created_at: new Date().toISOString(),
  },
];

const postHits = new Map<string, number[]>();
function isPostRateLimited(ip: string): boolean {
  const now = Date.now();
  const hits = (postHits.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (hits.length >= 10) return true;
  hits.push(now);
  postHits.set(ip, hits);
  return false;
}

export async function GET() {
  const supabase = getSupabaseClient();
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from("unsaid_notes")
        .select("id, message, mood, created_at")
        .order("created_at", { ascending: false })
        .limit(18);

      if (!error && data && data.length > 0) {
        return NextResponse.json({ notes: data, persisted: "supabase" });
      }
    } catch {
      // Fall through cleanly
    }
  }

  return NextResponse.json({
    notes: memoryNotes.slice(0, 18),
    persisted: "session",
  });
}

export async function POST(req: NextRequest) {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (isPostRateLimited(ip)) {
    return NextResponse.json(
      { error: "Please wait a moment before sharing another echo." },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = PostNoteSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Message must be 4 to 140 characters." },
      { status: 400 }
    );
  }

  // Strip angle brackets so raw HTML tags are never stored
  const cleanMessage = parsed.data.message.replace(/[<>]/g, "").trim();
  const supabase = getSupabaseClient();

  if (supabase) {
    try {
      const { data, error } = await supabase
        .from("unsaid_notes")
        .insert({
          message: cleanMessage,
          mood: parsed.data.mood,
        })
        .select("id, message, mood, created_at")
        .single();

      if (!error && data) {
        return NextResponse.json({ note: data, persisted: "supabase" });
      }
    } catch {
      // Fall through cleanly
    }
  }

  const note: UnsaidNote = {
    id: `echo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    message: cleanMessage,
    mood: parsed.data.mood,
    created_at: new Date().toISOString(),
  };
  memoryNotes.unshift(note);
  if (memoryNotes.length > 30) memoryNotes.pop();

  return NextResponse.json({ note, persisted: "session" });
}
