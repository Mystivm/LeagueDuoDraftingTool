import { ALLY_MIDS, ALLY_JGS, getCurrentPatch, type PatchValue } from "./data";

/* ----- Types matching lolalytics JSON ----- */

export interface CounterEntry {
  cid: number;
  vsWr: number;   // your champion's winrate vs this enemy
  n: number;      // sample size
  d1: number;     // delta1 (vs avg champion winrate at that elo)
  d2: number;     // delta2 (vs the enemy's expected winrate)
}

export interface SynergyEntry {
  cid: number;
  wr: number;
  d1: number;
  d2: number;
  pr: number;
  n: number;
}

/** Lolalytics lane names. */
export type EnemyLane = "top" | "jungle" | "middle" | "bottom" | "support";
export const ENEMY_LANES: EnemyLane[] = ["top", "jungle", "middle", "bottom", "support"];
export const LANE_LABEL: Record<EnemyLane, string> = {
  top: "Top",
  jungle: "Jungle",
  middle: "Mid",
  bottom: "ADC",
  support: "Support",
};

export interface ChampPatchSnapshot {
  /** counter entries keyed by which enemy lane was queried (vslane). Includes own lane. */
  countersByLane: Record<EnemyLane, CounterEntry[]>;
  /** counters in the SAME lane — alias for countersByLane[ownLane], kept for back-compat. */
  counterSame: CounterEntry[];
  /** counters in the CROSS lane (mid<->jungle) — kept for back-compat with duo logic. */
  counterCross: CounterEntry[];
  // synergies with allies in the OTHER lane
  // (for a mid champ: with every jungler; for a jungler: with every mid)
  synergyOther: SynergyEntry[];
  champWr: number; // champion overall winrate at the elo
}

export interface DDragonChamp {
  key: string;
  id: string;
  name: string;
}

/* ----- Fetchers ----- */

const TIER = "emerald_plus";
const QUEUE = "ranked";
const REGION = "all";

const DDRAGON_VERSION = "16.8.1";
export function getDDragonVersion(): string { return DDRAGON_VERSION; }

export async function fetchDDragonChampions(): Promise<{ version: string; champs: Record<number, DDragonChamp> }> {
  const data = await fetch(
    `https://ddragon.leagueoflegends.com/cdn/${DDRAGON_VERSION}/data/en_US/champion.json`
  ).then(r => r.json());
  const out: Record<number, DDragonChamp> = {};
  for (const ch of Object.values<any>(data.data)) {
    out[Number(ch.key)] = { key: ch.key, id: ch.id, name: ch.name };
  }
  return { version: DDRAGON_VERSION, champs: out };
}

function counterUrl(slug: string, lane: "middle" | "jungle", vslane: EnemyLane, patch: PatchValue) {
  return `https://a1.lolalytics.com/mega/?ep=counter&v=1&patch=${patch}&c=${slug}&lane=${lane}&vslane=${vslane}&tier=${TIER}&queue=${QUEUE}&region=${REGION}`;
}
function teamUrl(slug: string, lane: "middle" | "jungle", patch: PatchValue) {
  return `https://a1.lolalytics.com/mega/?ep=build-team&v=1&patch=${patch}&c=${slug}&lane=${lane}&tier=${TIER}&queue=${QUEUE}&region=${REGION}`;
}

async function getJSON(url: string): Promise<any> {
  const r = await fetch(url, { cache: "no-store" });
  if (!r.ok) throw new Error(`HTTP ${r.status} on ${url}`);
  return r.json();
}

function parseCounters(json: any): { entries: CounterEntry[]; champWr: number } {
  const champWr = Number(json?.stats?.wr ?? 0);
  const entries: CounterEntry[] = (json?.counters ?? []).map((c: any) => ({
    cid: c.cid, vsWr: c.vsWr, n: c.n, d1: c.d1, d2: c.d2,
  }));
  return { entries, champWr };
}

