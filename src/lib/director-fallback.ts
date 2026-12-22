import type {
  DeflectionEvalResponse,
  DirectorCastResponse,
  GameMode,
  GuestPersona,
} from "./game-types";
import { createRng } from "./seeded-rng";

const ARCHETYPE_POOL: Array<Omit<GuestPersona, "id" | "speed" | "visionRange" | "visionAngleDeg" | "drainRate">> = [
  {
    name: "Sharma Uncle",
    archetype: "CGPA & Package Auditor",
    opener: "Beta, what is your exact CGPA and which company gave you the highest package?",
    weaknessTag: "redirect",
    accentColor: "#D94E34",
    deflections: [
      { id: "d1", label: "Ask about his son's promotion", tacticType: "redirect" },
      { id: "d2", label: "Go refill his chai glass", tacticType: "prop" },
      { id: "d3", label: "Crack a modest joke & wave", tacticType: "humor" },
      { id: "d4", label: "Tap phone: urgent team call", tacticType: "exit" },
    ],
  },
  {
    name: "Cousin Rohan",
    archetype: "Crypto & AI Founder Bro",
    opener: "Bro I'm building an AI wrapper on Web3—let me pitch you for 20 minutes!",
    weaknessTag: "humor",
    accentColor: "#B86B28",
    deflections: [
      { id: "d1", label: "Ask if his deck has 40 slides", tacticType: "humor" },
      { id: "d2", label: "Point him to the snack table", tacticType: "prop" },
      { id: "d3", label: "Mention someone else is an angel", tacticType: "redirect" },
      { id: "d4", label: "Excuse yourself for water", tacticType: "exit" },
    ],
  },
  {
    name: "Meera Auntie",
    archetype: "Wedding & Future Planner",
    opener: "So when are you settling down? My neighbor's nephew already bought a flat!",
    weaknessTag: "prop",
    accentColor: "#9D4B6E",
    deflections: [
      { id: "d1", label: "Offer warm samosas from kitchen", tacticType: "prop" },
      { id: "d2", label: "Ask for her secret recipe", tacticType: "redirect" },
      { id: "d3", label: "Say mom is calling from outside", tacticType: "exit" },
      { id: "d4", label: "Laugh: still figuring out laundry", tacticType: "humor" },
    ],
  },
  {
    name: "Vikram Sir",
    archetype: "Over-Eager Networker",
    opener: "Let's sync offline right now and map out your 5-year career roadmap!",
    weaknessTag: "exit",
    accentColor: "#3A6B8C",
    deflections: [
      { id: "d1", label: "Promise to send calendar invite", tacticType: "exit" },
      { id: "d2", label: "Introduce him to Cousin Rohan", tacticType: "redirect" },
      { id: "d3", label: "Grab coffee refill together", tacticType: "prop" },
      { id: "d4", label: "Joke that your roadmap is a napkin", tacticType: "humor" },
    ],
  },
  {
    name: "Devika",
    archetype: "Humblebrag Classmate",
    opener: "Ugh, I barely studied and still got 99.4%—wait, how did your finals go?",
    weaknessTag: "humor",
    accentColor: "#7A5AF8",
    deflections: [
      { id: "d1", label: "Self-deprecate & laugh it off", tacticType: "humor" },
      { id: "d2", label: "Ask her which prof graded easiest", tacticType: "redirect" },
      { id: "d3", label: "Check snack tray for brownies", tacticType: "prop" },
      { id: "d4", label: "Wave to a friend across the room", tacticType: "exit" },
    ],
  },
  {
    name: "Kabir",
    archetype: "Endless Storyteller",
    opener: "Wait before you leave, did I tell you the 12-part story of my Goa flight?",
    weaknessTag: "prop",
    accentColor: "#C25E00",
    deflections: [
      { id: "d1", label: "Hand him a drink & slip away", tacticType: "prop" },
      { id: "d2", label: "Ask if anyone else heard part 2", tacticType: "redirect" },
      { id: "d3", label: "Say your Uber is 1 minute away", tacticType: "exit" },
      { id: "d4", label: "Wait for the Netflix docuseries", tacticType: "humor" },
    ],
  },
];

export function buildDeterministicCast(
  mode: GameMode,
  seedKey: string,
  wave: number
): DirectorCastResponse {
  const rng = createRng(`cast:${mode}:${seedKey}:w${wave}`);
  const count = mode === "chaos" ? 5 : Math.min(3 + Math.floor((wave - 1) / 1), 6);

  const pool = [...ARCHETYPE_POOL].sort(() => rng() - 0.5).slice(0, count);
  const speedBase = mode === "chaos" ? 115 : mode === "endless" ? 82 + wave * 9 : 88;
  const drainBase = mode === "chaos" ? 17 : mode === "endless" ? 12 + wave * 1.5 : 13;

  const guests: GuestPersona[] = pool.map((g, idx) => ({
    ...g,
    id: `guest-${wave}-${idx}`,
    speed: Math.min(200, Math.round(speedBase + rng() * 26)),
    visionRange: Math.round(135 + rng() * 45),
    visionAngleDeg: Math.round(58 + rng() * 22),
    drainRate: Math.min(26, Math.round(drainBase + rng() * 4)),
  }));

  const titles: Record<GameMode, string> = {
    daily: "Sunday Living Room: Daily Gauntlet",
    endless: `Tech & Family Mixer — Wave ${wave}`,
    chaos: "Blackout Reunion: Maximum Awkwardness",
    custom: `Custom Gathering: ${seedKey.slice(0, 32)}`,
  };

  const twists: Record<GameMode, string> = {
    daily: "Same room & guests for everyone today. Protect your battery and slip out.",
    endless: "New wave of talkers entered. Use the Snack Table and Kitchen props wisely.",
    chaos: "Lights flicker and guests spot faster. Keep moving and deflect cleanly!",
    custom: "AI-adapted room for your scenario. Dodge small talk and reach the exit!",
  };

  return {
    venueTitle: titles[mode],
    twistNote: twists[mode],
    guests,
    source: "deterministic",
  };
}

export function evaluateDeterministicDeflection(params: {
  guestName: string;
  weaknessTag: "redirect" | "prop" | "exit" | "humor";
  chosenTactic: "redirect" | "prop" | "exit" | "humor";
  chosenLabel: string;
  hasDrinkProp: boolean;
}): DeflectionEvalResponse {
  const matched =
    params.chosenTactic === params.weaknessTag ||
    (params.chosenTactic === "prop" && params.hasDrinkProp);

  if (matched) {
    return {
      success: true,
      batteryDelta: params.hasDrinkProp && params.chosenTactic === "prop" ? 10 : 6,
      stunSeconds: 4.5,
      playerLine: `"${params.chosenLabel}"`,
      guestReaction: `${params.guestName} got completely sidetracked—smooth escape!`,
      source: "deterministic",
    };
  }

  return {
    success: false,
    batteryDelta: -10,
    stunSeconds: 2.2,
    playerLine: `"${params.chosenLabel}"`,
    guestReaction: `${params.guestName} saw right through that and leaned in closer.`,
    source: "deterministic",
  };
}
