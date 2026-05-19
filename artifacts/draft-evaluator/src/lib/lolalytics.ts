import type { AllyChamp, PatchValue } from "./data";

export interface CounterEntry {
  cid: number;
  vsWr: number;
  n: number;
  d1: number;
  d2: number;
}

export interface SynergyEntry {
  cid: number;
  wr: number;
  d1: number;
  d2: number;
  pr: number;
  n: number;
}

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
  countersByLane: Record<EnemyLane, CounterEntry[]>;
  counterSame: CounterEntry[];
  counterCross: CounterEntry[];
  /** Synergy with teammates in every role, keyed by Lolalytics lane string. */
  synergyByLane: Partial<Record<string, SynergyEntry[]>>;
  /** Backward-compat alias — cross-lane synergy (mid↔jg). */
  synergyOther: SynergyEntry[];
  champWr: number;
}

export interface DDragonChamp {
  key: string;
  id: string;
  name: string;
}

const TIER   = "emerald_plus";
const QUEUE  = "ranked";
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

const TEAM_LANES = ["top", "jungle", "middle", "bottom", "support"] as const;

function parseAllSynergies(json: any): Partial<Record<string, SynergyEntry[]>> {
  const out: Partial<Record<string, SynergyEntry[]>> = {};
  for (const lane of TEAM_LANES) {
    const arr: any[] = json?.team?.[lane] ?? [];
    if (arr.length) {
      out[lane] = arr.map((row: any[]) => ({
        cid: row[0], wr: row[1], d1: row[2], d2: row[3], pr: row[4], n: row[5],
      }));
    }
  }
  return out;
}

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
    if (vs === lane) champWr = parsed.champWr;
  });

  const synergyByLane = parseAllSynergies(team);
  return {
    countersByLane,
    counterSame:   countersByLane[lane],
    counterCross:  countersByLane[otherLane],
    synergyByLane,
    synergyOther:  synergyByLane[otherLane] ?? [],
    champWr,
  };
}

export type Snapshot = {
  fetchedAt: number;
  patch: PatchValue;
  mids: Record<string, ChampPatchSnapshot>;
  jgs:  Record<string, ChampPatchSnapshot>;
};

/**
 * Force-fetch all champions in the given pool (used for Re-scrape button).
 */
export async function fetchFullSnapshot(
  patch: PatchValue,
  mids: AllyChamp[],
  jgs: AllyChamp[],
  onProgress?: (done: number, total: number) => void,
): Promise<Snapshot> {
  const total = mids.length + jgs.length;
  let done = 0;
  const tick = () => { done++; onProgress?.(done, total); };

  const newMids: Record<string, ChampPatchSnapshot> = {};
  const newJgs:  Record<string, ChampPatchSnapshot> = {};

  await Promise.all([
    ...mids.map(async m => {
      const s = await fetchChampSnapshot(m.slug, "middle", patch);
      newMids[m.name] = s;
      tick();
    }),
    ...jgs.map(async j => {
      const s = await fetchChampSnapshot(j.slug, "jungle", patch);
      newJgs[j.name] = s;
      tick();
    }),
  ]);

  return { fetchedAt: Date.now(), patch, mids: newMids, jgs: newJgs };
}

/**
 * Fetch only champions missing from the existing snapshot (incremental pool update).
 * Champions already in the snapshot are re-used without a network request.
 */
export async function fetchMissingChamps(
  patch: PatchValue,
  mids: AllyChamp[],
  jgs: AllyChamp[],
  existingSnap: Snapshot,
  onProgress?: (done: number, total: number) => void,
): Promise<Snapshot> {
  const midsMissing = mids.filter(m => !existingSnap.mids[m.name]);
  const jgsMissing  = jgs.filter(j => !existingSnap.jgs[j.name]);

  if (midsMissing.length === 0 && jgsMissing.length === 0) {
    return existingSnap;
  }

  const total = midsMissing.length + jgsMissing.length;
  let done = 0;
  const tick = () => { done++; onProgress?.(done, total); };

  const newMids: Record<string, ChampPatchSnapshot> = { ...existingSnap.mids };
  const newJgs:  Record<string, ChampPatchSnapshot> = { ...existingSnap.jgs  };

  await Promise.all([
    ...midsMissing.map(async m => {
      const s = await fetchChampSnapshot(m.slug, "middle", patch);
      newMids[m.name] = s;
      tick();
    }),
    ...jgsMissing.map(async j => {
      const s = await fetchChampSnapshot(j.slug, "jungle", patch);
      newJgs[j.name] = s;
      tick();
    }),
  ]);

  return { fetchedAt: Date.now(), patch, mids: newMids, jgs: newJgs };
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
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(c)); } catch { }
}

const DD_KEY    = "draft-evaluator/ddragon/v3";
const DD_TTL_MS = 1000 * 60 * 60 * 24;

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
    } catch { }
  }
  const { version, champs } = await fetchDDragonChampions();
  try { localStorage.setItem(DD_KEY, JSON.stringify({ fetchedAt: Date.now(), version, data: champs })); } catch { }
  return champs;
}
