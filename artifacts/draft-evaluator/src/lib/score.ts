import { ENEMY_LANES, type Snapshot, type CounterEntry, type SynergyEntry, type EnemyLane } from "./lolalytics";
import { type AllyChamp, getQualitative } from "./data";

export type Mode = "winrate" | "delta";

export interface BlindMatchup {
  cid: number;
  lane: "mid" | "jg";
  vsWr: number;
  d2: number;
  n: number;
}

export interface BlindBreakdown {
  expectedWrVsMids: number;
  expectedWrVsJgs: number;
  expectedWr: number;     // weighted average across both enemy lanes
  expectedD2: number;
  polarization: number;   // n-weighted stddev of per-matchup Δ2 across the meta pool
  worstMatchups: BlindMatchup[];
  bestMatchups: BlindMatchup[];
  poolSize: number;
}

export interface FullDraftMatchup {
  enemyLane: EnemyLane;
  enemyCid: number;
  laneWeight: number;          // FULL_DRAFT_LANE_WEIGHTS[enemyLane]
  midSide?: { vsWr: number; d2: number; n: number };
  jgSide?: { vsWr: number; d2: number; n: number };
  /** Combined (mid + jg side equally weighted) WR/Δ2 of the duo vs this enemy. */
  duoVsWr?: number;
  duoD2?: number;
}

export interface FullDraftBreakdown {
  matchups: FullDraftMatchup[];     // one per picked enemy lane
  expectedWr: number;               // lane-weighted expected duo WR
  expectedD2: number;
  totalLaneWeight: number;          // sum of weights actually used (data found)
}

export interface DuoBreakdown {
  midName: string;
  jgName: string;
  midKey: number;
  jgKey: number;

  midVsEnemyMid?: { vsWr: number; d2: number; n: number };
  jgVsEnemyJg?: { vsWr: number; d2: number; n: number };
  midVsEnemyJg?: { vsWr: number; d2: number; n: number };
  jgVsEnemyMid?: { vsWr: number; d2: number; n: number };

  synFromMid?: { wr: number; d2: number; n: number };
  synFromJg?: { wr: number; d2: number; n: number };
  synAvg?: { wr: number; d2: number; n: number };

  /** Weighted avg synergy WR with drafted top/adc/support teammates. */
  allyDraftSynergyWr?: number;
  allyDraftSynergyD2?: number;

  combinedWr: number;
  combinedDelta: number;

  statsScore: number;
  qualScore: number;
  finalScore: number;

  qualDescription: string;
  doubleCountered: boolean;

  blind?: BlindBreakdown;            // populated when no enemy is selected (blind-pick mode)
  fullDraft?: FullDraftBreakdown;    // populated when fullDraft mode is on AND ≥1 enemy is picked
}

const findCE = (arr: CounterEntry[], cid: number) => arr.find(c => c.cid === cid);
const findSE = (arr: SynergyEntry[], cid: number) => arr.find(s => s.cid === cid);

/**
 * Lane-importance weights for FULL DRAFT mode (when all 5 enemies may be picked).
 * mid = jg dominate (the duo's two lanes), top = sup secondary, adc smallest.
 */
export const FULL_DRAFT_LANE_WEIGHTS: Record<EnemyLane, number> = {
  middle: 1.0,
  jungle: 1.0,
  top: 0.4,
  support: 0.4,
  bottom: 0.25,
};

export interface RankOpts {
  snap: Snapshot;
  mids: AllyChamp[];
  jgs: AllyChamp[];
  enemyMidKey?: number;
  enemyJgKey?: number;
  mode: Mode;
  weight: number; // 0..100, 100 = pure stats
  enabledMidKeys?: Set<number>; // ally pool filter; default = all
  enabledJgKeys?: Set<number>;
  metaMidKeys?: Set<number>;    // restrict blind-pick meta pool to these enemy mids
  metaJgKeys?: Set<number>;     // restrict blind-pick meta pool to these enemy junglers
  /** When true, score against all 5 enemy lanes via FULL_DRAFT_LANE_WEIGHTS. */
  fullDraft?: boolean;
  /** Required when fullDraft = true. Sparse map of enemy picks per lane. */
  enemiesByLane?: Partial<Record<EnemyLane, number>>;
  /** Exclude these enemy champion ids from all duo recommendations. */
  enemyKeys?: Set<number>;
  /**
   * Per-champion comfort rating (1–10). Default 5 = neutral multiplier 1.0.
   * Multiplier = 0.5 + avgComfort/10 → range 0.6–1.5.
   */
  comfortByKey?: Record<number, number>;
  /**
   * Ally teammates already drafted (top, bottom/ADC, support).
   * Key = EnemyLane ("top" | "bottom" | "support"), value = champion key.
   * Synergy with these picks is factored in using FULL_DRAFT_LANE_WEIGHTS.
   */
  allyDraft?: Partial<Record<EnemyLane, number>>;
}

