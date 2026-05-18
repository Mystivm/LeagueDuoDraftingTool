import { Router } from "express";
import { openai } from "@workspace/integrations-openai-ai-server";

const router = Router();

const ALLY_KIT_CONTEXT = `
You are an expert League of Legends analyst with deep knowledge of champion kits (abilities, CC types, ranges, win conditions).

ALLY CHAMPION KITS (our team's pool):

MIDLANERS:
- Azir: Sand soldier artillery mage. W summons soldiers (ranged auto-attacks through them), Q sends soldiers dashing through targets dealing damage, E dashes to a soldier (escape/reposition), R (Emperor's Divide) creates a wall of soldiers that knocks enemies BACK — powerful in narrow corridors or when funneling. Scales hard, fragile early, wants peel and setup CC. Soldiers break on walls.
- Yasuo: Mobile melee carry. Q (Steel Tempest) — 3rd cast fires a tornado. W (Wind Wall) blocks all projectiles. E (Sweeping Blade) dashes through enemies. R (Last Breath) — can ONLY be cast on AIRBORNE targets (knocked up or displaced), gives 40% bonus armor penetration. Needs a reliable knockup partner. Strong into poke/projectile-heavy enemies (Wind Wall).
- Akali: Mobile assassin. P (Assassin's Mark) — ring around targets for empowered AA. Q (Five Point Strike) — poke/slow. W (Twilight Shroud) — stealth zone, briefly untargetable on re-enter. E (Shuriken Flip) — mark + dash to mark. R1 (Perfect Execution) — long range dash, R2 — execute dash. Needs CC setup or own mechanics to all-in safely. Thrives in pick comps.
- Viktor: Backline AP artillery. Q (Siphon Power) — empowered AA + shield. W (Gravity Field) — AoE slow zone that STUNS if enemy stays ~1.5s. E (Death Ray) — line laser. R (Chaos Storm) — AoE tornado vortex that can be redirected. Needs frontline, loves CC chains that keep enemies in Gravity Field.

JUNGLERS:
- Volibear: Engage tank. Q (Thundering Smash) — KNOCKUP after short chase. W (Frenzied Maul) — bite, heals. E (Sky Splitter) — lightning bolt slow. R (Stormbringer) — leaps to a location, briefly suppresses/displaces enemies at landing. Provides reliable knockup for Yasuo. Aggressive early gank pressure.
- Sejuani: Engage tank/CC machine. Q (Arctic Assault) — charge that knocks up on hit. W (Winter's Wrath) — AoE slam (brief airborne), E (Permafrost) — basic attacks on marked targets proc hard CC stun. R (Glacial Prison) — long-range skillshot that stuns/KNOCKS UP the first enemy hit. Excellent engage, reliable Yasuo R setup, strong teamfight frontline.
- Jax: Duelist/splitpusher. P (Relentless Assault) — stacking AS. Q (Leap Strike) — gap close. W (Empower) — empowered AA. E (Counter Strike) — STUN (AoE) after dodging attacks — NOT a knockup. R (Grandmaster's Might) — toggleable armor + MR. Strong 1v1, splitpush win condition. Counter Strike is a stun, not airborne — does NOT set up Yasuo R.
- Dr. Mundo: Unkillable tank. P (Goes Where He Pleases) — cleaver ignite removal + HP regen. Q (Infected Bonesaw) — single-target slow + HP cost. W (Heart Zapper) — AoE damage + tenacity. E (Blunt Force Trauma) — bonus AD. R (Maximum Dosage) — massive self-heal + MS. NO hard CC whatsoever. Permanent frontline, extreme sustain, enables free-casting for backline allies.
`;

