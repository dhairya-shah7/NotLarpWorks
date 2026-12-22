"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import gsap from "gsap";
import {
  BatteryCharging,
  Calendar,
  Flame,
  Infinity as InfinityIcon,
  RotateCcw,
  Trophy,
  Zap,
} from "lucide-react";
import GameCanvas, { type RunSummary } from "@/components/GameCanvas";
import type { GameMode } from "@/lib/game-types";

interface LeaderboardEntry {
  id: string;
  nickname: string;
  mode: string;
  score: number;
  battery_remaining: number;
  deflections_count: number;
  escaped: boolean;
}

const MODES: Array<{
  id: GameMode;
  title: string;
  subtitle: string;
  rule: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: "daily",
    title: "Family Gathering",
    subtitle: "Daily Seeded Run",
    rule: "45s to survive today's shared layout & slip out the Polite Exit.",
    icon: Calendar,
  },
  {
    id: "endless",
    title: "Tech Mixer",
    subtitle: "Endless Waves",
    rule: "New AI small-talkers arrive every 22s. How long can you last?",
    icon: InfinityIcon,
  },
  {
    id: "chaos",
    title: "Chaos Reunion",
    subtitle: "Hard Mode",
    rule: "Faster guests, power flickers, and tighter corridors.",
    icon: Flame,
  },
];