/**
 * Build the ranked list of duos. When neither enemy is selected, blind-pick
 * scoring is used (expected WR across the meta − polarization penalty).
 */
export function rankDuos(opts: RankOpts): DuoBreakdown[] {
  const { snap, mids, jgs, enemyMidKey, enemyJgKey, mode, weight, enabledMidKeys, enabledJgKeys, metaMidKeys, metaJgKeys } = opts;
  const W = Math.max(0, Math.min(100, weight)) / 100;
  const enemiesByLane = opts.enemiesByLane ?? {};
  const pickedLanes = ENEMY_LANES.filter(l => enemiesByLane[l] !== undefined);
  const fullDraftActive = !!opts.fullDraft && pickedLanes.length > 0;
  // In Full Draft mode the picked-keys set covers all 5 enemy lanes; otherwise
  // fall back to the legacy mid/jg keys.
  const enemyKeySet = new Set<number>(
    fullDraftActive
      ? pickedLanes.map(l => enemiesByLane[l]!).filter((k): k is number => typeof k === "number")
      : [enemyMidKey, enemyJgKey].filter((k): k is number => typeof k === "number"),
  );
  for (const key of opts.enemyKeys ?? []) enemyKeySet.add(key);
  const blindMode = !fullDraftActive && enemyMidKey === undefined && enemyJgKey === undefined;

  // Meta enemy pools (used in blind mode): cid -> total sample size across ally champs,
  // restricted to champions tagged as meta (matches the off-meta tag in the dropdowns).
  const metaEnemyMids = new Map<number, number>();
  const metaEnemyJgs = new Map<number, number>();
  if (blindMode) {
    for (const m of Object.values(snap.mids)) for (const c of m.counterSame) {
      if (metaMidKeys && !metaMidKeys.has(c.cid)) continue;
      metaEnemyMids.set(c.cid, (metaEnemyMids.get(c.cid) ?? 0) + c.n);
    }
    for (const j of Object.values(snap.jgs)) for (const c of j.counterSame) {
      if (metaJgKeys && !metaJgKeys.has(c.cid)) continue;
      metaEnemyJgs.set(c.cid, (metaEnemyJgs.get(c.cid) ?? 0) + c.n);
    }
  }

  const out: DuoBreakdown[] = [];
  for (const m of mids) {
    if (enabledMidKeys && !enabledMidKeys.has(m.key)) continue;
    if (enemyKeySet.has(m.key)) continue;
    const ms = snap.mids[m.name];
    if (!ms) continue;

    for (const j of jgs) {
      if (enabledJgKeys && !enabledJgKeys.has(j.key)) continue;
      if (enemyKeySet.has(j.key)) continue;
      const js = snap.jgs[j.name];
      if (!js) continue;

      const d: DuoBreakdown = {
        midName: m.name, jgName: j.name, midKey: m.key, jgKey: j.key,
        combinedWr: 0, combinedDelta: 0,
        statsScore: 0, qualScore: 0, finalScore: 0,
        qualDescription: "", doubleCountered: false,
      };

      // Comfort multiplier: 0.5 + avgComfort/10 → neutral=1.0 at comfort=5, max=1.5, min=0.6
      const comfortMultiplier = 0.5 + (
        ((opts.comfortByKey?.[m.key] ?? 5) + (opts.comfortByKey?.[j.key] ?? 5)) / 20
      );

      // ===== Synergy is computed in both modes (independent of enemies) =====
      const sFromMid = findSE(ms.synergyOther, j.key);
      const sFromJg = findSE(js.synergyOther, m.key);
      if (sFromMid) d.synFromMid = { wr: sFromMid.wr, d2: sFromMid.d2, n: sFromMid.n };
      if (sFromJg)  d.synFromJg  = { wr: sFromJg.wr,  d2: sFromJg.d2,  n: sFromJg.n  };
      if (sFromMid && sFromJg) {
        const totalN = sFromMid.n + sFromJg.n || 1;
        d.synAvg = {
          wr: (sFromMid.wr * sFromMid.n + sFromJg.wr * sFromJg.n) / totalN,
          d2: (sFromMid.d2 * sFromMid.n + sFromJg.d2 * sFromJg.n) / totalN,
          n: totalN,
        };
      } else if (sFromMid) d.synAvg = { ...sFromMid };
      else if (sFromJg)  d.synAvg = { ...sFromJg };

      const baseMidWr = ms.champWr || 50;
      const baseJgWr  = js.champWr || 50;

      // ===== ALLY DRAFT SYNERGY (top / adc / support teammates already picked) =====
      // Weights mirror the full-draft lane importance: top=0.4, bottom=0.25, support=0.4
      const ALLY_DRAFT_ROLES: EnemyLane[] = ["top", "bottom", "support"];
      const allyDraftMap = opts.allyDraft ?? {};
      const allyWrParts: { v: number; w: number }[] = [];
      const allyD2Parts: { v: number; w: number }[] = [];
      for (const role of ALLY_DRAFT_ROLES) {
        const allyCid = allyDraftMap[role];
        if (allyCid === undefined) continue;
        const w = FULL_DRAFT_LANE_WEIGHTS[role];
        const midSyn = findSE(ms.synergyByLane?.[role] ?? [], allyCid);
        const jgSyn  = findSE(js.synergyByLane?.[role] ?? [], allyCid);
        const wrVals: number[] = [];
        const d2Vals: number[] = [];
        if (midSyn) { wrVals.push(midSyn.wr); d2Vals.push(midSyn.d2); }
        if (jgSyn)  { wrVals.push(jgSyn.wr);  d2Vals.push(jgSyn.d2);  }
        if (wrVals.length) {
          allyWrParts.push({ v: wrVals.reduce((a, b) => a + b) / wrVals.length, w });
          allyD2Parts.push({ v: d2Vals.reduce((a, b) => a + b) / d2Vals.length, w });
        }
      }
      if (allyWrParts.length) {
        d.allyDraftSynergyWr = weightedAvg(allyWrParts);
        d.allyDraftSynergyD2 = weightedAvg(allyD2Parts);
      }

      const q = getQualitative(m.name, j.name);
      d.qualScore = q.score;
      d.qualDescription = q.description;

      if (fullDraftActive) {
        // ============= FULL DRAFT PATH =============
        // For each picked enemy lane, pull both the mid champion's matchup vs that
        // enemy (from countersByLane[lane]) and the jg champion's matchup vs that
        // enemy. Combine the two sides equally to get a duo-vs-enemy WR/Δ2, then
        // aggregate across enemy lanes weighted by FULL_DRAFT_LANE_WEIGHTS.
        const matchups: FullDraftMatchup[] = [];
        let aggWrNum = 0, aggWrDen = 0, aggD2Num = 0, aggD2Den = 0;
        const wrParts: { v: number; w: number }[] = [];
        const d2Parts: { v: number; w: number }[] = [];
        const losses: number[] = [];

        for (const lane of pickedLanes) {
          const cid = enemiesByLane[lane]!;
          const lw = FULL_DRAFT_LANE_WEIGHTS[lane];
          const midRow = ms.countersByLane[lane]?.find(c => c.cid === cid);
          const jgRow  = js.countersByLane[lane]?.find(c => c.cid === cid);
          const entry: FullDraftMatchup = { enemyLane: lane, enemyCid: cid, laneWeight: lw };
          if (midRow) entry.midSide = { vsWr: midRow.vsWr, d2: midRow.d2, n: midRow.n };
          if (jgRow)  entry.jgSide  = { vsWr: jgRow.vsWr,  d2: jgRow.d2,  n: jgRow.n };

          const sides: { wr: number; d2: number }[] = [];
          if (midRow) sides.push({ wr: midRow.vsWr, d2: midRow.d2 });
          if (jgRow)  sides.push({ wr: jgRow.vsWr,  d2: jgRow.d2  });
          if (sides.length > 0) {
            const duoWr = sides.reduce((s, x) => s + x.wr, 0) / sides.length;
            const duoD2 = sides.reduce((s, x) => s + x.d2, 0) / sides.length;
            entry.duoVsWr = duoWr;
            entry.duoD2 = duoD2;
            aggWrNum += duoWr * lw; aggWrDen += lw;
            aggD2Num += duoD2 * lw; aggD2Den += lw;
            wrParts.push({ v: duoWr, w: lw });
            d2Parts.push({ v: duoD2, w: lw });
            // Hard counter detection: weight the threshold by lane importance —
            // a primary-lane Δ2 ≤ -1.5 is much more concerning than off-lane.
            if (duoD2 <= -1.5 && lw >= 0.6) losses.push(1);
          }
          matchups.push(entry);
        }

        const expectedWr = aggWrDen ? aggWrNum / aggWrDen : (baseMidWr + baseJgWr) / 2;
        const expectedD2 = aggD2Den ? aggD2Num / aggD2Den : 0;
        d.fullDraft = {
          matchups,
          expectedWr,
          expectedD2,
          totalLaneWeight: aggWrDen,
        };

        if (d.synAvg) { wrParts.push({ v: d.synAvg.wr, w: 0.7 }); d2Parts.push({ v: d.synAvg.d2, w: 0.7 }); }
        if (allyWrParts.length) { wrParts.push(...allyWrParts); d2Parts.push(...allyD2Parts); }
        wrParts.push({ v: (baseMidWr + baseJgWr) / 2, w: 0.3 });

        d.combinedWr = weightedAvg(wrParts);
        d.combinedDelta = d2Parts.length ? weightedAvg(d2Parts) : 0;

        const statsRaw = mode === "winrate" ? d.combinedWr : 50 + d.combinedDelta;
        d.statsScore = clamp((statsRaw - 42) * (100 / 16), 0, 100);
        d.finalScore = clamp((W * d.statsScore + (1 - W) * d.qualScore) * comfortMultiplier, 0, 100);
        d.doubleCountered = losses.length >= 2;
      } else if (blindMode) {
        // ============= BLIND PICK PATH =============
        // Per-enemy duo expected WR/d2 across the meta pool, then aggregate weighted by popularity.
        const midSide = aggregateBlind(metaEnemyMids, ms.counterSame, js.counterCross, "mid");
        const jgSide  = aggregateBlind(metaEnemyJgs,  js.counterSame, ms.counterCross, "jg");

        // Combine the two enemy-lane expectations (equal weight).
        const expectedWr = (midSide.expectedWr + jgSide.expectedWr) / 2;
        const expectedD2 = (midSide.expectedD2 + jgSide.expectedD2) / 2;

        // Pool stddev across all considered matchups (both enemy lanes), weighted by popularity.
        const allDeltas = [...midSide.deltas, ...jgSide.deltas];
        const polarization = weightedStddev(allDeltas);
        const poolSize = midSide.entries.length + jgSide.entries.length;

        // Worst / best matchups (pull from both lanes, sort by d2)
        const sorted = [...midSide.entries, ...jgSide.entries]
          .filter(e => e.n >= 200) // ignore tiny samples
          .sort((a, b) => a.d2 - b.d2);
        const worstMatchups = sorted.slice(0, 3);
        const bestMatchups = sorted.slice(-3).reverse();

        const blind: BlindBreakdown = {
          expectedWrVsMids: midSide.expectedWr,
          expectedWrVsJgs: jgSide.expectedWr,
          expectedWr,
          expectedD2,
          polarization,
          worstMatchups,
          bestMatchups,
          poolSize,
        };
        d.blind = blind;

        // Composite WR / delta surfaced on the row (also incorporates synergy + base WR anchor).
        const wrParts: { v: number; w: number }[] = [
          { v: expectedWr, w: 1.6 },
          { v: (baseMidWr + baseJgWr) / 2, w: 0.3 },
        ];
        const d2Parts: { v: number; w: number }[] = [{ v: expectedD2, w: 1.6 }];
        if (d.synAvg) { wrParts.push({ v: d.synAvg.wr, w: 0.7 }); d2Parts.push({ v: d.synAvg.d2, w: 0.7 }); }
        if (allyWrParts.length) { wrParts.push(...allyWrParts); d2Parts.push(...allyD2Parts); }
        d.combinedWr = weightedAvg(wrParts);
        d.combinedDelta = weightedAvg(d2Parts);

        // Stats score: penalize polarization. Lambda 0.5 d2-units per stddev.
        const penalty = 0.5 * polarization;
        const statsRaw = mode === "winrate"
          ? d.combinedWr - penalty
          : 50 + d.combinedDelta - penalty;
        d.statsScore = clamp((statsRaw - 42) * (100 / 16), 0, 100);

        d.finalScore = clamp((W * d.statsScore + (1 - W) * d.qualScore) * comfortMultiplier, 0, 100);
        d.doubleCountered = false;
      } else {
        // ============= ENEMY-AWARE PATH (unchanged behavior) =============
        if (enemyMidKey !== undefined) {
          const a = findCE(ms.counterSame,  enemyMidKey);
          const b = findCE(js.counterCross, enemyMidKey);
          if (a) d.midVsEnemyMid = { vsWr: a.vsWr, d2: a.d2, n: a.n };
          if (b) d.jgVsEnemyMid  = { vsWr: b.vsWr, d2: b.d2, n: b.n };
        }
        if (enemyJgKey !== undefined) {
          const a = findCE(js.counterSame,  enemyJgKey);
          const b = findCE(ms.counterCross, enemyJgKey);
          if (a) d.jgVsEnemyJg  = { vsWr: a.vsWr, d2: a.d2, n: a.n };
          if (b) d.midVsEnemyJg = { vsWr: b.vsWr, d2: b.d2, n: b.n };
        }

        const wrParts: { v: number; w: number }[] = [];
        const d2Parts: { v: number; w: number }[] = [];

        if (d.midVsEnemyMid) { wrParts.push({ v: d.midVsEnemyMid.vsWr, w: 1.0 }); d2Parts.push({ v: d.midVsEnemyMid.d2, w: 1.0 }); }
        else if (enemyMidKey !== undefined) wrParts.push({ v: baseMidWr, w: 0.5 });

        if (d.jgVsEnemyJg)  { wrParts.push({ v: d.jgVsEnemyJg.vsWr,  w: 1.0 }); d2Parts.push({ v: d.jgVsEnemyJg.d2,  w: 1.0 }); }
        else if (enemyJgKey !== undefined) wrParts.push({ v: baseJgWr, w: 0.5 });

        if (d.midVsEnemyJg) { wrParts.push({ v: d.midVsEnemyJg.vsWr, w: 0.4 }); d2Parts.push({ v: d.midVsEnemyJg.d2, w: 0.4 }); }
        if (d.jgVsEnemyMid) { wrParts.push({ v: d.jgVsEnemyMid.vsWr, w: 0.4 }); d2Parts.push({ v: d.jgVsEnemyMid.d2, w: 0.4 }); }

        if (d.synAvg) { wrParts.push({ v: d.synAvg.wr, w: 0.7 }); d2Parts.push({ v: d.synAvg.d2, w: 0.7 }); }
        if (allyWrParts.length) { wrParts.push(...allyWrParts); d2Parts.push(...allyD2Parts); }
        wrParts.push({ v: (baseMidWr + baseJgWr) / 2, w: 0.3 });

        d.combinedWr = weightedAvg(wrParts);
        d.combinedDelta = d2Parts.length ? weightedAvg(d2Parts) : 0;

        const statsRaw = mode === "winrate" ? d.combinedWr : 50 + d.combinedDelta;
        d.statsScore = clamp((statsRaw - 42) * (100 / 16), 0, 100);

        d.finalScore = clamp((W * d.statsScore + (1 - W) * d.qualScore) * comfortMultiplier, 0, 100);

        const losses: number[] = [];
        if (d.midVsEnemyMid && d.midVsEnemyMid.d2 <= -1.5) losses.push(1);
        if (d.jgVsEnemyMid  && d.jgVsEnemyMid.d2  <= -1.5) losses.push(1);
        if (d.midVsEnemyJg  && d.midVsEnemyJg.d2  <= -1.5) losses.push(1);
        if (d.jgVsEnemyJg   && d.jgVsEnemyJg.d2   <= -1.5) losses.push(1);
        d.doubleCountered = losses.length >= 2;
      }

      out.push(d);
    }
  }

  out.sort((a, b) => mode === "delta" ? b.combinedDelta - a.combinedDelta : b.finalScore - a.finalScore);
  return out;
}

