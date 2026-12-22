# NotLarp.works — 3D Forensic City

**Drive a 3D Audit Rover through a sunlit tech district, probe live GitHub repos and websites in real time, and expose vaporware.**

## What It Does
Every day builders, recruiters, and hackathon judges waste time on fake AI demos and vaporware. **NotLarp.works** turns software verification into an interactive **Three.js 3D browser game**:
- **Driveable 3D Audit Rover:** Arcade car physics (`WASD` / `Arrow Keys` + `Shift` Boost), spinning wheels, rooftop radar dish, knockable physics cones, and a low-angle chase camera.
- **3D Target Buildings:** Each building in the city represents a real GitHub repo or live URL with glowing windows, a 3D signboard, and a drive-in **Scan Pad**.
- **Dynamic Air-Drop Spawner:** Paste **any** GitHub repo or live website URL to air-drop a brand-new 3D building into the city and fire a live forensic probe laser.
- **Physical 3D Reactions:** Verified builds light up emerald green; LARP/vaporware targets flash red alarms and topple their fake facade.

## Forensic Engine & Security (`/api/inspect`)
- **GitHub Repo Forensics:** Checks commit history, code files in the repo tree, real SDK/schema signals vs. `TODO`/mock stubs with `file:line` citations.
- **SSRF-Hardened Live URL Probe:** Validates `http`/`https`, resolves DNS, and blocks private/loopback/link-local/cloud-metadata IPs (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.169.254`, `::1`).
- **Free Models Used:** Groq (`openai/gpt-oss-20b`) → Google Gemini (`gemini-3.5-flash-lite`) → deterministic forensic fallback, all Zod-validated.

## Run Locally
```bash
npm install
npm run dev
```
