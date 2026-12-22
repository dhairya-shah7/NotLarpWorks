# Social Battery Survival (`notlarp.works`)

**Turn an awkward daily-life problem into a playable stealth-and-escape game.**

## What It Does
Every day you step into a crowded family gathering, wedding, or networking mixer just trying to protect your **Social Battery** before it hits `0%`. Instead of a quiz or chatbot, **Social Battery Survival** puts you inside a smooth 60 FPS 2D room where you physically move around furniture, avoid guest vision cones, recharge at safe zones (**Balcony Air**, **Snack Table**), grab a **Chai Prop** in the **Kitchen**, and slip out the **Polite Exit** once unlocked.

## Our Twist
- **Real Stealth + Tactical Deflection:** Sofas and plants physically block guest line-of-sight. When a guest corners you, time pauses for a 1-tap deflection encounter—pick the right excuse for their personality (or use your Chai Prop) to stun them and escape.
- **Playable Anywhere:** Works on desktop (`WASD` / `Arrow Keys` + `1–4`) and touch devices, with subtle synthesized Web Audio SFX and zero external asset dependencies.

## AI Modes
- **Family Gathering (Daily Seeded Run):** Shared daily layout (`YYYY-MM-DD`) so everyone plays the same gauntlet and competes on the daily leaderboard.
- **Tech Mixer (Endless Waves):** New waves of AI-directed small-talkers spawn every 22 seconds with escalating speed and drain.
- **Chaos Reunion (Hard Mode):** Faster guests, tighter layout, and periodic room blackouts.
- **Custom Gathering Mode:** Type any real-life awkward situation (e.g., *Startup Demo Day*, *In-Laws Dinner*, *College Orientation*) and `/api/director` dynamically generates tailored guest personas, openers, and deflection evaluations.

## Scoring
- **Survival Time:** +20 pts/sec (+28 pts/sec in Chaos Mode).
- **Smooth Deflections:** +180 pts per successful deflection (+40 pts on a failed deflection), plus +100 pts bonus per deflection on escape.
- **Wave Bonus (Endless):** +250 pts per wave survived.
- **Escape Bonus:** +12 pts × remaining Social Battery % when exiting through the unlocked Polite Exit.

## How Encounters & Integrity Are Checked
- Every AI response from `/api/director` is strictly validated against **Zod** schemas (`DirectorCastResponseSchema` and `DeflectionEvalResponseSchema`).
- If an AI provider times out or hits a free-tier rate limit, the backend seamlessly falls back to a secondary model and finally a deterministic seeded engine (`director-fallback.ts`) so gameplay never freezes.
- Movement, line-of-sight, and API routes were verified against `tsc --noEmit`, `npm run build`, and live production endpoint checks.

## Free Models Used
- **Primary:** Groq (`openai/gpt-oss-20b`) for sub-second guest cast generation and live deflection evaluation.
- **Fallback:** Google Gemini (`gemini-3.5-flash-lite`) via Google AI Studio.
- **Emergency Fallback:** Deterministic seeded TypeScript engine (zero external dependency).

## Known Limits
- **Leaderboard Persistence:** Uses Supabase (`public.scores`) when `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are configured; otherwise falls back to an in-memory session leaderboard.
- **Mobile D-Pad:** Best experienced on desktop keyboard (`WASD` / Arrows + `1–4`), though a touch D-Pad is included for mobile browsers.
- **Rate Limiting:** `/api/director` enforces a per-IP sliding-window limit (45 req/min) to protect free-tier AI quotas.

## Run Locally
```bash
npm install
npm run dev
```
Open `http://localhost:3000`.