/**
 * For each enemy in `metaPool`, compute the duo's expected WR/Δ2 against that enemy
 * (heavy weight on same-lane matchup, light weight on cross-lane), then aggregate
 * weighted by enemy popularity. Returns aggregate plus per-enemy entries for
 * polarization analysis and best/worst lookup.
 */
function aggregateBlind(
  metaPool: Map<number, number>,
  sameLaneCounters: CounterEntry[],
  crossLaneCounters: CounterEntry[],
  laneTag: "mid" | "jg",
) {
  const sameMap = new Map(sameLaneCounters.map(c => [c.cid, c]));
  const crossMap = new Map(crossLaneCounters.map(c => [c.cid, c]));

  const entries: BlindMatchup[] = [];
  const deltas: { v: number; w: number }[] = [];
  let wrNum = 0, wrDen = 0, d2Num = 0, d2Den = 0;

  for (const [cid, popularity] of metaPool.entries()) {
    // metaPool is already filtered to meta champs upstream — no extra threshold needed.
    const same = sameMap.get(cid);
    const cross = crossMap.get(cid);
    // Same-lane matchup is the dominant signal; cross-lane gives a secondary nudge.
    const wrParts: { v: number; w: number }[] = [];
    const dParts: { v: number; w: number }[] = [];
    if (same)  { wrParts.push({ v: same.vsWr,  w: 1.0 }); dParts.push({ v: same.d2,  w: 1.0 }); }
    if (cross) { wrParts.push({ v: cross.vsWr, w: 0.4 }); dParts.push({ v: cross.d2, w: 0.4 }); }
    if (wrParts.length === 0) continue;
    const duoVsX_wr = weightedAvg(wrParts);
    const duoVsX_d2 = weightedAvg(dParts);

    wrNum += duoVsX_wr * popularity; wrDen += popularity;
    d2Num += duoVsX_d2 * popularity; d2Den += popularity;

    deltas.push({ v: duoVsX_d2, w: popularity });
    entries.push({ cid, lane: laneTag, vsWr: duoVsX_wr, d2: duoVsX_d2, n: popularity });
  }

  return {
    expectedWr: wrDen ? wrNum / wrDen : 50,
    expectedD2: d2Den ? d2Num / d2Den : 0,
    deltas,
    entries,
  };
}

