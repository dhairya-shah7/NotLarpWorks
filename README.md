# AI-PROOF (`notlarp.works`)

**Turn the daily fear of AI taking your job or skills into a playable 3D campus survival game.**

## What It Does
Every student and employee today wonders which parts of their work will be automated next. **AI-PROOF** turns your real role or major into an expansive **Three.js 3D campus** where you drive a Builder Rover, outrun "Model Drop" Sky-Beams and Rogue Automation Drones, collect **Human-Edge Cores** (*Architecture, Debugging, Taste, Empathy*), and evolve vulnerable tasks into **AI-Proof Hybrid Towers**—spawning orbiting **AI Co-Pilot Wingmen** that fly in formation with you.

## Our Twist
- **Your Real Role → The 3D World (`/api/aiproof`):** Type any job or major (*CS Student*, *Junior Frontend Dev*, *Product Designer*, *Video Editor*) and Groq dynamically generates the 6 real tasks of your role as 3D stations.
- **The Co-Pilot Flip:** You don't beat AI by rejecting it—you pair Human-Edge Cores with vulnerable stations to recruit orbiting AI Co-Pilot Wingmen that shatter Rogue Drones into 3D physics rubble.
- **Personalized AI-Proof Blueprint:** At the end of each 90-second run, Groq synthesizes a 3-step career action plan based on which tasks you evolved vs. lost.

## Free Models Used
- **Primary:** Groq (`openai/gpt-oss-20b`)
- **Fallback:** Google Gemini (`gemini-3.5-flash-lite`)
- **Emergency Fallback:** Deterministic role presets (`src/app/api/aiproof/route.ts`)

## Run Locally
```bash
npm install
npm run dev
```
