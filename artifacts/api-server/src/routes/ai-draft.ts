import { Router } from "express";
import { openai } from "@workspace/integrations-openai-ai-server";

const router = Router();

/* ---------- in-memory wiki cache (per server lifetime, 15 min TTL) ---------- */
const wikiCache = new Map<string, { text: string; at: number }>();
const WIKI_TTL_MS = 15 * 60 * 1000;

async function fetchChampionKit(championName: string): Promise<string> {
  const cached = wikiCache.get(championName);
  if (cached && Date.now() - cached.at < WIKI_TTL_MS) return cached.text;

  try {
    // Source: https://wiki.leagueoflegends.com/en-us/[CHAMPION_NAME]
    // Using the MediaWiki API for structured content extraction
    const wikiName = championName.replace(/ /g, "_");
    const url =
      `https://wiki.leagueoflegends.com/en-us/api.php` +
      `?action=query&prop=revisions&titles=${encodeURIComponent(wikiName)}` +
      `&rvprop=content&rvslots=main&format=json&origin=*`;

    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return "";

    const data = await res.json() as {
      query: { pages: Record<string, { revisions?: Array<{ slots?: { main?: { "*"?: string } } }> }> };
    };
    const page = Object.values(data?.query?.pages ?? {})[0];
    const wikitext = page?.revisions?.[0]?.slots?.main?.["*"] ?? "";
    if (!wikitext) return "";

    // Prefer the abilities section for rich content
    let section = "";
    for (const marker of ["==Abilities==", "==Kit==", "==Skills=="]) {
      const idx = wikitext.indexOf(marker);
      if (idx !== -1) { section = wikitext.slice(idx, idx + 8000); break; }
    }
    if (!section) section = wikitext.slice(0, 6000);

    // Try to extract description= parameters (ability templates have the richest info)
    const descMatches = [...section.matchAll(/\|description\d*\s*=\s*([^|={}<>]{15,400})/g)];
    let text: string;
    if (descMatches.length >= 2) {
      text = descMatches.slice(0, 8).map(m => m[1].trim().replace(/\n+/g, " ")).join(" | ");
    } else {
      text = section
        .replace(/\{\{[^{}]*\}\}/g, " ")
        .replace(/\[\[(?:[^\]|]+\|)?([^\]]+)\]\]/g, "$1")
        .replace(/'{2,3}/g, "")
        .replace(/==([^=]+)==/g, "[$1] ")
        .replace(/\n{3,}/g, "\n")
        .trim();
    }

    const result = text.slice(0, 1600);
    wikiCache.set(championName, { text: result, at: Date.now() });
    return result;
  } catch {
    return "";
  }
}

interface AllyTeammate { name: string; role: string }

function buildSystemPrompt(
  allyMids: string[],
  allyJgs: string[],
  allyTeammates: AllyTeammate[],
  enemyNames: string[],
  kitsByName: Record<string, string>,
): string {
  const kitLine = (name: string, roleLabel?: string) => {
    const kit = kitsByName[name];
    const prefix = roleLabel ? `${roleLabel} — ${name}` : name;
    return kit
      ? `- ${prefix}: ${kit}`
      : `- ${prefix}: (kit unavailable — use training knowledge)`;
  };

  const allySection =
    `ALLY POOL (our mid + jungle options — kits from the LoL wiki):\n\n` +
    (allyMids.length ? `MIDLANERS:\n${allyMids.map(n => kitLine(n)).join("\n")}\n` : "") +
    (allyJgs.length  ? `\nJUNGLERS:\n${allyJgs.map(n => kitLine(n)).join("\n")}\n`  : "");

  const teammatesSection = allyTeammates.length > 0
    ? `\nALREADY DRAFTED TEAMMATES (other lanes, fixed picks):\n` +
      allyTeammates.map(t => kitLine(t.name, t.role.toUpperCase())).join("\n") + "\n"
    : "";

  const enemySection = enemyNames.length > 0
    ? `\nENEMY PICKS (kits from the LoL wiki):\n${enemyNames.map(n => kitLine(n)).join("\n")}`
    : "\nNo specific enemies selected — perform blind pick analysis.";

  return `You are an expert League of Legends drafter and analyst with deep knowledge of champion kits \
(CC types, damage profiles, engage range, win conditions, itemisation timing).

${allySection}${teammatesSection}${enemySection}

INSTRUCTIONS:
1. Stats/winrate from Lolalytics are the primary ranking signal — your analysis is SUPPLEMENTARY qualitative context.
2. Base ALL reasoning on kit mechanics: CC type (knockup vs stun vs slow), engage range, damage output timing, and win condition alignment.
3. When drafted teammates are provided, factor in how our mid/jungle picks synergise with THEM (e.g. "Yasuo Last Breath off Malphite R", "Viktor W extended by Jarvan E+Q wall").
4. Be specific: cite exact ability names and interactions. Never generalise without a mechanic reason.
5. Note hard counters: any enemy ability that negates our picks, and how to play around it.
6. Keep each section to 2–4 sentences. Do NOT repeat statistics shown in the app.`;
}

router.post("/ai/draft-analysis", async (req, res) => {
  try {
    const {
      enemies        = [],
      enabledMids    = [],
      enabledJgs     = [],
      allyTeammates  = [],
    } = req.body as {
      enemies?: string[];
      enabledMids?: string[];
      enabledJgs?: string[];
      allyTeammates?: AllyTeammate[];
    };

    // Fetch LoL wiki kits for ALL referenced champions in parallel
    const teammateNames = allyTeammates.map(t => t.name);
    const allChampNames = [...new Set([...enabledMids, ...enabledJgs, ...enemies, ...teammateNames])];
    const kitsByName: Record<string, string> = {};
    await Promise.all(
      allChampNames.map(async name => {
        const kit = await fetchChampionKit(name);
        if (kit) kitsByName[name] = kit;
      })
    );

    const poolDesc = enabledMids.length || enabledJgs.length
      ? `Our pool — Mids: ${enabledMids.join(", ") || "none"} | Junglers: ${enabledJgs.join(", ") || "none"}.`
      : "Full pool available.";

    const teammatesDesc = allyTeammates.length > 0
      ? ` Drafted teammates: ${allyTeammates.map(t => `${t.name} (${t.role})`).join(", ")}.`
      : "";

    const enemyDesc = enemies.length > 0
      ? ` Enemy draft: ${enemies.join(", ")}.`
      : " No enemies selected (blind pick).";

    const hasTeammates = allyTeammates.length > 0;

    const userPrompt = `${poolDesc}${teammatesDesc}${enemyDesc}

Please provide:
1. **Best duo combo** from our mid/jungle pool — include how they synergise with ${hasTeammates ? "our drafted teammates AND " : ""}the enemy draft.
2. **Best mid pick** individually — focus on the enemy mid matchup if one is selected.
3. **Best jungle pick** individually — focus on the enemy jungle matchup if one is selected.
${hasTeammates ? "4. **Teammate synergy** — which of our mid/jungle picks has the strongest mechanical combo with our drafted top/adc/support (cite specific ability interactions).\n5." : "4."} **Key threats** — enemy abilities that counter our top picks, and how to play around them.

Keep each section to 2–4 sentences. Be precise about ability names and interactions.`;

    const completion = await openai.chat.completions.create({
      model: "gpt-4.1-mini",
      max_completion_tokens: 1200,
      messages: [
        { role: "system", content: buildSystemPrompt(enabledMids, enabledJgs, allyTeammates, enemies, kitsByName) },
        { role: "user",   content: userPrompt },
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