function weightedAvg(parts: { v: number; w: number }[]): number {
  let n = 0, d = 0;
  for (const p of parts) { n += p.v * p.w; d += p.w; }
  return d ? n / d : 0;
}
function weightedStddev(parts: { v: number; w: number }[]): number {
  if (parts.length === 0) return 0;
  const mean = weightedAvg(parts);
  let n = 0, d = 0;
  for (const p of parts) { n += p.w * (p.v - mean) ** 2; d += p.w; }
  return d ? Math.sqrt(n / d) : 0;
}
function clamp(v: number, lo: number, hi: number) { return Math.max(lo, Math.min(hi, v)); }

/* ============================================================
 * Solo-lane direct matchup ranker
 * ============================================================
 * For when the mid and jungle are playing independently of each other.
 * Ranks the enabled ally pool against the chosen enemy *in the same lane only*
 * (no cross-lane, no synergy). Pure 1v1 counter data.
 */

export interface SoloPick {
  key: number;
  name: string;
  vsWr: number;
  d2: number;
  n: number;
  baseWr: number;
}

export interface SoloOpts {
  snap: Snapshot;
  allies: AllyChamp[];
  enemyKey: number;
  lane: "mid" | "jg";
  enabledKeys: Set<number>;
  mode: Mode;
}