export default function HomePage() {
  const [selectedMode, setSelectedMode] = useState<GameMode | null>(null);
  const [customScenario, setCustomScenario] = useState<string>("");
  const [activeScenario, setActiveScenario] = useState<string | undefined>(
    undefined
  );
  const [runKey, setRunKey] = useState(0);
  const [runSummary, setRunSummary] = useState<RunSummary | null>(null);

  const [boardMode, setBoardMode] = useState<GameMode>("daily");
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [persistedType, setPersistedType] = useState<string>("session");

  const [nickname, setNickname] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const heroRef = useRef<HTMLDivElement | null>(null);

  const fetchBoard = useCallback(async (m: GameMode) => {
    try {
      const res = await fetch(`/api/leaderboard?mode=${m}`);
      const data = await res.json();
      setEntries(Array.isArray(data.entries) ? data.entries : []);
      setPersistedType(data.persisted || "session");
    } catch {
      setEntries([]);
    }
  }, []);

  useEffect(() => {
    fetchBoard(boardMode);
  }, [boardMode, fetchBoard]);

  useEffect(() => {
    if (!selectedMode && !runSummary && heroRef.current) {
      gsap.fromTo(
        heroRef.current.querySelectorAll(".stagger-card"),
        { y: 14, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.45,
          stagger: 0.07,
          ease: "power2.out",
        }
      );
    }
  }, [selectedMode, runSummary]);

  const startGame = (mode: GameMode, scenario?: string) => {
    setRunSummary(null);
    setSubmitted(false);
    setActiveScenario(scenario);
    setSelectedMode(mode);
    setRunKey((k) => k + 1);
  };

  const handleRunEnd = (summary: RunSummary) => {
    setSelectedMode(null);
    setRunSummary(summary);
    setBoardMode(summary.mode);
  };

  const handleSubmitScore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!runSummary || submitting || submitted) return;
    const clean = nickname.trim();
    if (clean.length < 2) return;

    setSubmitting(true);
    try {
      const res = await fetch("/api/leaderboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nickname: clean,
          mode: runSummary.mode,
          score: runSummary.score,
          batteryRemaining: runSummary.batteryRemaining,
          deflectionsCount: runSummary.deflectionsCount,
          escaped: runSummary.escaped,
        }),
      });
      if (res.ok) {
        setSubmitted(true);
        fetchBoard(runSummary.mode);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-10 flex flex-col gap-8">
      {/* Compact Brand Header */}
      <header className="flex items-center justify-between gap-4">
        <button
          onClick={() => {
            setSelectedMode(null);
            setRunSummary(null);
          }}
          className="flex items-center gap-2.5 text-left cursor-pointer"
        >
          <span className="w-9 h-9 rounded-2xl bg-[#1E1B18] text-[#FAF6F0] flex items-center justify-center">
            <BatteryCharging className="w-5 h-5 text-[#7FB093]" />
          </span>
          <div>
            <div className="text-base font-bold tracking-tight text-[#1E1B18]">
              Social Battery Survival
            </div>
            <div className="text-xs text-[#6B6257]">notlarp.works</div>
          </div>
        </button>

        <div className="hidden sm:flex items-center gap-2 text-xs font-medium text-[#5C544B] bg-[#F2ECE1] px-3.5 py-1.5 rounded-full">
          <Zap className="w-3.5 h-3.5 text-[#D94E34]" />
          <span>Move with WASD / Arrows • Deflect with 1–4</span>
        </div>
      </header>

      {/* Active Gameplay View */}
      {selectedMode && (
        <GameCanvas
          key={`${selectedMode}-${runKey}`}
          mode={selectedMode}
          customScenario={activeScenario}
          onRunEnd={handleRunEnd}
          onExitToMenu={() => {
            setSelectedMode(null);
            setRunSummary(null);
          }}
        />
      )}

      {/* Post-Run Result & One More Try View */}
      {!selectedMode && runSummary && (
        <section className="bg-[#FFFDF9] border border-[#E2D8C8] rounded-3xl p-6 sm:p-8 shadow-sm flex flex-col gap-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <span
                className={`inline-block text-xs font-semibold px-3 py-1 rounded-full mb-2 ${
                  runSummary.escaped
                    ? "bg-[#DFECE4] text-[#1D4E2B]"
                    : "bg-[#FCE8E3] text-[#8F2D1B]"
                }`}
              >
                {runSummary.escaped ? "Escaped Politely" : "Social Battery Hit 0%"}
              </span>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1E1B18]">
                {runSummary.escaped
                  ? "You made it out with sanity intact."
                  : "Cornered by small talk."}
              </h1>
              <p className="text-sm text-[#6B6257] mt-1">
                {runSummary.venueTitle} • {runSummary.elapsedSeconds}s survived
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => startGame(runSummary.mode)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-[#1E1B18] text-[#FAF6F0] text-sm font-semibold hover:bg-[#332E29] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                One More Try
              </button>
              <button
                onClick={() => setRunSummary(null)}
                className="px-4 py-2.5 rounded-2xl bg-[#F2ECE1] text-[#1E1B18] text-sm font-semibold hover:bg-[#E7DFD1] transition-colors cursor-pointer"
              >
                All Modes
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-2xl bg-[#F6F1E7] p-4">
              <div className="text-xs text-[#6B6257]">Final Score</div>
              <div className="text-2xl font-bold text-[#1E1B18] mt-0.5">
                {runSummary.score}
              </div>
            </div>
            <div className="rounded-2xl bg-[#F6F1E7] p-4">
              <div className="text-xs text-[#6B6257]">Battery Left</div>
              <div className="text-2xl font-bold text-[#2F855A] mt-0.5">
                {runSummary.batteryRemaining}%
              </div>
            </div>
            <div className="rounded-2xl bg-[#F6F1E7] p-4">
              <div className="text-xs text-[#6B6257]">Smooth Deflections</div>
              <div className="text-2xl font-bold text-[#D94E34] mt-0.5">
                {runSummary.deflectionsCount}
              </div>
            </div>
          </div>

          {/* Save Score Form */}
          {!submitted ? (
            <form
              onSubmit={handleSubmitScore}
              className="flex flex-wrap items-center gap-3 pt-2 border-t border-[#ECE4D4]"
            >
              <input
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="Enter nickname for leaderboard..."
                maxLength={20}
                required
                className="flex-1 min-w-[200px] px-4 py-2.5 rounded-xl border border-[#DDD4C2] bg-white text-sm text-[#1E1B18] focus:outline-none focus:border-[#1E1B18]"
              />
              <button
                type="submit"
                disabled={submitting || nickname.trim().length < 2}
                className="px-5 py-2.5 rounded-xl bg-[#2F855A] text-white text-sm font-semibold hover:bg-[#276E4A] disabled:opacity-50 transition-colors cursor-pointer"
              >
                {submitting ? "Saving..." : "Post Score"}
              </button>
            </form>
          ) : (
            <div className="text-sm font-medium text-[#2F855A]">
              Score posted to the {runSummary.mode} leaderboard!
            </div>
          )}
        </section>
      )}

      {/* Home Mode Selector + Leaderboard */}
      {!selectedMode && !runSummary && (
        <div ref={heroRef} className="flex flex-col gap-8">
          <section className="stagger-card max-w-2xl">
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#1E1B18] leading-tight">
              Survive awkward small talk before your social battery hits zero.
            </h1>
            <p className="text-base text-[#5C544B] mt-3 leading-relaxed">
              Slip behind sofas, recharge on the balcony, grab a chai excuse in
              the kitchen, and outsmart AI-directed guests before making a
              polite exit.
            </p>
          </section>

          {/* 3 Playable Modes */}
          <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {MODES.map((m) => {
              const Icon = m.icon;
              return (
                <button
                  key={m.id}
                  onClick={() => startGame(m.id)}
                  className="stagger-card group text-left bg-[#FFFDF9] border border-[#E2D8C8] hover:border-[#1E1B18] rounded-3xl p-5 shadow-sm hover:shadow-md transition-all flex flex-col justify-between gap-4 cursor-pointer"
                >
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <span className="w-10 h-10 rounded-2xl bg-[#F2ECE1] group-hover:bg-[#1E1B18] group-hover:text-[#FAF6F0] text-[#1E1B18] flex items-center justify-center transition-colors">
                        <Icon className="w-5 h-5" />
                      </span>
                      <span className="text-xs font-semibold text-[#6B6257]">
                        {m.subtitle}
                      </span>
                    </div>
                    <h2 className="text-lg font-bold text-[#1E1B18]">
                      {m.title}
                    </h2>
                    <p className="text-sm text-[#5C544B] mt-1 leading-snug">
                      {m.rule}
                    </p>
                  </div>

                  <div className="text-xs font-bold text-[#D94E34] group-hover:translate-x-1 transition-transform">
                    Play Now →
                  </div>
                </button>
              );
            })}
          </section>

          {/* Custom AI Gathering Mode */}
          <section className="stagger-card bg-[#FFFDF9] border border-[#E2D8C8] rounded-3xl p-5 shadow-sm flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[#1E1B18]">
                  Custom Gathering Mode
                </h2>
                <p className="text-xs text-[#6B6257]">
                  Type any real-life awkward situation and the AI Director generates a custom room &amp; cast.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  "Startup Demo Day",
                  "In-Laws Dinner",
                  "College Orientation",
                  "Hackathon Networking",
                ].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setCustomScenario(preset)}
                    className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-[#F2ECE1] hover:bg-[#E7DFD1] text-[#1E1B18] transition-colors cursor-pointer"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (customScenario.trim().length >= 2) {
                  startGame("custom", customScenario.trim());
                }
              }}
              className="flex flex-wrap gap-2.5"
            >
              <input
                type="text"
                value={customScenario}
                onChange={(e) => setCustomScenario(e.target.value)}
                placeholder="e.g. Cousin's Wedding Reception, Office Holiday Party..."
                maxLength={80}
                className="flex-1 min-w-[220px] px-4 py-2.5 rounded-xl border border-[#DDD4C2] bg-white text-sm text-[#1E1B18] focus:outline-none focus:border-[#1E1B18]"
              />
              <button
                type="submit"
                disabled={customScenario.trim().length < 2}
                className="px-5 py-2.5 rounded-xl bg-[#D94E34] text-white text-sm font-semibold hover:bg-[#BE422A] disabled:opacity-50 transition-colors cursor-pointer"
              >
                Generate &amp; Play
              </button>
            </form>
          </section>
        </div>
      )}

      {/* Leaderboard Section */}
      {!selectedMode && (
        <section className="bg-[#FFFDF9] border border-[#E2D8C8] rounded-3xl p-5 sm:p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <Trophy className="w-4 h-4 text-[#B86B28]" />
              <h3 className="text-base font-bold text-[#1E1B18]">
                Leaderboard
              </h3>
              <span className="text-[11px] text-[#6B6257] bg-[#F2ECE1] px-2 py-0.5 rounded-full">
                {persistedType === "supabase" ? "Global" : "Live Session"}
              </span>
            </div>

            <div className="flex items-center gap-1.5 bg-[#F2ECE1] p-1 rounded-xl">
              {(["daily", "endless", "chaos"] as GameMode[]).map((m) => (
                <button
                  key={m}
                  onClick={() => setBoardMode(m)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize transition-colors cursor-pointer ${
                    boardMode === m
                      ? "bg-[#1E1B18] text-[#FAF6F0]"
                      : "text-[#5C544B] hover:text-[#1E1B18]"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          {entries.length === 0 ? (
            <p className="text-sm text-[#6B6257] py-4">
              No runs posted yet for {boardMode} mode. Play a round and claim #1!
            </p>
          ) : (
            <div className="divide-y divide-[#EFE8DA]">
              {entries.map((e, i) => (
                <div
                  key={e.id}
                  className="py-2.5 flex items-center justify-between text-sm"
                >
                  <div className="flex items-center gap-3">
                    <span className="w-6 text-xs font-bold text-[#8B8175]">
                      #{i + 1}
                    </span>
                    <span className="font-semibold text-[#1E1B18]">
                      {e.nickname}
                    </span>
                    <span className="text-xs text-[#6B6257]">
                      {e.escaped ? "Escaped" : "Drained"} •{" "}
                      {e.deflections_count} deflections
                    </span>
                  </div>
                  <span className="font-mono font-bold text-[#1E1B18]">
                    {e.score}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </main>
  );
}
