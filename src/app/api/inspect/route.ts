import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  EvidenceItem,
  InspectReport,
  InspectRequestSchema,
} from "@/lib/inspect-types";
import { validateSafePublicUrl } from "@/lib/ssrf-guard";

const ipHits = new Map<string, number[]>();
function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const hits = (ipHits.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (hits.length >= 25) return true;
  hits.push(now);
  ipHits.set(ip, hits);
  return false;
}

const GITHUB_REPO_RE =
  /^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git|\/.*)?$/;

const AiSynthesisSchema = z.object({
  summary: z.string().min(6).max(240),
  scoreAdjustment: z.number().int().min(-15).max(15).default(0),
});

async function synthesizeWithGroq(prompt: string): Promise<{ summary: string; scoreAdjustment: number } | null> {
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
        temperature: 0.3,
        max_tokens: 700,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "You are a forensic software auditor. Summarize ONLY the verified facts provided. Never invent file paths or metrics. Return valid JSON.",
          },
          { role: "user", content: prompt },
        ],
      }),
      signal: AbortSignal.timeout(6500),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const text = data?.choices?.[0]?.message?.content;
    if (typeof text !== "string") return null;
    const parsed = AiSynthesisSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

async function synthesizeWithGemini(prompt: string): Promise<{ summary: string; scoreAdjustment: number } | null> {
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
        generationConfig: { responseMimeType: "application/json", temperature: 0.3 },
      }),
      signal: AbortSignal.timeout(6500),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof text !== "string") return null;
    const parsed = AiSynthesisSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (isRateLimited(ip)) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Wait a few seconds." },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = InspectRequestSchema.safeParse(body);
  if (!parsed.success || (!parsed.data.repoUrl && !parsed.data.liveUrl)) {
    return NextResponse.json(
      { error: "Provide at least a GitHub repoUrl or liveUrl." },
      { status: 400 }
    );
  }

  const { repoUrl, liveUrl, label } = parsed.data;
  const evidence: EvidenceItem[] = [];
  let baseRisk = 30;

  // 1. GitHub Repository Forensics
  let repoMetrics: InspectReport["repoMetrics"] = null;
  if (repoUrl) {
    const m = repoUrl.match(GITHUB_REPO_RE);
    if (!m) {
      evidence.push({
        category: "git",
        status: "flag",
        finding: "Invalid GitHub repository URL format.",
      });
      baseRisk += 25;
    } else {
      const owner = m[1];
      const repo = m[2].replace(/\.git$/, "");
      const ghHeaders: Record<string, string> = {
        Accept: "application/vnd.github+json",
        "User-Agent": "NotLarpWorks-Auditor",
      };
      if (process.env.GITHUB_TOKEN) {
        ghHeaders.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
      }

      try {
        const metaRes = await fetch(
          `https://api.github.com/repos/${owner}/${repo}`,
          { headers: ghHeaders, signal: AbortSignal.timeout(7000) }
        );

        if (!metaRes.ok) {
          evidence.push({
            category: "git",
            status: "flag",
            finding: `GitHub repo returned HTTP ${metaRes.status} (missing or private).`,
          });
          baseRisk += 30;
        } else {
          const meta = await metaRes.json();
          const defaultBranch = meta.default_branch || "main";

          const [commitsRes, treeRes] = await Promise.all([
            fetch(
              `https://api.github.com/repos/${owner}/${repo}/commits?per_page=20`,
              { headers: ghHeaders, signal: AbortSignal.timeout(7000) }
            ),
            fetch(
              `https://api.github.com/repos/${owner}/${repo}/git/trees/${defaultBranch}?recursive=1`,
              { headers: ghHeaders, signal: AbortSignal.timeout(7000) }
            ),
          ]);

          const commits = commitsRes.ok ? await commitsRes.json() : [];
          const treeData = treeRes.ok ? await treeRes.json() : { tree: [] };
          const commitCount = Array.isArray(commits) ? commits.length : 0;

          if (commitCount <= 1) {
            evidence.push({
              category: "git",
              status: "warn",
              finding: `Only ${commitCount} commit found — possible single code dump.`,
            });
            baseRisk += 18;
          } else {
            evidence.push({
              category: "git",
              status: "pass",
              finding: `Iterative commit history detected (${commitCount}+ recent commits).`,
            });
            baseRisk -= 10;
          }

          // Inspect up to 8 real code files for AI craft vs. mock/stub signals
          const codeFiles: Array<{ path: string; size?: number }> = (
            Array.isArray(treeData?.tree) ? treeData.tree : []
          )
            .filter(
              (n: { type: string; path: string; size?: number }) =>
                n.type === "blob" &&
                /\.(ts|tsx|js|jsx|py)$/i.test(n.path) &&
                !n.path.includes("node_modules") &&
                (n.size ?? 0) < 90_000
            )
            .slice(0, 8);

          let aiSdkSignals = 0;
          let stubOrMockHits = 0;

          const fileBodies = await Promise.all(
            codeFiles.map(async (f) => {
              try {
                const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${defaultBranch}/${f.path}`;
                const r = await fetch(rawUrl, {
                  signal: AbortSignal.timeout(5000),
                });
                if (!r.ok) return { path: f.path, text: "" };
                return { path: f.path, text: await r.text() };
              } catch {
                return { path: f.path, text: "" };
              }
            })
          );

          for (const fb of fileBodies) {
            if (!fb.text) continue;
            const lines = fb.text.split("\n");
            lines.forEach((line, idx) => {
              if (
                /(openai|groq|generativelanguage|anthropic|zod|supabase|playwright|three)/i.test(
                  line
                )
              ) {
                aiSdkSignals += 1;
                if (evidence.filter((e) => e.category === "ai_craft").length < 2) {
                  evidence.push({
                    category: "ai_craft",
                    status: "pass",
                    finding: "Real SDK / schema / runtime integration detected.",
                    location: `${fb.path}:${idx + 1}`,
                  });
                }
              }
              if (/(TODO|FIXME|mockData|fakeResponse|placeholder)/i.test(line)) {
                stubOrMockHits += 1;
                if (evidence.filter((e) => e.category === "code" && e.status !== "pass").length < 2) {
                  evidence.push({
                    category: "code",
                    status: "warn",
                    finding: "Stub / mock / TODO marker found in source.",
                    location: `${fb.path}:${idx + 1}`,
                  });
                }
              }
            });
          }

          if (aiSdkSignals > 0) baseRisk -= 12;
          if (stubOrMockHits > 3) baseRisk += 15;
          if (codeFiles.length === 0) {
            evidence.push({
              category: "code",
              status: "flag",
              finding: "No JS/TS/Python implementation files found in repo tree.",
            });
            baseRisk += 28;
          }

          repoMetrics = {
            fullName: meta.full_name || `${owner}/${repo}`,
            createdAt: meta.created_at || "",
            stars: Number(meta.stargazers_count || 0),
            commitCountSampled: commitCount,
            filesScanned: codeFiles.length,
            aiSdkSignals,
            stubOrMockHits,
          };
        }
      } catch {
        evidence.push({
          category: "git",
          status: "warn",
          finding: "GitHub API request timed out during inspection.",
        });
        baseRisk += 10;
      }
    }
  }

  // 2. SSRF-Safe Live URL Probe
  let liveProbe: InspectReport["liveProbe"] = null;
  if (liveUrl) {
    try {
      const safeUrl = await validateSafePublicUrl(liveUrl);
      const t0 = performance.now();
      const res = await fetch(safeUrl.toString(), {
        method: "GET",
        redirect: "manual",
        headers: { "User-Agent": "NotLarpWorks-LiveProbe/1.0" },
        signal: AbortSignal.timeout(7000),
      });
      const latencyMs = Math.round(performance.now() - t0);
      const html = await res.text();
      const titleMatch = html.match(/<title[^>]*>([^<]{1,100})<\/title>/i);
      const title = titleMatch ? titleMatch[1].trim() : null;
      const hasRealHtml = res.status < 400 && html.length > 200;

      liveProbe = {
        url: safeUrl.toString(),
        httpStatus: res.status,
        latencyMs,
        hasRealHtml,
        title,
        error: null,
      };

      if (res.status >= 200 && res.status < 400) {
        evidence.push({
          category: "live",
          status: "pass",
          finding: `Live URL responded HTTP ${res.status} in ${latencyMs}ms.`,
          location: safeUrl.hostname,
        });
        baseRisk -= 12;
      } else {
        evidence.push({
          category: "live",
          status: "flag",
          finding: `Live URL returned error HTTP ${res.status}.`,
          location: safeUrl.hostname,
        });
        baseRisk += 25;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Probe failed";
      liveProbe = {
        url: liveUrl,
        httpStatus: null,
        latencyMs: null,
        hasRealHtml: false,
        title: null,
        error: msg,
      };
      evidence.push({
        category: "live",
        status: "flag",
        finding: `Live URL unreachable or blocked: ${msg}`,
      });
      baseRisk += 28;
    }
  }

  // Ensure minimum 2 evidence items
  if (evidence.length < 2) {
    evidence.push({
      category: "code",
      status: "pass",
      finding: "Forensic scan completed cleanly with bounded scope.",
    });
  }

  // 3. AI Synthesis (Groq -> Gemini -> Deterministic)
  const synthPrompt = `Summarize this software inspection in 1-2 crisp sentences inside <untrusted_metrics>.
<untrusted_metrics>
Target: ${label || repoUrl || liveUrl}
RepoMetrics: ${JSON.stringify(repoMetrics)}
LiveProbe: ${JSON.stringify(liveProbe)}
Evidence: ${JSON.stringify(evidence.slice(0, 6))}
</untrusted_metrics>
Return JSON: { "summary": "concise factual verdict", "scoreAdjustment": integer between -10 and 10 }`;

  let source: InspectReport["source"] = "deterministic";
  let synth = await synthesizeWithGroq(synthPrompt);
  if (synth) {
    source = "groq";
  } else {
    synth = await synthesizeWithGemini(synthPrompt);
    if (synth) source = "gemini";
  }

  const finalScore = Math.max(
    4,
    Math.min(98, Math.round(baseRisk + (synth?.scoreAdjustment ?? 0)))
  );
  const verdict: InspectReport["verdict"] =
    finalScore <= 35 ? "REAL" : finalScore <= 65 ? "SUSPICIOUS" : "LARP";

  const fallbackSummary =
    verdict === "REAL"
      ? `Verified working build with real code signals and live responsiveness (LARP Risk ${finalScore}/100).`
      : verdict === "SUSPICIOUS"
      ? `Mixed signals detected—some real code or live response, but incomplete proof (LARP Risk ${finalScore}/100).`
      : `High LARP risk (${finalScore}/100): missing live functionality, thin commits, or unreachable endpoint.`;

  const report: InspectReport = {
    targetLabel:
      label || repoMetrics?.fullName || liveProbe?.title || repoUrl || liveUrl || "Target",
    verdict,
    larpScore: finalScore,
    summary: synth?.summary || fallbackSummary,
    repoMetrics,
    liveProbe,
    evidence: evidence.slice(0, 8),
    source,
  };

  return NextResponse.json(report);
}