export function rankSolo(opts: SoloOpts): SoloPick[] {
  const { snap, allies, enemyKey, lane, enabledKeys, mode } = opts;
  const src = lane === "mid" ? snap.mids : snap.jgs;
  const out: SoloPick[] = [];

  for (const a of allies) {
    if (!enabledKeys.has(a.key)) continue;
    if (a.key === enemyKey) continue;
    const page = src[a.name];
    if (!page) continue;
    const c = page.counterSame.find(x => x.cid === enemyKey);
    if (!c) continue;
    out.push({
      key: a.key,
      name: a.name,
      vsWr: c.vsWr,
      d2: c.d2,
      n: c.n,
      baseWr: page.champWr || 50,
    });
  }
  out.sort((a, b) => mode === "winrate" ? b.vsWr - a.vsWr : b.d2 - a.d2);
  return out;
}

/* ============================================================
 * Ban recommendations
 * ============================================================
 * For each meta enemy champion, compute the average Δ2 their pick imposes
 * on the user's enabled ally pool. Most-negative Δ2 = biggest threat = ban.
 * Same-lane matchup is weighted heaviest (1.0); cross-lane gets 0.4.
 */

export interface BanRecommendation {
  cid: number;
  lane: "mid" | "jg";
  avgD2: number;        // most negative = worst for the user
  avgVsWr: number;      // average winrate of our duos when this enemy is on the other team
  worstAlly: { name: string; d2: number; lane: "mid" | "jg" } | null;
  popularity: number;   // sum of n across our ally pages (proxy for how often you'll see them)
}

