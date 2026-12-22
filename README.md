# Social Battery Survival (`notlarp.works`)

**Turn your real daily-life problem into a playable browser game.**

Every day you walk into a crowded family gathering or networking mixer just trying to survive awkward small talk before your social battery hits zero. Move through the room, hide behind sofas and plants, recharge at the Balcony or Snack Table, grab a chai excuse in the Kitchen, and deflect AI-directed guests until you can slip out the Polite Exit.

## Features
- **Smooth 60 FPS 2D Canvas Engine:** Rounded entities, line-of-sight vision cones blocked by furniture, and tactile WASD / Arrow / Touch controls.
- **Live AI Game Director (`/api/director`):** Dynamically generates unique guest personas, awkward openers, and evaluates your 1-tap deflection excuses in real time via **Groq** (`openai/gpt-oss-20b`) with **Gemini** (`gemini-3.5-flash-lite`) and deterministic fallbacks.
- **3 Playable Modes:**
  - **Family Gathering (Daily Seeded Run):** Shared daily layout + global leaderboard.
  - **Tech Mixer (Endless):** Escalating waves of AI small-talkers every 22s.
  - **Chaos Reunion:** Faster guests, blackout flickers, and tighter corridors.
- **Global Leaderboard (`/api/leaderboard`):** Backed by Supabase (with graceful session fallback).

## Run Locally
```bash
npm install
npm run dev
```
Open `http://localhost:3000`.

### Optional Environment Variables (`.env.local`)
```env
GROQ_API_KEY=...
GEMINI_API_KEY=...
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...
```

### Supabase Table (Optional Global Leaderboard)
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
```