function buildSystemPrompt(enemyNames: string[], enemyKits: Record<string, string>): string {
  const enemySection = enemyNames.length > 0
    ? `\nENEMY CHAMPION KITS (researched from wiki):\n${enemyNames.map(n => {
        const kit = enemyKits[n];
        return kit ? `- ${n}: ${kit}` : `- ${n}: (kit data unavailable — use your training knowledge)`;
      }).join("\n")}`
    : "\nNo specific enemies selected yet — perform blind pick analysis.";

  return `${ALLY_KIT_CONTEXT}${enemySection}

Your role: Analyze the draft and recommend the BEST duo combo and best individual picks from our ally pool.

CRITICAL RULES:
1. Stats/winrate data from Lolalytics is the primary ranking signal — this AI analysis is a supplementary qualitative layer.
2. Base your reasoning on actual kit mechanics (CC types, engage range, damage profile, win conditions), not reputation or tier lists.
3. Be specific: cite actual ability names and interactions (e.g. "Sejuani R → Yasuo R" or "Volibear Q knockup enables Yasuo Last Breath").
4. Note any enemy abilities that hard-counter our picks (e.g. Yasuo W blocks projectiles from X, Akali W negates Y's targeted abilities).
5. Keep the response concise — 3–5 sentences per recommendation section. Use bullet points only if needed.
6. Do NOT repeat the stats data shown in the app — only add qualitative kit reasoning the stats can't capture.`;
}

async function fetchChampionKit(championName: string): Promise<string> {
  try {
    const wikiName = championName.replace(/ /g, "_");
    const url = `https://wiki.leagueoflegends.com/en-us/api.php?action=query&prop=revisions&titles=${encodeURIComponent(wikiName)}&rvprop=content&rvslots=main&format=json&origin=*`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return "";
    const data = await res.json() as { query: { pages: Record<string, { revisions?: Array<{ slots?: { main?: { "*"?: string } } }> }> } };
    const pages = data?.query?.pages ?? {};
    const page = Object.values(pages)[0];
    const wikitext = page?.revisions?.[0]?.slots?.main?.["*"] ?? "";
    if (!wikitext) return "";
    const abilitySection = wikitext.slice(0, 6000);
    return abilitySection
      .replace(/\{\{[^}]*\}\}/g, " ")
      .replace(/\[\[([^\]|]+\|)?([^\]]+)\]\]/g, "$2")
      .replace(/'{2,3}/g, "")
      .replace(/\n{3,}/g, "\n\n")
      .slice(0, 1500);
  } catch {
    return "";
  }
}

router.post("/ai/draft-analysis", async (req, res) => {
  try {
    const { enemies = [], enabledMids = [], enabledJgs = [] } = req.body as {
      enemies?: string[];
      enabledMids?: string[];
      enabledJgs?: string[];
    };

    const enemyKits: Record<string, string> = {};
    if (enemies.length > 0) {
      await Promise.all(
        enemies.map(async (name: string) => {
          const kit = await fetchChampionKit(name);
          if (kit) enemyKits[name] = kit;
        })
      );
    }

    const poolDesc = enabledMids.length || enabledJgs.length
      ? `Our available pool — Mids: ${enabledMids.join(", ") || "none"} | Junglers: ${enabledJgs.join(", ") || "none"}.`
      : "All 8 allies available.";

    const enemyDesc = enemies.length > 0
      ? `Enemy draft: ${enemies.join(", ")}.`
      : "No enemies selected (blind pick analysis).";

    const userPrompt = `${poolDesc} ${enemyDesc}

Please provide:
1. **Best duo combo** from our pool vs this enemy draft, with kit-synergy reasoning.
2. **Best mid pick** individually (if a specific enemy mid is known, focus on that matchup).
3. **Best jungle pick** individually (if a specific enemy jungler is known, focus on that matchup).
4. **Key threats** — any enemy abilities that specifically counter our top picks, and how to play around them.

Keep each section to 2–4 sentences. Be precise about ability names and interactions.`;

    const completion = await openai.chat.completions.create({
      model: "gpt-5-mini",
      max_completion_tokens: 1024,
      messages: [
        { role: "system", content: buildSystemPrompt(enemies, enemyKits) },
        { role: "user", content: userPrompt },
      ],
    });

    const analysis = completion.choices[0]?.message?.content ?? "Unable to generate analysis.";
    res.json({ analysis });
  } catch (err) {
    req.log.error(err, "AI draft analysis failed");
    res.status(500).json({ error: "Analysis failed. Please try again." });
  }
});

export default router;