export interface BanOpts {
  snap: Snapshot;
  mids: AllyChamp[];
  jgs: AllyChamp[];
  enabledMidKeys: Set<number>;
  enabledJgKeys: Set<number>;
  metaMidKeys?: Set<number>;
  metaJgKeys?: Set<number>;
  topN?: number;
}

export function recommendBans(opts: BanOpts): BanRecommendation[] {
  const { snap, mids, jgs, enabledMidKeys, enabledJgKeys, metaMidKeys, metaJgKeys, topN = 5 } = opts;

  const enabledMids = mids.filter(m => enabledMidKeys.has(m.key));
  const enabledJgs  = jgs.filter(j => enabledJgKeys.has(j.key));
  if (enabledMids.length === 0 || enabledJgs.length === 0) return [];

  // Build the candidate enemy lists from our ally counter pages, restricted to meta.
  const enemyMidPop = new Map<number, number>();
  const enemyJgPop = new Map<number, number>();
  for (const m of enabledMids) {
    const ms = snap.mids[m.name]; if (!ms) continue;
    for (const c of ms.counterSame)  { if (!metaMidKeys || metaMidKeys.has(c.cid)) enemyMidPop.set(c.cid, (enemyMidPop.get(c.cid) ?? 0) + c.n); }
  }
  for (const j of enabledJgs) {
    const js = snap.jgs[j.name]; if (!js) continue;
    for (const c of js.counterSame) { if (!metaJgKeys || metaJgKeys.has(c.cid)) enemyJgPop.set(c.cid, (enemyJgPop.get(c.cid) ?? 0) + c.n); }
  }

  const out: BanRecommendation[] = [];

  // Enemy mids: damage assessed against enabled allies (same-lane mids weight 1.0, cross jg weight 0.4)
  for (const [cid, popularity] of enemyMidPop.entries()) {
    const samples: { name: string; lane: "mid" | "jg"; d2: number; vsWr: number; w: number }[] = [];
    for (const m of enabledMids) {
      const c = snap.mids[m.name]?.counterSame.find(x => x.cid === cid);
      if (c) samples.push({ name: m.name, lane: "mid", d2: c.d2, vsWr: c.vsWr, w: 1.0 });
    }
    for (const j of enabledJgs) {
      const c = snap.jgs[j.name]?.counterCross.find(x => x.cid === cid);
      if (c) samples.push({ name: j.name, lane: "jg", d2: c.d2, vsWr: c.vsWr, w: 0.4 });
    }
    if (samples.length === 0) continue;
    const avgD2 = weightedAvg(samples.map(s => ({ v: s.d2, w: s.w })));
    const avgVsWr = weightedAvg(samples.map(s => ({ v: s.vsWr, w: s.w })));
    const worst = samples.slice().sort((a, b) => a.d2 - b.d2)[0];
    out.push({ cid, lane: "mid", avgD2, avgVsWr, worstAlly: { name: worst.name, d2: worst.d2, lane: worst.lane }, popularity });
  }

  // Enemy jgs: same logic, swap the weighting
  for (const [cid, popularity] of enemyJgPop.entries()) {
    const samples: { name: string; lane: "mid" | "jg"; d2: number; vsWr: number; w: number }[] = [];
    for (const j of enabledJgs) {
      const c = snap.jgs[j.name]?.counterSame.find(x => x.cid === cid);
      if (c) samples.push({ name: j.name, lane: "jg", d2: c.d2, vsWr: c.vsWr, w: 1.0 });
    }
    for (const m of enabledMids) {
      const c = snap.mids[m.name]?.counterCross.find(x => x.cid === cid);
      if (c) samples.push({ name: m.name, lane: "mid", d2: c.d2, vsWr: c.vsWr, w: 0.4 });
    }
    if (samples.length === 0) continue;
    const avgD2 = weightedAvg(samples.map(s => ({ v: s.d2, w: s.w })));
    const avgVsWr = weightedAvg(samples.map(s => ({ v: s.vsWr, w: s.w })));
    const worst = samples.slice().sort((a, b) => a.d2 - b.d2)[0];
    out.push({ cid, lane: "jg", avgD2, avgVsWr, worstAlly: { name: worst.name, d2: worst.d2, lane: worst.lane }, popularity });
  }

  // Most negative avgD2 first = biggest ban target.
  out.sort((a, b) => a.avgD2 - b.avgD2);
  return out.slice(0, topN);
}

