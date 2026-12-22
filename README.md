# UNSAID (`notlarp.works`)

**Turn FOMO and not being able to say what you feel into a playable, multiplayer-connected browser game.**

## What It Does
Every day, FOMO pulls us toward noisy hype while self-censorship keeps us from saying what we actually think. **UNSAID** turns that tension into a smooth 60 FPS 2D stealth-and-timing game:
- **Hype Plaza:** Spawns glowing FOMO lures that physically pull your character toward them.
- **Quiet Rooftop:** Safe sanctuary that restores **Clarity** and displays **real anonymous thoughts** left by other players.
- **The Group Circle:** Choose what you actually mean and time your release inside the shrinking **Filter Ring** to break through self-censorship.
- **Anonymous Open Mic:** Unlocks once you break through the filters—record (via browser microphone) or type one anonymous truth that floats into the shared multiplayer world for everyone else.

## Our Twist
- **Physical FOMO Gravity + Filter Timing:** FOMO isn't just a text prompt—it exerts real pull physics you have to resist or dash out of (`Space`). Speaking up requires timing the shrinking Filter Ring, not clicking a static chatbot reply.
- **Multiplayer Anonymous Open Mic (`/api/unsaid`):** Every truth shared at the Open Mic persists anonymously so other players see real human thoughts floating in the Quiet Rooftop.

## AI Modes
- **Daily Dilemma (Daily Seed):** Shared daily layout (`YYYY-MM-DD`) and global leaderboard.
- **Endless Spiral:** Escalating FOMO lures and pull strength.
- **Maximum Noise (Chaos):** Faster lures, tighter Filter Ring timing.
- **Your Real Situation (Custom Mode):** Type any real situation you're holding back on and `/api/director` dynamically generates matching FOMO lures and unspoken group dilemmas.

## Scoring
- **Survival & Focus:** +18 pts/sec (+26 pts/sec in Chaos Mode).
- **Resisting FOMO Dash:** +35 pts per timed dash.
- **Filter Breakthroughs:** +320 pts (Perfect timing) / +210 pts (Good timing), plus +150 pts per breakthrough on completion.
- **Clarity & Open Mic Bonus:** +12 pts × remaining Clarity % + 250 pts for sharing an anonymous truth at the Open Mic.

## How Encounters & Integrity Are Checked
- Every AI response from `/api/director` is strictly validated with **Zod** (`DirectorWorldResponseSchema`, `UnsaidEvalResponseSchema`).
- If an AI API times out or rate-limits, the server falls back seamlessly to a secondary model and a deterministic seeded engine (`director-fallback.ts`) so gameplay never stalls.
- Anonymous Open Mic entries are length-validated (4–140 chars), sanitized against HTML tags, and rate-limited per IP.

## Free Models Used
- **Primary:** Groq (`openai/gpt-oss-20b`) for sub-second world generation and breakthrough evaluation.
- **Fallback:** Google Gemini (`gemini-3.5-flash-lite`) via Google AI Studio.
- **Emergency Fallback:** Deterministic seeded TypeScript engine.

## Known Limits
- **Voice Input:** Browser microphone dictation uses the Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`), which works best in Chrome/Edge; typing works in all browsers.
- **Persistence:** Uses Supabase (`public.scores` and `public.unsaid_notes`) when `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are set; otherwise falls back to an in-memory session store.

## Run Locally & Supabase Schema
```bash
npm install
npm run dev
```

```sql
create table if not exists public.scores (
  id uuid primary key default gen_random_uuid(),
  nickname text not null,
  mode text not null,
  score integer not null,
  battery_remaining integer not null,
  deflections_count integer not null,
  escaped boolean not null default false,
  seed_key text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.unsaid_notes (
  id uuid primary key default gen_random_uuid(),
  message text not null,
  mood text not null default 'unsaid',
  created_at timestamptz not null default now()
);
```
