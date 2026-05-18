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
 * Qualitative kit-synergy scores (0–100) for the 16 mid/jungle pairs.
 *
 * Methodology: scores are derived purely from champion ability kits as documented
 * on the League of Legends wiki. Key axes evaluated per pair:
 *   1. Engage / CC chain compatibility — does the jungler reliably set up the mid's
 *      damage window, and vice versa?
 *   2. Damage profile fit — burst vs sustained, melee vs ranged, AP stacking.
 *   3. Macro objective alignment — do both champions want to fight 5v5, split-push,
 *      pick, or objective-stack at the same tempo?
 *   4. 2v2 skirmish power — how dangerous is the duo in a river/lane gank?
 *   5. Teamfight role overlap — does one champion protect, peel, or create space for the other?
 *
 * No win-rate data or anecdotal ranking influenced these numbers.
 */
export interface Qualitative { score: number; description: string }

const Q: Record<string, Qualitative> = {

  // ===== AZIR =====
  // Kit: Sand soldiers (ranged auto-attacks through W soldiers), Q sends soldiers through targets,
  // E dashes to a soldier (displacement/peel), R (Emperor's Divide) — wall of soldiers that
  // knocks enemies back. Azir is a long-range scaling artillery mage that needs space and peel.
  // His R is most effective when enemies are funneled or already CC'd.

  "Azir|Sejuani": { score: 88, description:
    "Strong synergy rooted in Sejuani's ability to consistently deliver grouped, CC'd targets into Azir's kit. Sejuani's E (Permafrost) procs hard-CC off basic attacks on marked enemies, providing a reliable window for Azir's soldier chains. Her R (Glacial Prison) is a long-range targeted knockup that gives Azir a perfectly stationary target to shuffle into his team with Emperor's Divide. Sejuani's permanent frontline also shields Azir's soldiers from being walked through, and her engage pattern matches Azir's scaling profile — both prefer teamfights at 3+ items. The duo's weakness is a slow early game: neither has strong pre-6 kill threat, and Azir is extremely vulnerable to early invades." },

  "Azir|Volibear": { score: 72, description:
    "Functional pairing with a meaningful range mismatch. Volibear's Q (Thundering Smash) is a reliable single-target knockup and his R (Stormbringer) displaces enemies at the turret dive, both of which give Azir a CC'd target to follow on. The problem is positional: Volibear wants to be in the enemy's face, while Azir's soldiers require him to stay at the edge of his own range. Voli can die mid-dive before Azir soldiers land full DPS. When Volibear survives the engage, the combo is strong. When the enemy collapses on Voli, Azir is left as a fragile backline with no hard engage." },

  "Azir|Jax": { score: 60, description:
    "Poor macro alignment. Jax's Counter Strike (E) is a melee-range AoE stun that works as a local CC tool but does not airborne enemies, so it provides no reliable setup for Azir's Emperor's Divide. More critically, Jax's natural win condition is a sidelane split-push while Azir is one of the game's premier 5v5 teamfight carries — the duo rarely converges on the same objective at the right time. In river skirmishes, Jax E stun does give Azir a brief window for soldier DPS, but the 2v2 threat without a knockup is limited. Their combined lategame is individually strong but coordinatively mismatched." },

  "Azir|Dr. Mundo": { score: 52, description:
    "Minimal synergy. Dr. Mundo's kit offers no hard CC — his only crowd control is a single-target slow from his cleaver (Q). This means Azir has no reliable way to pin enemies in place for Emperor's Divide or sustained soldier DPS. Mundo provides an unkillable frontline that absorbs damage and forces enemies to over-commit, which can indirectly create space for Azir. However, the duo lacks any CC chain and depends entirely on the enemy making positional mistakes. Their combined kit has no mechanism to force a winning teamfight — Mundo baits attention, Azir pokes, but neither closes the deal reliably." },


  // ===== YASUO =====
  // Kit: Q (Steel Tempest) charges a tornado on 3rd cast, W (Wind Wall) blocks projectiles,
  // E (Sweeping Blade) dashes through an enemy, R (Last Breath) can ONLY be cast on
  // airborne (knocked-up or displaced) targets — gives bonus armor pen.
  // Critical interaction: Yasuo needs a hard knockup to trigger his R. A stun does NOT work.

  "Yasuo|Sejuani": { score: 92, description:
    "Excellent. Sejuani's R (Glacial Prison) is a guaranteed long-range knockup that directly enables Yasuo's Last Breath at range, even in chaotic teamfights. Her W (Winter's Wrath) can also briefly suspend nearby targets. Sejuani's engage pattern is tailor-made for Yasuo: she crashes in, launches her ult, Yasuo follows with Last Breath mid-air, and the combined CC duration plus 40% bonus armor penetration from Yasuo's ult obliterates the target. Sejuani's bulk means the duo has one reliable frontliner so Yasuo can focus on damage. Strong at all stages — Sejuani ganks with Q knockup in early game, and the R combo scales into an oppressive teamfight win condition." },

  "Yasuo|Volibear": { score: 89, description:
    "Strong. Volibear's Q (Thundering Smash) knocks up the target after a brief chase, directly enabling Yasuo's Last Breath. His R (Stormbringer) also briefly suspends enemies at the landing site. Both champions are aggressive early-game fighters who want to find picks and snowball off lane pressure. In river skirmishes, Voli Q → Yasuo R is fast, hard to escape, and deals enormous burst. The slight downside is Volibear's knockup requires him to be in melee range, meaning against peel-heavy enemies, he may get kited before landing the setup. Wind Wall from Yasuo can protect Voli on his approach in select matchups." },

  "Yasuo|Jax": { score: 48, description:
    "Critical kit incompatibility: Jax's Counter Strike (E) is a stun, NOT a knockup or airborne effect. Yasuo's Last Breath categorically cannot be activated by a stun — it strictly requires the airborne crowd-control state. This means the duo has zero R-combo synergy, and Yasuo is forced to solo-generate his own Last Breath setups via a tornado-charged Q. Jax and Yasuo are both scaling melee fighters with split-push tendencies, creating macro redundancy. Neither provides what the other needs in teamfights. Their 2v2 is decent on individual kill threat, but the absence of a reliable Yasuo ult setup is a major ceiling." },

  "Yasuo|Dr. Mundo": { score: 34, description:
    "Severely mismatched. Dr. Mundo has no airborne CC whatsoever — Yasuo cannot trigger Last Breath off any of Mundo's abilities. Mundo's kit (Q slow, W on-hit, E damage-to-health conversion, R self-heal) provides bulk and sustained damage but zero engage tools for Yasuo. Yasuo is left entirely dependent on his own Q tornado stacks to land Last Breath, which enemies can simply dodge. Mundo provides some frontline that can incidentally let Yasuo dive safer, but the duo has no reliable kill pattern and their win condition is purely individual mechanical outplay, not kit synergy." },


  // ===== AKALI =====
  // Kit: P (ring — step outside for empowered AA), Q (Five Point Strike — poke/slow),
  // W (Twilight Shroud — stealth zone, briefly untargetable on re-enter),
  // E (Shuriken Flip — mark + dash back to target), R1 (Perfect Execution — long dash),
  // R2 (execute dash). Akali is an assassin who relies on hard-CC setup or shroud timing
  // to safely commit to kills. She struggles against peel-heavy teams without dive support.

  "Akali|Jax": { score: 90, description:
    "Excellent skirmish duo. Jax's Counter Strike (E) is an AoE stun that gives Akali a clean, stationary window to land her entire combo — Q slow into E flip into R1 dive into R2 execute. Both are dive-oriented skirmishers with overlapping win conditions (pick a target, delete it, leave) and shared itemization timelines (they both spike hard at first and second item). Jax's passive (Relentless Assault) stacks during the setup window, amplifying the burst that Akali finishes. The duo has exceptional 2v2 power at all stages of the game. Main weakness: both are melee carries with no ranged engagement, so they can be kited by poke-heavy or disengage-heavy enemy teams." },

  "Akali|Volibear": { score: 83, description:
    "Strong dive synergy. Volibear's Q (Thundering Smash) knockup and E slow create the CC window Akali needs to land her full rotation. Voli's natural play pattern — run at the enemy, flip them up, chain E — perfectly feeds Akali's assassination window. Voli can also absorb dive punishment that would otherwise punish Akali for her limited defensive options. Their combined burst kills most squishy champions in one rotation. The slight limitation is that Voli must fully commit before Akali engages, making the combo predictable and susceptible to counterengage or hard disengage." },

  "Akali|Sejuani": { score: 74, description:
    "Solid but tempo-mismatched. Sejuani's R (Glacial Prison) delivers a hard CC target that Akali can assassinate cleanly. The CC duration is long enough for Akali to land her entire combo. However, Sejuani's kit is designed for grouped 5v5 teamfights while Akali is a pick/skirmish assassin — they rarely want to engage at the same time. In teamfights, Sej initiates before Akali can safely flank, which can expose Akali to counterattack. The combo works best when Sej's ult catches an isolated high-value target that Akali then executes. Requires coordination to avoid Akali all-in'ing into a protected backline." },

  "Akali|Dr. Mundo": { score: 30, description:
    "Very poor synergy. Akali and Dr. Mundo produce zero shared CC between them — Mundo's only crowd control is a slow from his cleaver (Q), which is not enough to lock down a target for Akali's assassination window. Without CC setup, Akali must rely entirely on Twilight Shroud timing and personal mechanics to create her own kill opportunities, which is far harder at higher levels of play. Mundo cannot follow Akali's engage path, cannot peel for her, and cannot zone enemies away from her. The two champions have entirely separate combat roles with no meaningful mechanical overlap." },


  // ===== VIKTOR =====
  // Kit: Q (Siphon Power — AA-empowerment, shield), W (Gravity Field — AoE slow zone that
  // stuns if enemy lingers), E (Death Ray — line laser), R (Chaos Storm — tornado that can
  // be redirected, follows nearby target). Viktor is a backline AP damage dealer who needs:
  //   a) a frontline to absorb and enable his free-casting
  //   b) hard engage or CC chain so Gravity Field (W) can guarantee its stun
  // His W stun requires enemies to stand in the zone for ~1.5 seconds — easy with CC, hard without.

  "Viktor|Dr. Mundo": { score: 88, description:
    "Excellent frontline synergy. Dr. Mundo is one of the few champions who can provide permanent, unkillable frontline presence — his R (Maximum Dosage) restores a massive portion of his max HP, making him functionally unkillable in extended teamfights. This is exactly the protection Viktor needs to stand still and free-cast W (Gravity Field), E (Death Ray), and R (Chaos Storm) without being dived. Mundo's Q (Infected Bonesaw) slow also makes it easier for enemies to linger in Viktor's Gravity Field long enough to be stunned. The comp is naturally front-to-back: Mundo soaks all damage up front, Viktor deals all damage from the back. Main weakness is low reliable hard engage — the duo's kill threat relies on enemies walking forward." },

  "Viktor|Volibear": { score: 79, description:
    "Good tank-engage backing. Volibear's Q knockup forces enemies airborne into a position where Viktor can drop Gravity Field for a guaranteed stun chain. Voli also provides genuine frontline bulk that keeps divers away from Viktor. The AoE CC chain (Voli engage → Viktor W stun) is reliable in teamfights and wins grouped fights efficiently. Both champions scale into mid-game power spikes around items 1-2. Slight issue: Volibear sometimes dives deeper than Viktor's ideal casting range, splitting the duo's influence in teamfights. Works best when Voli engages onto the mid-range targets Viktor wants to laser with his E." },

  "Viktor|Jax": { score: 62, description:
    "Workable but macro-misaligned. Jax's E stun gives Viktor a brief window to land Gravity Field, and their individual lategame scaling is elite. However, Jax's primary win condition is 1v1 sidelane domination and splitpushing, while Viktor needs 5v5 setups and a frontliner present in the same teamfight. When Jax is in sidelane, Viktor is exposed in teamfights with no tank. When Jax joins teamfights, he's not doing his optimal thing. The duo also lacks a true backline protector — Viktor is vulnerable to dive, and Jax is not a peel champion." },

  "Viktor|Sejuani": { score: 48, description:
    "Too much CC, not enough damage output. Sejuani's R (Glacial Prison) → Viktor W (Gravity Field) creates an enormous CC chain, but both champions deal primarily setup/zone damage rather than burst kill damage. The combo can lock enemies down for 3+ seconds and do nothing lethal without an AD damage carry to finish kills. Viktor needs an AP-damage frontline, not another AoE CC machine. The duo stacks CC, which is diminishing returns unless the rest of the team is full-damage — a very specific comp requirement. In a vacuum, their coordinated output is impressive, but they depend entirely on teammates to close kills." },
};

export function getQualitative(midName: string, jgName: string): Qualitative {
  return Q[`${midName}|${jgName}`] ?? { score: 50, description: "No curated description available." };
}