/* ============================================================
 * Solo-mode multi-role ranker
 * ============================================================
 * For when a single player (mid OR jg) is solo-queueing and wants the best
 * pick across up to 5 enemy picks (one per role). Uses lane weights to bias
 * toward the matchups that matter most for that role.
 *
 * Mid lane priority (own lane > nearby > far): mid > jg ≥ top > sup > adc.
 * Jg priority (own lane > flexes > backline): jg > mid = top > sup > adc.
 */

export const MID_LANE_WEIGHTS: Record<EnemyLane, number> = {
  middle: 1.0,
  jungle: 0.6,
  top: 0.5,
  support: 0.25,
  bottom: 0.15,
};
export const JG_LANE_WEIGHTS: Record<EnemyLane, number> = {
  jungle: 1.0,
  middle: 0.6,
  top: 0.6,
  support: 0.3,
  bottom: 0.2,
};

export interface SoloMatchup {
  enemyLane: EnemyLane;
  enemyCid: number;
  vsWr: number;
  d2: number;
  n: number;
  laneWeight: number;
}

export interface SoloRanking {
  key: number;
  name: string;
  baseWr: number;

  /** Set when at least one enemy is picked. */
  matchups: SoloMatchup[];
  /** Lane-weighted expected WR vs the picked enemies. */
  expectedWr: number;
  /** Lane-weighted expected Δ2 vs the picked enemies. */
  expectedD2: number;
  /** Sum of lane weights × sample size — confidence proxy. */
  confidence: number;

  /** Set in blind mode (no enemies picked) — expected WR across same-lane meta pool. */
  blindExpectedWr?: number;
  blindExpectedD2?: number;
  blindPolarization?: number;
  /** Bottom and top 3 same-lane matchups against meta pool, blind mode only. */
  blindWorst?: { cid: number; vsWr: number; d2: number; n: number }[];
  blindBest?: { cid: number; vsWr: number; d2: number; n: number }[];

