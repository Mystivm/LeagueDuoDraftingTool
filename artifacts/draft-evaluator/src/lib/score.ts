import type { Snapshot, CounterEntry, SynergyEntry } from "./lolalytics";
import { ALLY_MIDS, ALLY_JGS, getQualitative } from "./data";

export type Mode = "winrate" | "delta";

export interface DuoBreakdown {
  midName: string;
  jgName: string;
  midKey: number;
  jgKey: number;

  // Matchup numbers (vs picked enemies). Each can be undefined if no data.
  midVsEnemyMid?: { vsWr: number; d2: number; n: number };
  jgVsEnemyJg?: { vsWr: number; d2: number; n: number };
  midVsEnemyJg?: { vsWr: number; d2: number; n: number };
  jgVsEnemyMid?: { vsWr: number; d2: number; n: number };

  // Synergy from BOTH sources (mid's team page lookup of jg, and jg's team page lookup of mid)
  synFromMid?: { wr: number; d2: number; n: number };
  synFromJg?: { wr: number; d2: number; n: number };
  synAvg?: { wr: number; d2: number; n: number };

  // Composite ally pair winrate (combining the 4 enemy matchups + base champion winrates)
  combinedWr: number;
  combinedDelta: number;

  // Final ranking score
  statsScore: number;
  qualScore: number;
  finalScore: number;

  qualDescription: string;
  doubleCountered: boolean;
}

const findCE = (arr: CounterEntry[], cid: number) => arr.find(c => c.cid === cid);
const findSE = (arr: SynergyEntry[], cid: number) => arr.find(s => s.cid === cid);

/**
 * Build the ranked list of duos for a given enemy selection.
 * Excludes ally champions that the enemy picked (allies cannot be on both teams).
 *
 * weight (0..100): 100 = pure stats, 0 = pure qualitative.
 */
