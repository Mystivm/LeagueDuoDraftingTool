export const ALLY_MIDS = [
  { key: 268, name: "Azir", slug: "azir" },
  { key: 157, name: "Yasuo", slug: "yasuo" },
  { key: 87, name: "Akali", slug: "akali" },
  { key: 112, name: "Viktor", slug: "viktor" },
] as const;

export const ALLY_JGS = [
  { key: 106, name: "Volibear", slug: "volibear" },
  { key: 113, name: "Sejuani", slug: "sejuani" },
  { key: 24, name: "Jax", slug: "jax" },
  { key: 36, name: "Dr. Mundo", slug: "drmundo" },
] as const;

export const ALL_ALLIES = [...ALLY_MIDS, ...ALLY_JGS];

/**
 * Patch schedule: 16.8 launched April 18 2026, new patch every 14 days.
 * This computes the current patch minor version from today's date so the
 * dropdown always includes the live patch without any manual updates.
 */
const PATCH_ANCHOR = new Date("2026-04-18T00:00:00Z");
const PATCH_ANCHOR_MINOR = 8;
const PATCH_MAJOR = 16;

function currentPatchMinor(): number {
  const diffDays = Math.floor((Date.now() - PATCH_ANCHOR.getTime()) / 86_400_000);
  return PATCH_ANCHOR_MINOR + Math.max(0, Math.floor(diffDays / 14));
}

export function getCurrentPatch(): string {
  return `${PATCH_MAJOR}.${currentPatchMinor()}`;
}

export const PATCHES: { value: string; label: string }[] = [
  { value: "14", label: "Last 14 days" },
  { value: "30", label: "Last 30 days" },
  ...Array.from({ length: 3 }, (_, i) => {
    const minor = currentPatchMinor() - i;
    const v = `${PATCH_MAJOR}.${minor}`;
    return { value: v, label: `Patch ${v}` };
  }),
];

export type PatchValue = string;

/**
 * Curated qualitative scores (0-100) for the 16 mid/jungle pairs as of patch 26.07/26.08.
 * Anchored on the user's anecdotal ranking and verified against current LoL wiki kits.
 * Higher = stronger kit synergy (CC chain, damage profile fit, playstyle compatibility).
 */
export interface Qualitative { score: number; description: string }