  /** Composite score 0-100 for sort ranking. */
  score: number;
}

export interface SoloModeOpts {
  snap: Snapshot;
  allies: AllyChamp[];
  lane: "mid" | "jg";
  enemies: Partial<Record<EnemyLane, number>>; // sparse; up to 5 keys
  enabledKeys: Set<number>;
  mode: Mode;
  /** Same-lane meta pool, used for blind-pick expected WR (when no enemies picked). */
  metaSameLane?: Set<number>;
  /**
   * Per-champion comfort rating (1–10). Default 5 = neutral multiplier 1.0.
   * Multiplier = 0.5 + comfort/10 → range 0.6–1.5.
   */
  comfortByKey?: Record<number, number>;
}

export function rankSoloMode(opts: SoloModeOpts): SoloRanking[] {
  const { snap, allies, lane, enemies, enabledKeys, mode, metaSameLane } = opts;
  const src = lane === "mid" ? snap.mids : snap.jgs;
  const ownLane: EnemyLane = lane === "mid" ? "middle" : "jungle";
  const weights = lane === "mid" ? MID_LANE_WEIGHTS : JG_LANE_WEIGHTS;

  const pickedEntries = (Object.entries(enemies) as [EnemyLane, number | undefined][])
    .filter((e): e is [EnemyLane, number] => typeof e[1] === "number");
  const blind = pickedEntries.length === 0;

  const out: SoloRanking[] = [];
  for (const a of allies) {
    if (!enabledKeys.has(a.key)) continue;
    // Drop ally if it matches any enemy pick on its own lane
    if (pickedEntries.some(([_, cid]) => cid === a.key)) continue;
    const page = src[a.name];
    if (!page) continue;

    const matchups: SoloMatchup[] = [];
    let wrNum = 0, wrDen = 0, d2Num = 0, d2Den = 0, conf = 0;

    for (const [enemyLane, cid] of pickedEntries) {
      const c = page.countersByLane[enemyLane]?.find(x => x.cid === cid);
      if (!c) continue;
      const w = weights[enemyLane];
      matchups.push({ enemyLane, enemyCid: cid, vsWr: c.vsWr, d2: c.d2, n: c.n, laneWeight: w });
      wrNum += c.vsWr * w; wrDen += w;
      d2Num += c.d2 * w;  d2Den += w;
      conf += w * c.n;
    }

    const expectedWr = wrDen ? wrNum / wrDen : page.champWr || 50;
    const expectedD2 = d2Den ? d2Num / d2Den : 0;

    const r: SoloRanking = {
      key: a.key,
      name: a.name,
      baseWr: page.champWr || 50,
      matchups,
      expectedWr,
      expectedD2,
      confidence: conf,
      score: 0,
    };

    if (blind) {
      const same = page.countersByLane[ownLane] ?? [];
      const filtered = metaSameLane ? same.filter(c => metaSameLane.has(c.cid)) : same;
      const popWeighted = filtered.map(c => ({ v: c.vsWr, w: c.n }));
      const d2Weighted = filtered.map(c => ({ v: c.d2, w: c.n }));
      const bWr = weightedAvg(popWeighted) || page.champWr || 50;
      const bD2 = weightedAvg(d2Weighted);
      const pol = weightedStddev(d2Weighted);
      const usable = filtered.filter(c => c.n >= 200).slice().sort((x, y) => x.d2 - y.d2);
      r.blindExpectedWr = bWr;
      r.blindExpectedD2 = bD2;
      r.blindPolarization = pol;
      r.blindWorst = usable.slice(0, 3).map(c => ({ cid: c.cid, vsWr: c.vsWr, d2: c.d2, n: c.n }));
      r.blindBest = usable.slice(-3).reverse().map(c => ({ cid: c.cid, vsWr: c.vsWr, d2: c.d2, n: c.n }));

      const raw = mode === "winrate" ? bWr - 0.4 * pol : 50 + bD2 - 0.4 * pol;
      r.score = clamp((raw - 42) * (100 / 16), 0, 100);
    } else {
      const raw = mode === "winrate" ? expectedWr : 50 + expectedD2;
      r.score = clamp((raw - 42) * (100 / 16), 0, 100);
    }

    // Apply comfort multiplier: 0.5 + comfort/10 → neutral=1.0 at comfort=5
    const comfortMul = 0.5 + (opts.comfortByKey?.[a.key] ?? 5) / 10;
    r.score = clamp(r.score * comfortMul, 0, 100);

    out.push(r);
  }
  out.sort((a, b) => b.score - a.score);
  return out;
}