export function rankDuos(opts: {
  snap: Snapshot;
  enemyMidKey?: number;
  enemyJgKey?: number;
  mode: Mode;
  weight: number;
}): DuoBreakdown[] {
  const { snap, enemyMidKey, enemyJgKey, mode, weight } = opts;
  const W = Math.max(0, Math.min(100, weight)) / 100;

  const out: DuoBreakdown[] = [];
  for (const m of ALLY_MIDS) {
    if (enemyMidKey === m.key || enemyJgKey === m.key) continue; // mirror exclusion
    const ms = snap.mids[m.name];
    if (!ms) continue;

    for (const j of ALLY_JGS) {
      if (enemyMidKey === j.key || enemyJgKey === j.key) continue;
      const js = snap.jgs[j.name];
      if (!js) continue;

      const d: DuoBreakdown = {
        midName: m.name, jgName: j.name, midKey: m.key, jgKey: j.key,
        combinedWr: 0, combinedDelta: 0,
        statsScore: 0, qualScore: 0, finalScore: 0,
        qualDescription: "", doubleCountered: false,
      };

      // matchups
      if (enemyMidKey !== undefined) {
        const a = findCE(ms.counterSame, enemyMidKey);
        const b = findCE(js.counterCross, enemyMidKey);
        if (a) d.midVsEnemyMid = { vsWr: a.vsWr, d2: a.d2, n: a.n };
        if (b) d.jgVsEnemyMid = { vsWr: b.vsWr, d2: b.d2, n: b.n };
      }
      if (enemyJgKey !== undefined) {
        const a = findCE(js.counterSame, enemyJgKey);
        const b = findCE(ms.counterCross, enemyJgKey);
        if (a) d.jgVsEnemyJg = { vsWr: a.vsWr, d2: a.d2, n: a.n };
        if (b) d.midVsEnemyJg = { vsWr: b.vsWr, d2: b.d2, n: b.n };
      }

      // synergies (both sources)
      const sFromMid = findSE(ms.synergyOther, j.key);
      const sFromJg = findSE(js.synergyOther, m.key);
      if (sFromMid) d.synFromMid = { wr: sFromMid.wr, d2: sFromMid.d2, n: sFromMid.n };
      if (sFromJg) d.synFromJg = { wr: sFromJg.wr, d2: sFromJg.d2, n: sFromJg.n };
      if (sFromMid && sFromJg) {
        const totalN = sFromMid.n + sFromJg.n || 1;
        d.synAvg = {
          wr: (sFromMid.wr * sFromMid.n + sFromJg.wr * sFromJg.n) / totalN,
          d2: (sFromMid.d2 * sFromMid.n + sFromJg.d2 * sFromJg.n) / totalN,
          n: totalN,
        };
      } else if (sFromMid) {
        d.synAvg = { ...sFromMid };
      } else if (sFromJg) {
        d.synAvg = { ...sFromJg };
      }

      // ----- Combined Winrate / Delta -----
      // Heavy weight on direct matchups (mid-vs-mid, jg-vs-jg) and synergy.
      // Lighter weight on cross-lane matchups (mid-vs-jg, jg-vs-mid).
      // Anchor to base champion winrates when no data.
      const wrParts: { v: number; w: number }[] = [];
      const d2Parts: { v: number; w: number }[] = [];

      const baseMidWr = ms.champWr || 50;
      const baseJgWr  = js.champWr || 50;

      // direct matchups (weight 1.0 each)
      if (d.midVsEnemyMid) { wrParts.push({ v: d.midVsEnemyMid.vsWr, w: 1.0 }); d2Parts.push({ v: d.midVsEnemyMid.d2, w: 1.0 }); }
      else if (enemyMidKey !== undefined) wrParts.push({ v: baseMidWr, w: 0.5 });

      if (d.jgVsEnemyJg)  { wrParts.push({ v: d.jgVsEnemyJg.vsWr,  w: 1.0 }); d2Parts.push({ v: d.jgVsEnemyJg.d2,  w: 1.0 }); }
      else if (enemyJgKey !== undefined) wrParts.push({ v: baseJgWr, w: 0.5 });

      // cross matchups (weight 0.4 each — user wants these to count less)
      if (d.midVsEnemyJg) { wrParts.push({ v: d.midVsEnemyJg.vsWr, w: 0.4 }); d2Parts.push({ v: d.midVsEnemyJg.d2, w: 0.4 }); }
      if (d.jgVsEnemyMid) { wrParts.push({ v: d.jgVsEnemyMid.vsWr, w: 0.4 }); d2Parts.push({ v: d.jgVsEnemyMid.d2, w: 0.4 }); }

      // synergy boost (weight 0.7)
      if (d.synAvg) { wrParts.push({ v: d.synAvg.wr, w: 0.7 }); d2Parts.push({ v: d.synAvg.d2, w: 0.7 }); }

      // anchor with base champ winrates (light)
      wrParts.push({ v: (baseMidWr + baseJgWr) / 2, w: 0.3 });

      d.combinedWr = weightedAvg(wrParts);
      d.combinedDelta = d2Parts.length ? weightedAvg(d2Parts) : 0;

      // ----- Stats score (0..100) -----
      const statsRaw = mode === "winrate"
        ? d.combinedWr            // ~45..55
        : 50 + d.combinedDelta;   // d2 typically -5..+5 — center it on 50
      d.statsScore = clamp((statsRaw - 42) * (100 / 16), 0, 100); // map ~42-58 -> 0-100

      // ----- Qualitative -----
      const q = getQualitative(m.name, j.name);
      d.qualScore = q.score;
      d.qualDescription = q.description;

      d.finalScore = W * d.statsScore + (1 - W) * d.qualScore;

      // double-counter warning: both ally champs losing notably to an enemy pick
      const losses: number[] = [];
      if (d.midVsEnemyMid && d.midVsEnemyMid.d2 <= -1.5) losses.push(1);
      if (d.jgVsEnemyMid && d.jgVsEnemyMid.d2 <= -1.5) losses.push(1);
      if (d.midVsEnemyJg && d.midVsEnemyJg.d2 <= -1.5) losses.push(1);
      if (d.jgVsEnemyJg && d.jgVsEnemyJg.d2 <= -1.5) losses.push(1);
      d.doubleCountered = losses.length >= 2;

      out.push(d);
    }
  }

  out.sort((a, b) => b.finalScore - a.finalScore);
  return out;
}

function weightedAvg(parts: { v: number; w: number }[]): number {
  let n = 0, d = 0;
  for (const p of parts) { n += p.v * p.w; d += p.w; }
  return d ? n / d : 0;
}
function clamp(v: number, lo: number, hi: number) { return Math.max(lo, Math.min(hi, v)); }
