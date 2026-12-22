import type {
  DirectorWorldResponse,
  FomoLure,
  GameMode,
  GroupDilemma,
  UnsaidEvalResponse,
} from "./game-types";
import { createRng } from "./seeded-rng";

const LURE_POOL: Array<Omit<FomoLure, "id" | "pullStrength" | "speed">> = [
  {
    label: "Secret Hangout",
    hookLine: "Everyone's at the rooftop right now—why aren't you there?",
    accentColor: "#D94E34",
  },
  {
    label: "Hype Launch",
    hookLine: "12 people just shipped something huge while you blinked.",
    accentColor: "#C86D2D",
  },
  {
    label: "Unread Group Chat",
    hookLine: "94 unread messages. What if they're making plans without you?",
    accentColor: "#B34B67",
  },
  {
    label: "Viral Trend",
    hookLine: "If you don't jump on this today, you're already behind.",
    accentColor: "#3A6B8C",
  },
  {
    label: "Late-Night Invite",
    hookLine: "Just come out for 10 minutes—you can sleep next week.",
    accentColor: "#9E5B32",
  },
];

const DILEMMA_POOL: Array<Omit<GroupDilemma, "id" | "filterSpeed">> = [
  {
    circleName: "The Weekend Plans Circle",
    pressureLine: "Everyone says 'Obviously we're all going!' even though you're exhausted.",
    choices: [
      { id: "c1", label: "I actually need tonight to recharge.", tone: "boundary" },
      { id: "c2", label: "I'm burned out—I'll catch the next one.", tone: "vulnerable" },
      { id: "c3", label: "Count me out this time, have fun.", tone: "direct" },
    ],
  },
  {
    circleName: "The Comparison Table",
    pressureLine: "They're bragging about 14-hour grinds and ask how much you've shipped.",
    choices: [
      { id: "c1", label: "I'm pacing myself so I don't crash.", tone: "boundary" },
      { id: "c2", label: "Honestly, I've been feeling stuck lately.", tone: "vulnerable" },
      { id: "c3", label: "Hours worked isn't the score I play for.", tone: "direct" },
    ],
  },
  {
    circleName: "The Silent Agreement",
    pressureLine: "Your team is about to build something you know won't work, and nobody speaks up.",
    choices: [
      { id: "c1", label: "Hold on—can we test the core flaw first?", tone: "direct" },
      { id: "c2", label: "I'm worried we're skipping the real problem.", tone: "vulnerable" },
      { id: "c3", label: "I can't co-sign this path without a check.", tone: "boundary" },
    ],
  },
  {
    circleName: "The Left-Out Feeling",
    pressureLine: "You saw the photos from yesterday's meetup and everyone acts like nothing happened.",
    choices: [
      { id: "c1", label: "Hey, it actually stung not getting a text.", tone: "vulnerable" },
      { id: "c2", label: "Loop me in next time—I'd like to come.", tone: "direct" },
      { id: "c3", label: "Let's be honest about plans going forward.", tone: "boundary" },
    ],
  },
];

export function buildDeterministicWorld(
  mode: GameMode,
  seedKey: string,
  wave: number
): DirectorWorldResponse {
  const rng = createRng(`unsaid:${mode}:${seedKey}:w${wave}`);
  const lureCount = mode === "chaos" ? 5 : Math.min(3 + wave - 1, 6);
  const speedBase = mode === "chaos" ? 115 : mode === "endless" ? 78 + wave * 9 : 84;
  const pullBase = mode === "chaos" ? 115 : 82 + wave * 8;

  const lures: FomoLure[] = [...LURE_POOL]
    .sort(() => rng() - 0.5)
    .slice(0, lureCount)
    .map((l, i) => ({
      ...l,
      id: `lure-${wave}-${i}`,
      speed: Math.min(165, Math.round(speedBase + rng() * 26)),
      pullStrength: Math.min(150, Math.round(pullBase + rng() * 22)),
    }));

  const dilemmas: GroupDilemma[] = [...DILEMMA_POOL]
    .sort(() => rng() - 0.5)
    .slice(0, 3)
    .map((d, i) => ({
      ...d,
      id: `dilemma-${wave}-${i}`,
      filterSpeed: mode === "chaos" ? 2.1 : Number((1.3 + rng() * 0.45).toFixed(2)),
    }));

  const titles: Record<GameMode, string> = {
    daily: "UNSAID: Daily FOMO & Filter Gauntlet",
    endless: `Spiral Wave ${wave}: Louder Crowds`,
    chaos: "Chaos Mode: Maximum Noise",
    custom: `UNSAID: ${seedKey.slice(0, 32)}`,
  };

  const notes: Record<GameMode, string> = {
    daily: "Resist FOMO lures, break 2 Group Filters, and reach the Anonymous Open Mic.",
    endless: "FOMO pulls harder each wave. Use the Quiet Rooftop to recover Clarity.",
    chaos: "Fast lures and tight Filter Rings. Time your voice cleanly!",
    custom: "AI-tuned FOMO lures and unspoken moments for your situation.",
  };

  return {
    worldTitle: titles[mode],
    moodNote: notes[mode],
    lures,
    dilemmas,
    source: "deterministic",
  };
}

export function evaluateDeterministicBreakthrough(params: {
  chosenTone: "direct" | "vulnerable" | "boundary";
  timingHit: "perfect" | "good" | "missed";
}): UnsaidEvalResponse {
  if (params.timingHit === "perfect") {
    return {
      brokeThrough: true,
      clarityDelta: 16,
      unsaidRelief: 38,
      crowdReaction: "The room went quiet—people actually nodded and respected your honesty.",
      source: "deterministic",
    };
  }
  if (params.timingHit === "good") {
    return {
      brokeThrough: true,
      clarityDelta: 8,
      unsaidRelief: 28,
      crowdReaction: "A little tense for two seconds, then the weight lifted off your chest.",
      source: "deterministic",
    };
  }
  return {
    brokeThrough: false,
    clarityDelta: -12,
    unsaidRelief: 8,
    crowdReaction: "You hesitated mid-sentence and swallowed half of what you meant.",
    source: "deterministic",
  };
}
