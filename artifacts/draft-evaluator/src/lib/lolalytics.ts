import { ALLY_MIDS, ALLY_JGS, type PatchValue } from "./data";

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

export interface ChampPatchSnapshot {
  // counters in the SAME lane (e.g. Azir vs every enemy mid)
  counterSame: CounterEntry[];
  // counters in the CROSS lane (e.g. Azir mid vs every enemy jungler)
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

let _ddragonVersion = "14.8.1";
export function getDDragonVersion(): string { return _ddragonVersion; }

export async function fetchDDragonChampions(): Promise<{ version: string; champs: Record<number, DDragonChamp> }> {
  let version = "14.8.1";
  try {
    const v = await fetch("https://ddragon.leagueoflegends.com/api/versions.json").then(r => r.json());
    if (Array.isArray(v) && typeof v[0] === "string") version = v[0];
  } catch { /* keep fallback */ }
  const data = await fetch(
    `https://ddragon.leagueoflegends.com/cdn/${version}/data/en_US/champion.json`
  ).then(r => r.json());
  const out: Record<number, DDragonChamp> = {};
  for (const ch of Object.values<any>(data.data)) {
    out[Number(ch.key)] = { key: ch.key, id: ch.id, name: ch.name };
  }
  _ddragonVersion = version;
  return { version, champs: out };
}

function counterUrl(slug: string, lane: "middle" | "jungle", vslane: "middle" | "jungle", patch: PatchValue) {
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

/** Fetch everything for one ally champion in one patch. */
export async function fetchChampSnapshot(
  slug: string,
  lane: "middle" | "jungle",
  patch: PatchValue,
): Promise<ChampPatchSnapshot> {
  const otherLane = lane === "middle" ? "jungle" : "middle";
  const [csSame, csCross, team] = await Promise.all([
    getJSON(counterUrl(slug, lane, lane, patch)),
    getJSON(counterUrl(slug, lane, otherLane, patch)),
    getJSON(teamUrl(slug, lane, patch)),
  ]);
  const { entries: counterSame, champWr } = parseCounters(csSame);
  const { entries: counterCross } = parseCounters(csCross);
  const synergyOther = parseTeamSynergy(team, otherLane);
  return { counterSame, counterCross, synergyOther, champWr };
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

const CACHE_KEY = "draft-evaluator/snapshots/v1";
type CacheShape = Partial<Record<PatchValue, Snapshot>>;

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

const DD_KEY = "draft-evaluator/ddragon/v2";
const DD_TTL_MS = 1000 * 60 * 60 * 24; // 1 day

export async function getChampDB(force = false): Promise<Record<number, DDragonChamp>> {
  if (!force) {
    try {
      const raw = localStorage.getItem(DD_KEY);
      if (raw) {
        const obj = JSON.parse(raw) as { fetchedAt: number; version: string; data: Record<number, DDragonChamp> };
        if (Date.now() - obj.fetchedAt < DD_TTL_MS) {
          _ddragonVersion = obj.version || _ddragonVersion;
          return obj.data;
        }
      }
    } catch { /* ignore */ }
  }
  const { version, champs } = await fetchDDragonChampions();
  try { localStorage.setItem(DD_KEY, JSON.stringify({ fetchedAt: Date.now(), version, data: champs })); } catch { /* ignore */ }
  return champs;
}
