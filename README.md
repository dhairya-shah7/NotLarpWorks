# AI-PROOF (`notlarp.works`)

**Turn the daily fear of AI taking your job or skills into a playable 3D Tron-grid survival game.**

## What It Does
Students and employees today face constant anxiety over which skills AI will automate next. **AI-PROOF** turns any real job or major into an expansive **220 × 220 Light Cyber-Tron 3D city** where you drive an Interceptor Rover, dodge fast AI Hunter Agents, collect **Human-Edge Cores**, and evolve vulnerable tasks into **AI-Proof Hybrid Towers** before Model Drop Sky-Beams automate them.

## Our Twist
- **Your Real Role → The 3D World (`/api/aiproof`):** Pick **CS Student**, **Junior Frontend Dev**, **Product Designer**, **Data Analyst**, or type *any* job/major—AI generates the 6 real tasks of your role as 3D skyscrapers with live upgrade billboards.
- **Single Wingman (10% → 50% Scaling Save Chance):** Evolving your first tower recruits **1 orbiting Co-Pilot Wingman**. Its intercept save probability scales dynamically with your score from **10% up to 50%**—you can't rely on passive immunity, you have to drive, boost over jump ramps, and watch the **Live Tron Mini-Radar**.
- **Tower Corruption & Rescue:** Model Drop Sky-Beams turn vulnerable towers crimson (`AUTOMATED`) and launch fast AI Hunters until you rescue & evolve them.

## AI Mode & Blueprint
- **Dynamic Role Generator:** Groq (`openai/gpt-oss-20b`) generates 6 role-specific tasks, vulnerability levels, threat notes, and human-edge upgrades.
- **Personalized AI-Proof Blueprint:** At the end of each 90-second run, AI synthesizes a 3-step career action plan based on which tasks you evolved vs. lost.

## Scoring
- **Human-Edge Core Pickup:** +100 pts (+35% Boost).
- **Tower Evolution / Rescue:** +450 pts.
- **Wingman Intercept:** +200 pts when your Wingman's 10%–50% roll succeeds.
- **End-of-Run Bonus:** +250 pts per evolved skill + 150 pts per Wingman.

## How Encounters & Integrity Are Checked
- Every AI response from `/api/aiproof` is strictly validated with **Zod** (`RoleCityResponseSchema`, `BlueprintResponseSchema`).
- If an AI provider times out or hits a free-tier rate limit, the backend seamlessly falls back to a secondary model and deterministic role presets so gameplay never stalls.
- Verified with `npx tsc --noEmit`, `npm run build`, and live production endpoint checks.

## Free Models Used
- **Primary:** Groq (`openai/gpt-oss-20b`)
- **Fallback:** Google Gemini (`gemini-3.5-flash-lite`)
- **Emergency Fallback:** Deterministic role presets (`src/app/api/aiproof/route.ts`)

## Known Limits
- **Controls:** Best played with a desktop keyboard (`WASD` / `Arrow Keys` + `Shift` Boost).
- **Leaderboard Persistence:** Uses Supabase (`public.scores`) when `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are configured; otherwise falls back to an in-memory session store.

## Run Locally
```bash
npm install
npm run dev
```
Open `http://localhost:3000`.