function parseTeamSynergy(json: any, otherLane: "middle" | "jungle"): SynergyEntry[] {
  // team_h is the schema; team is keyed by lane.
  const arr = json?.team?.[otherLane] ?? [];
  return arr.map((row: any[]) => ({
    cid: row[0], wr: row[1], d1: row[2], d2: row[3], pr: row[4], n: row[5],
  }));
}

/** Fetch everything for one ally champion in one patch — counters vs all 5 enemy lanes + synergy. */
export async function fetchChampSnapshot(
  slug: string,
  lane: "middle" | "jungle",
  patch: PatchValue,
): Promise<ChampPatchSnapshot> {
  const otherLane = lane === "middle" ? "jungle" : "middle";
  const counterPromises = ENEMY_LANES.map(vs => getJSON(counterUrl(slug, lane, vs, patch)));
  const teamPromise = getJSON(teamUrl(slug, lane, patch));
  const [team, ...counterResults] = await Promise.all([teamPromise, ...counterPromises]);

  const countersByLane: Record<EnemyLane, CounterEntry[]> = {} as Record<EnemyLane, CounterEntry[]>;
  let champWr = 0;
  ENEMY_LANES.forEach((vs, i) => {
    const parsed = parseCounters(counterResults[i]);
    countersByLane[vs] = parsed.entries;
    // Champion's overall WR is reported on the same-lane page (most stable).
    if (vs === lane) champWr = parsed.champWr;
  });

  return {
    countersByLane,
    counterSame: countersByLane[lane],
    counterCross: countersByLane[otherLane],
    synergyOther: parseTeamSynergy(team, otherLane),
    champWr,
  };
}

export type Snapshot = {
  fetchedAt: number;
  patch: PatchValue;
  mids: Record<string, ChampPatchSnapshot>; // keyed by ally name
  jgs: Record<string, ChampPatchSnapshot>;
};

export async function fetchFullSnapshot(patch: PatchValue, onProgress?: (done: number, total: number) => void): Promise<Snapshot> {
  const total = ALLY_MIDS.length + ALLY_JGS.length;
  let done = 0;
  const tick = () => { done++; onProgress?.(done, total); };

  const midResults = await Promise.all(
    ALLY_MIDS.map(async m => {
      const snap = await fetchChampSnapshot(m.slug, "middle", patch);
      tick();
      return [m.name, snap] as const;
    })
  );
  const jgResults = await Promise.all(
    ALLY_JGS.map(async j => {
      const snap = await fetchChampSnapshot(j.slug, "jungle", patch);
      tick();
      return [j.name, snap] as const;
    })
  );
  return {
    fetchedAt: Date.now(),
    patch,
    mids: Object.fromEntries(midResults),
    jgs: Object.fromEntries(jgResults),
  };
}

/* ----- localStorage cache ----- */

const CACHE_KEY = "draft-evaluator/snapshots/v2";
type CacheShape = Record<string, Snapshot>;

export function loadCache(): CacheShape {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return {};
    return JSON.parse(raw);
  } catch { return {}; }
}

export function saveCache(c: CacheShape) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(c)); } catch { /* quota */ }
}

const DD_KEY = "draft-evaluator/ddragon/v3";
const DD_TTL_MS = 1000 * 60 * 60 * 24; // 1 day

export async function getChampDB(force = false): Promise<Record<number, DDragonChamp>> {
  if (!force) {
    try {
      const raw = localStorage.getItem(DD_KEY);
      if (raw) {
        const obj = JSON.parse(raw) as { fetchedAt: number; version: string; data: Record<number, DDragonChamp> };
        if (Date.now() - obj.fetchedAt < DD_TTL_MS && obj.version === DDRAGON_VERSION) {
          return obj.data;
        }
      }
    } catch { /* ignore */ }
  }
  const { version, champs } = await fetchDDragonChampions();
  try { localStorage.setItem(DD_KEY, JSON.stringify({ fetchedAt: Date.now(), version, data: champs })); } catch { /* ignore */ }
  return champs;
}