const Q: Record<string, Qualitative> = {
  // ===== AZIR =====
  "Azir|Sejuani": { score: 96, description:
    "EXODIA. Sejuani's E (Permafrost) is one of the cleanest CC setups in the game for Azir's shuffle — she walks up, attacks the marked target, then Azir disc-toss-knocks them into her team. Her R is a global, telegraphed initiate that gives Azir all the time he needs to position soldiers behind the enemy line. Azir scales infinitely, Sejuani is a permanent frontline. Lacks early gank threat but 3 items onward is borderline unkillable as a duo." },
  "Azir|Volibear": { score: 78, description:
    "Strong. Volibear E slow + R suppression-ish lockdown gives Azir a stationary target for soldier auto-chains. Voli is also a hard engager who can flip carries into Azir's wall. Weak point: both want to fight at different ranges — Voli must commit, and if he dies Azir has no peel." },
  "Azir|Jax": { score: 72, description:
    "Skirmish-oriented. Jax E (Counter Strike) provides a 1s AoE stun that pairs well with Azir's wall, and both are scaling carries that overlap power spikes around 2-3 items. Mismatched objective tempo — Jax wants to splitpush, Azir wants 5v5 — limits coordinated power." },
  "Azir|Dr. Mundo": { score: 70, description:
    "Wins the long game. Mundo's W on-hit ticks combo with Azir's soldier auto-attacks for layered DPS, and Mundo's frontline lets Azir's army free-fire. Engagement is slow — Mundo cleaver is the only ranged setup, and it's a skillshot — so early ganks rarely convert." },

  // ===== YASUO =====
  "Yasuo|Sejuani": { score: 96, description:
    "EXODIA. Sejuani E mark + R is a near-guaranteed knockup setup for Yasuo's R (Last Breath only triggers off airborne enemies). Two of the most consistent teamfight ults in the game stacked together. Sejuani also peels for Yasuo against dive comps thanks to her permafrost slow." },
  "Yasuo|Volibear": { score: 88, description:
    "Great. Volibear Q (Thundering Smash) knocks up after dashing — this is one of Yasuo's most reliable Last Breath setups in the jungle. Voli R fling sends targets airborne which also procs ult. Two aggressive tempo champs that snowball ganks together." },
  "Yasuo|Jax": { score: 72, description:
    "Skirmish duo. Jax E stun is a guaranteed knockup setup for Yasuo R, and both are dueling monsters mid-game. Lacks a true frontline and can get kited by disengage comps; teamfight value is lower than the Sejuani/Voli pairings." },
  "Yasuo|Dr. Mundo": { score: 58, description:
    "Awkward. Mundo has zero knockup, so Yasuo can never ult off Mundo's setup — only off his own Q3. Mundo provides tank stat-check pressure but doesn't enable Yasuo's ceiling. Workable, not exceptional." },

  // ===== AKALI =====
  "Akali|Jax": { score: 94, description:
    "EXODIA. Both are assassin/skirmisher kits that share identical win conditions: pick a target, delete it, leave. Jax E stun is a reliable knockup that lets Akali land R1 + R2 cleanly. Akali R1 reset on kill plus Jax ult survivability means they win 2v2 skirmishes against almost any duo. Lane gank conversion is elite." },
  "Akali|Volibear": { score: 86, description:
    "Strong. Voli Q knockup + E slow chains into Akali's all-in flawlessly. Both are dive-oriented and can collapse on isolated enemies. Falls slightly behind Jax pairing because Voli needs to commit harder and dies first when collapsed on, leaving Akali alone." },
  "Akali|Sejuani": { score: 80, description:
    "Solid. Sejuani E proc and R provide hard CC that locks down a target long enough for Akali to land her full burst combo. Slightly mismatched tempo — Sejuani wants 5v5 teamfights, Akali wants picks — but the CC payoff is real." },
  "Akali|Dr. Mundo": { score: 42, description:
    "BAD. Neither champion has a single piece of hard CC. Akali smoke-bomb plus Mundo cleaver slow is the entire crowd-control toolkit between them — that's not enough to lock anyone down. Both want to flank and dive but neither sets up the other. Skirmishes feel directionless." },

  // ===== VIKTOR =====
  "Viktor|Dr. Mundo": { score: 92, description:
    "EXODIA. Mundo's permanent frontline + sustain lets Viktor free-cast his entire kit (W slow zone, E laser, R chaos storm) from the back line uninterrupted. Mundo cleaver slow chains into Viktor W gravity field for guaranteed ult connects. Late game this duo is a wall of AoE damage and unkillable HP." },
  "Viktor|Volibear": { score: 78, description:
    "Strong. Voli engage + Viktor W gravity field is a layered AoE CC chain (knockup → root if they don't walk out) that wins teamfights. Both have strong mid-game power spikes. Slight overlap on the front-to-back role — Voli sometimes dives past Viktor's optimal range." },
  "Viktor|Jax": { score: 66, description:
    "Workable. Jax stun guarantees a Viktor W gravity field landing, and both scale into late-game carries. Lacks a true tank — if Jax dies first, Viktor is exposed. Mid-game tempo is mismatched: Jax wants splits, Viktor wants 5v5." },
  "Viktor|Sejuani": { score: 48, description:
    "BAD. As you noted — too much CC, not enough damage. Sejuani brings the engage, Viktor brings more CC on top, and the team often locks an enemy down for 3 seconds with no follow-up burst. Better paired with an AD assassin jungler. Not a damage-oriented duo." },
};

export function getQualitative(midName: string, jgName: string): Qualitative {
  return Q[`${midName}|${jgName}`] ?? { score: 50, description: "No curated description available." };
}
