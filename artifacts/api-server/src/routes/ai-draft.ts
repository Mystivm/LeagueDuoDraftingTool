import { Router } from "express";
import { openai } from "@workspace/integrations-openai-ai-server";

const router = Router();

/* ---------- in-memory wiki cache (per server lifetime) ---------- */
const wikiCache = new Map<string, { text: string; at: number }>();
const WIKI_TTL_MS = 15 * 60 * 1000; // 15 minutes

async function fetchChampionKit(championName: string): Promise<string> {
  const cached = wikiCache.get(championName);
  if (cached && Date.now() - cached.at < WIKI_TTL_MS) return cached.text;

  try {
    // LoL wiki MediaWiki API – same endpoint as the URL pattern the user sees:
    // https://wiki.leagueoflegends.com/en-us/[CHAMPION_NAME]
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

    // Try to find the abilities / kit section first for richer content
    let section = "";
    for (const marker of ["==Abilities==", "==Kit==", "==Skills==", "==Champion Spotlight=="]) {
      const idx = wikitext.indexOf(marker);
      if (idx !== -1) { section = wikitext.slice(idx, idx + 8000); break; }
    }
    if (!section) section = wikitext.slice(0, 6000);

    // Attempt to pull description= parameters from ability templates (most content-rich)
    const descMatches = [...section.matchAll(/\|description\d*\s*=\s*([^|={}<>]{15,400})/g)];
    let text: string;
    if (descMatches.length >= 2) {
      text = descMatches.slice(0, 8).map(m => m[1].trim().replace(/\n+/g, " ")).join(" | ");
    } else {
      // Fallback: strip templates and wiki markup, keep plain prose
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

function buildSystemPrompt(
  allyMids: string[],
  allyJgs: string[],
  enemyNames: string[],
  kitsByName: Record<string, string>,
): string {
  const kitLine = (name: string) => {
    const kit = kitsByName[name];
    return kit
      ? `- ${name}: ${kit}`
      : `- ${name}: (kit data unavailable — use your training knowledge of this champion's abilities)`;
  };

  const allySection =
    `ALLY CHAMPION KITS (our team's pool — fetched from the LoL wiki):\n\n` +
    (allyMids.length ? `MIDLANERS:\n${allyMids.map(kitLine).join("\n")}\n` : "") +
    (allyJgs.length  ? `\nJUNGLERS:\n${allyJgs.map(kitLine).join("\n")}\n`  : "");

  const enemySection = enemyNames.length > 0
    ? `\nENEMY CHAMPION KITS (fetched from the LoL wiki):\n${enemyNames.map(kitLine).join("\n")}`
    : "\nNo specific enemies selected — perform blind pick analysis.";

  return `You are an expert League of Legends analyst with deep knowledge of champion kits \
(CC types, engage range, damage profiles, win conditions, itemisation timing).

${allySection}${enemySection}

Your role: Analyse the draft and recommend the BEST duo combo and best individual picks from our ally pool.

CRITICAL RULES:
1. Stats/winrate data from Lolalytics is the primary ranking signal — this AI analysis is a SUPPLEMENTARY qualitative layer.
2. Base reasoning on actual ability mechanics: CC types (knockup vs stun vs slow), engage range, damage output timing, win condition alignment.
3. Be specific: cite actual ability names and interactions (e.g. "Sejuani R → Yasuo R" or "Volibear Q knockup enables Last Breath").
4. Note hard counters: any enemy ability that specifically negates one of our picks, and how to play around it.
5. Keep each section to 2–4 sentences. Be precise — do not repeat stats the app already shows.
6. Do NOT fabricate ability details; if unsure, note the uncertainty and reason from principles.`;
}

router.post("/ai/draft-analysis", async (req, res) => {
  try {
    const {
      enemies    = [],
      enabledMids = [],
      enabledJgs  = [],
    } = req.body as { enemies?: string[]; enabledMids?: string[]; enabledJgs?: string[] };

    // Fetch wiki kits for ALL champions in parallel (allies + enemies)
    const allChampNames = [...new Set([...enabledMids, ...enabledJgs, ...enemies])];
    const kitsByName: Record<string, string> = {};
    await Promise.all(
      allChampNames.map(async name => {
        const kit = await fetchChampionKit(name);
        if (kit) kitsByName[name] = kit;
      })
    );

    const poolDesc = enabledMids.length || enabledJgs.length
      ? `Our available pool — Mids: ${enabledMids.join(", ") || "none"} | Junglers: ${enabledJgs.join(", ") || "none"}.`
      : "All allies in pool available.";

    const enemyDesc = enemies.length > 0
      ? `Enemy draft: ${enemies.join(", ")}.`
      : "No enemies selected (blind pick analysis).";

    const userPrompt = `${poolDesc} ${enemyDesc}

Please provide:
1. **Best duo combo** from our pool vs this enemy draft, with kit-synergy reasoning.
2. **Best mid pick** individually (focus on the enemy mid matchup if one is selected).
3. **Best jungle pick** individually (focus on the enemy jungle matchup if one is selected).
4. **Key threats** — enemy abilities that specifically counter our top picks, and how to play around them.

Keep each section to 2–4 sentences. Be precise about ability names and interactions.`;

    const completion = await openai.chat.completions.create({
      model: "gpt-4.1-mini",
      max_completion_tokens: 1024,
      messages: [
        { role: "system", content: buildSystemPrompt(enabledMids, enabledJgs, enemies, kitsByName) },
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
