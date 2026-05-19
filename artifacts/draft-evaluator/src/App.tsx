import { useEffect, useMemo, useState, useCallback, useRef } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/toaster";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useToast } from "@/hooks/use-toast";
import { Loader2, RefreshCw, Swords, Database, Users } from "lucide-react";
import {
  fetchFullSnapshot, fetchMissingChamps, getChampDB, loadCache, saveCache, getDDragonVersion,
  ENEMY_LANES, LANE_LABEL,
  type DDragonChamp, type Snapshot, type EnemyLane,
} from "@/lib/lolalytics";
import {
  DEFAULT_ALLY_MIDS, DEFAULT_ALLY_JGS,
  loadPoolCache, savePoolCache,
  PATCHES, getCurrentPatch,
  type PatchValue, type AllyChamp,
} from "@/lib/data";
import { rankDuos, rankSolo, rankSoloMode, type Mode } from "@/lib/score";
import { EnemySelect } from "@/components/EnemySelect";
import { DuoCard } from "@/components/DuoCard";
import { SoloLanePanel } from "@/components/SoloLanePanel";
import { SoloModeView } from "@/components/SoloModeView";
import { AiDraftAnalysis } from "@/components/AiDraftAnalysis";
import { ChampionPoolPicker } from "@/components/ChampionPoolPicker";
import { cn } from "@/lib/utils";

const queryClient = new QueryClient();
const DRAFT_PREFS_KEY = "draft-evaluator:prefs:v2";

function loadDraftPrefs() {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(DRAFT_PREFS_KEY);
    return raw ? JSON.parse(raw) as {
      fullDraft?: boolean;
      enemiesByLane?: Partial<Record<EnemyLane, number>>;
      enabledMids?: number[];
      enabledJgs?: number[];
      comfortByKey?: Record<number, number>;
    } : null;
  } catch { return null; }
}

function Evaluator() {
  const { toast } = useToast();
  const [patch, setPatch] = useState<PatchValue>(getCurrentPatch());
  const [mode, setMode] = useState<Mode>("winrate");
  const [weight, setWeight] = useState(50);
  const [viewMode, setViewMode] = useState<"mid" | "duo" | "jg">("duo");
  const [fullDraft, setFullDraft] = useState(() => loadDraftPrefs()?.fullDraft ?? false);
  const [enemiesByLane, setEnemiesByLane] = useState<Partial<Record<EnemyLane, number>>>(
    () => loadDraftPrefs()?.enemiesByLane ?? {}
  );
  const enemyMid = enemiesByLane.middle;
  const enemyJg  = enemiesByLane.jungle;
  const setEnemyMid = (k: number | undefined) => setEnemiesByLane(prev => ({ ...prev, middle: k }));
  const setEnemyJg  = (k: number | undefined) => setEnemiesByLane(prev => ({ ...prev, jungle: k }));
  const setEnemyForLane = (lane: EnemyLane, k: number | undefined) =>
    setEnemiesByLane(prev => ({ ...prev, [lane]: k }));

  // ===== Ally Draft (top, adc, support teammates already picked) =====
  const [allyDraftByLane, setAllyDraftByLane] = useState<Partial<Record<EnemyLane, number>>>({});
  const setAllyForLane = (lane: EnemyLane, k: number | undefined) =>
    setAllyDraftByLane(prev => { const next = { ...prev }; if (k === undefined) delete next[lane]; else next[lane] = k; return next; });

  // ===== Champion Pool =====
  const savedPool = useMemo(() => loadPoolCache(), []);
  const [midPool, setMidPool] = useState<AllyChamp[]>(
    () => savedPool?.remember ? savedPool.mids : DEFAULT_ALLY_MIDS
  );
  const [jgPool, setJgPool] = useState<AllyChamp[]>(
    () => savedPool?.remember ? savedPool.jgs : DEFAULT_ALLY_JGS
  );
  const [rememberPool, setRememberPool] = useState(() => savedPool?.remember ?? false);
  const [poolPickerOpen, setPoolPickerOpen] = useState(false);

  // Enabled (toggle-able) subsets of the pool
  const [enabledMids, setEnabledMids] = useState<Set<number>>(() => {
    const saved = loadDraftPrefs()?.enabledMids;
    const initial = savedPool?.remember ? savedPool.mids : DEFAULT_ALLY_MIDS;
    if (saved?.length) {
      const initialKeys = new Set(initial.map(m => m.key));
      const filtered = saved.filter(k => initialKeys.has(k));
      if (filtered.length) return new Set(filtered);
    }
    return new Set(initial.map(m => m.key));
  });
  const [enabledJgs, setEnabledJgs] = useState<Set<number>>(() => {
    const saved = loadDraftPrefs()?.enabledJgs;
    const initial = savedPool?.remember ? savedPool.jgs : DEFAULT_ALLY_JGS;
    if (saved?.length) {
      const initialKeys = new Set(initial.map(j => j.key));
      const filtered = saved.filter(k => initialKeys.has(k));
      if (filtered.length) return new Set(filtered);
    }
    return new Set(initial.map(j => j.key));
  });

  const toggleAlly = (key: number, lane: "mid" | "jg") => {
    if (lane === "mid") {
      setEnabledMids(prev => {
        const next = new Set(prev);
        if (next.has(key)) next.delete(key); else next.add(key);
        return next;
      });
    } else {
      setEnabledJgs(prev => {
        const next = new Set(prev);
        if (next.has(key)) next.delete(key); else next.add(key);
        return next;
      });
    }
  };

  const allPoolChamps = useMemo(() => [
    ...midPool.map(c => ({ ...c, lane: "mid" as const })),
    ...jgPool.map(c => ({ ...c, lane: "jg" as const })),
  ], [midPool, jgPool]);

  const [comfortByKey, setComfortByKey] = useState<Record<number, number>>(() => {
    const saved = loadDraftPrefs()?.comfortByKey ?? {};
    const initial = [...(savedPool?.remember ? savedPool.mids : DEFAULT_ALLY_MIDS),
                     ...(savedPool?.remember ? savedPool.jgs  : DEFAULT_ALLY_JGS)];
    const defaults = Object.fromEntries(initial.map(c => [c.key, 5]));
    return { ...defaults, ...saved };
  });
  const setComfort = (key: number, val: number) =>
    setComfortByKey(prev => ({ ...prev, [key]: val }));

  // Persist preferences
  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(DRAFT_PREFS_KEY, JSON.stringify({
      fullDraft,
      enemiesByLane,
      enabledMids: [...enabledMids],
      enabledJgs:  [...enabledJgs],
      comfortByKey,
    }));
  }, [fullDraft, enemiesByLane, enabledMids, enabledJgs, comfortByKey]);

  const [champDB, setChampDB] = useState<Record<number, DDragonChamp>>({});
  const [snapshots, setSnapshots] = useState<Record<string, Snapshot>>({});
  const snapshotsRef = useRef(snapshots);
  useEffect(() => { snapshotsRef.current = snapshots; }, [snapshots]);

  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);

  // Bootstrap: load DDragon + cached snapshots
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const db = await getChampDB();
        if (cancelled) return;
        setChampDB(db);
        const cached = loadCache();
        if (cancelled) return;
        setSnapshots(cached);
      } catch (e: any) {
        setError(e?.message ?? "Failed to load champion database");
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // Fetch data for current patch if any pool champion is missing
  const doRefresh = useCallback(async (
    p: PatchValue,
    force: boolean,
    customMids?: AllyChamp[],
    customJgs?: AllyChamp[],
  ) => {
    const m = customMids ?? midPool;
    const j = customJgs ?? jgPool;
    setLoading(true); setError(null); setProgress({ done: 0, total: m.length + j.length });
    try {
      const existing = snapshotsRef.current[p];
      const snap = force || !existing
        ? await fetchFullSnapshot(p, m, j, (done, total) => setProgress({ done, total }))
        : await fetchMissingChamps(p, m, j, existing, (done, total) => setProgress({ done, total }));
      setSnapshots(prev => {
        const next = { ...prev, [p]: snap };
        saveCache(next);
        return next;
      });
      if (force) toast({
        title: "Data refreshed",
        description: `Re-scraped Lolalytics for patch=${p} at ${new Date().toLocaleTimeString()}.`,
      });
    } catch (e: any) {
      setError(e?.message ?? "Failed to fetch from Lolalytics");
    } finally {
      setLoading(false);
    }
  }, [midPool, jgPool, toast]);

  // Ensure data is loaded for the current patch / pool
  useEffect(() => {
    const existing = snapshots[patch];
    const midsMissing = midPool.filter(m => !existing?.mids[m.name]);
    const jgsMissing  = jgPool.filter(j => !existing?.jgs[j.name]);
    if (midsMissing.length > 0 || jgsMissing.length > 0) {
      void doRefresh(patch, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patch]);

  // Handle pool apply from the picker
  const handlePoolApply = useCallback(async (
    newMids: AllyChamp[],
    newJgs: AllyChamp[],
    remember: boolean,
  ) => {
    setMidPool(newMids);
    setJgPool(newJgs);
    setRememberPool(remember);
    savePoolCache(newMids, newJgs, remember);

    // Enable all champs in new pool (preserve disabled state for champs that remain)
    setEnabledMids(prev => {
      const next = new Set<number>();
      for (const m of newMids) {
        next.add(m.key); // default: enabled; keep explicitly disabled ones disabled
      }
      // Re-apply disabled state for champs that were already in the pool
      for (const m of newMids) {
        if (!prev.has(m.key)) next.delete(m.key); // was not enabled → keep disabled
      }
      // Simpler: just enable all new champs, keep existing ones as-is
      const result = new Set<number>();
      for (const m of newMids) result.add(m.key);
      return result; // enable all from new pool (clean slate)
    });
    setEnabledJgs(() => new Set(newJgs.map(j => j.key)));

    // Default comfort 5 for new champs
    setComfortByKey(prev => {
      const next = { ...prev };
      for (const m of newMids) if (next[m.key] === undefined) next[m.key] = 5;
      for (const j of newJgs) if (next[j.key] === undefined) next[j.key] = 5;
      return next;
    });

    setPoolPickerOpen(false);

    // Fetch data for any new champs not yet in the snapshot
    void doRefresh(patch, false, newMids, newJgs);
  }, [patch, doRefresh]);

  const snap = snapshots[patch];

  // Build per-lane enemy candidate & meta pools
  const { candidatesByLane, metaByLane } = useMemo(() => {
    const empty = {
      candidatesByLane: { top: [], jungle: [], middle: [], bottom: [], support: [] } as Record<EnemyLane, number[]>,
      metaByLane: { top: new Set<number>(), jungle: new Set<number>(), middle: new Set<number>(), bottom: new Set<number>(), support: new Set<number>() } as Record<EnemyLane, Set<number>>,
    };
    if (!snap) return empty;
    const popByLane: Record<EnemyLane, Map<number, number>> = {
      top: new Map(), jungle: new Map(), middle: new Map(), bottom: new Map(), support: new Map(),
    };
    const addAll = (entries: { cid: number; n: number }[], lane: EnemyLane) => {
      for (const c of entries) popByLane[lane].set(c.cid, (popByLane[lane].get(c.cid) ?? 0) + c.n);
    };
    for (const m of Object.values(snap.mids)) for (const lane of ENEMY_LANES) addAll(m.countersByLane[lane] ?? [], lane);
    for (const j of Object.values(snap.jgs))  for (const lane of ENEMY_LANES) addAll(j.countersByLane[lane] ?? [], lane);
    const candidatesByLane: Record<EnemyLane, number[]> = { top: [], jungle: [], middle: [], bottom: [], support: [] };
    const metaByLane: Record<EnemyLane, Set<number>> = { top: new Set(), jungle: new Set(), middle: new Set(), bottom: new Set(), support: new Set() };
    for (const lane of ENEMY_LANES) {
      candidatesByLane[lane] = [...popByLane[lane].keys()];
      const max = Math.max(...popByLane[lane].values(), 1);
      const cutoff = max * 0.05;
      metaByLane[lane] = new Set([...popByLane[lane].entries()].filter(([, n]) => n >= cutoff).map(([k]) => k));
    }
    return { candidatesByLane, metaByLane };
  }, [snap]);

  // All DDragon champion keys — used for ally draft pickers (any champ, any role)
  const allChampKeys = useMemo(() => Object.keys(champDB).map(Number), [champDB]);

  const filteredCandidatesByLane = useMemo<Record<EnemyLane, number[]>>(() => {
    const allPicked = new Set<number>(
      ENEMY_LANES.map(l => enemiesByLane[l]).filter((k): k is number => typeof k === "number")
    );
    const result = {} as Record<EnemyLane, number[]>;
    for (const lane of ENEMY_LANES) {
      const cur = enemiesByLane[lane];
      result[lane] = candidatesByLane[lane].filter(k => k === cur || !allPicked.has(k));
    }
    return result;
  }, [candidatesByLane, enemiesByLane]);

  const midCandidates = filteredCandidatesByLane.middle;
  const jgCandidates  = filteredCandidatesByLane.jungle;
  const metaMid = metaByLane.middle;
  const metaJg  = metaByLane.jungle;

  const duos = useMemo(() => {
    if (!snap) return [];
    const enemyKeys = new Set<number>(
      ENEMY_LANES.map(l => enemiesByLane[l]).filter((k): k is number => typeof k === "number")
    );
    return rankDuos({
      snap, mids: midPool, jgs: jgPool,
      enemyMidKey: enemyMid, enemyJgKey: enemyJg,
      mode, weight,
      enabledMidKeys: enabledMids,
      enabledJgKeys:  enabledJgs,
      metaMidKeys:    metaMid,
      metaJgKeys:     metaJg,
      fullDraft, enemiesByLane, enemyKeys, comfortByKey,
      allyDraft: allyDraftByLane,
    });
  }, [snap, midPool, jgPool, enemyMid, enemyJg, mode, weight, enabledMids, enabledJgs, metaMid, metaJg, fullDraft, enemiesByLane, comfortByKey, allyDraftByLane]);

  const anyEnemyPicked = ENEMY_LANES.some(l => enemiesByLane[l] !== undefined);
  const blindMode = fullDraft ? !anyEnemyPicked : (enemyMid === undefined && enemyJg === undefined);

  const selectedEnemyNames = useMemo(() => {
    const lanes = fullDraft ? ENEMY_LANES : (["middle", "jungle"] as EnemyLane[]);
    return lanes
      .map(l => enemiesByLane[l])
      .filter((k): k is number => k !== undefined)
      .map(k => champDB[k]?.name)
      .filter((n): n is string => Boolean(n));
  }, [enemiesByLane, champDB, fullDraft]);

  const enabledMidNames = useMemo(() =>
    midPool.filter(m => enabledMids.has(m.key)).map(m => m.name),
    [midPool, enabledMids]
  );
  const enabledJgNames = useMemo(() =>
    jgPool.filter(j => enabledJgs.has(j.key)).map(j => j.name),
    [jgPool, enabledJgs]
  );

  const allyTeammates = useMemo(() => {
    const roles: Array<{ lane: EnemyLane; role: string }> = [
      { lane: "top", role: "top" },
      { lane: "bottom", role: "adc" },
      { lane: "support", role: "support" },
    ];
    return roles
      .map(({ lane, role }) => {
        const k = allyDraftByLane[lane];
        const name = k !== undefined ? champDB[k]?.name : undefined;
        return name ? { name, role } : null;
      })
      .filter((x): x is { name: string; role: string } => x !== null);
  }, [allyDraftByLane, champDB]);

  const soloMids = useMemo(() => {
    if (!snap || enemyMid === undefined) return [];
    return rankSolo({ snap, allies: midPool, enemyKey: enemyMid, lane: "mid", enabledKeys: enabledMids, mode });
  }, [snap, midPool, enemyMid, enabledMids, mode]);

  const soloJgs = useMemo(() => {
    if (!snap || enemyJg === undefined) return [];
    return rankSolo({ snap, allies: jgPool, enemyKey: enemyJg, lane: "jg", enabledKeys: enabledJgs, mode });
  }, [snap, jgPool, enemyJg, enabledJgs, mode]);

  const soloModeMidRankings = useMemo(() => {
    if (!snap) return [];
    return rankSoloMode({
      snap, allies: midPool, lane: "mid", enemies: enemiesByLane,
      enabledKeys: enabledMids, mode, metaSameLane: metaByLane.middle, comfortByKey,
    });
  }, [snap, midPool, enemiesByLane, enabledMids, mode, metaByLane.middle, comfortByKey]);

  const soloModeJgRankings = useMemo(() => {
    if (!snap) return [];
    return rankSoloMode({
      snap, allies: jgPool, lane: "jg", enemies: enemiesByLane,
      enabledKeys: enabledJgs, mode, metaSameLane: metaByLane.jungle, comfortByKey,
    });
  }, [snap, jgPool, enemiesByLane, enabledJgs, mode, metaByLane.jungle, comfortByKey]);

  const fetchedLabel = snap?.fetchedAt
    ? new Date(snap.fetchedAt).toLocaleString()
    : loading ? "fetching…" : "—";

  return (
    <div className="min-h-screen text-foreground">
      {poolPickerOpen && (
        <ChampionPoolPicker
          champDB={champDB}
          initialMids={midPool}
          initialJgs={jgPool}
          remember={rememberPool}
          onApply={handlePoolApply}
          onClose={() => setPoolPickerOpen(false)}
        />
      )}

      <div className="hex-grid">
        <header className="border-b border-border/70 bg-background/80 backdrop-blur">
          <div className="max-w-7xl mx-auto px-5 py-4 flex items-center gap-4">
            <div className="size-10 grid place-items-center gold-grad rounded panel-clip">
              <Swords className="size-5 text-primary-foreground" />
            </div>
            <div className="flex-1">
              <h1 className="font-mono-num text-xl font-bold tracking-tight gold-text uppercase">
                Mid · Jungle Duo Evaluator
              </h1>
              <p className="text-xs text-muted-foreground">
                Live Lolalytics scraping · Emerald+ · Global · Patch <span className="text-foreground">{patch}</span>
              </p>
            </div>
            <div className="hidden md:flex items-center gap-2 text-xs text-muted-foreground">
              <Database className="size-3.5" /> Data scraped: <span className="text-foreground font-mono-num">{fetchedLabel}</span>
            </div>
            <Button onClick={() => doRefresh(patch, true)} disabled={loading} size="sm" className="gold-grad text-primary-foreground hover-elevate-2 active-elevate-2">
              {loading ? <Loader2 className="size-4 mr-1.5 animate-spin" /> : <RefreshCw className="size-4 mr-1.5" />}
              {loading ? `Scraping ${progress.done}/${progress.total}` : "Re-scrape"}
            </Button>
          </div>
        </header>

        <main className="max-w-7xl mx-auto px-5 py-6 grid lg:grid-cols-[340px_minmax(0,1fr)] gap-6">
          <aside className="space-y-6">
            <Panel title="Enemy Selection">
              {viewMode === "duo" ? (
                <>
                  <div className="flex items-center justify-between gap-2 rounded border border-border/60 bg-card/40 px-2.5 py-2">
                    <div className="flex flex-col leading-tight">
                      <span className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">Full Draft</span>
                      <span className="text-[10px] text-muted-foreground/80">Add top · adc · sup enemies</span>
                    </div>
                    <button
                      onClick={() => setFullDraft(v => !v)}
                      className={cn(
                        "relative inline-flex h-5 w-9 shrink-0 rounded-full border transition-colors hover-elevate active-elevate-2",
                        fullDraft ? "gold-grad border-primary/50" : "bg-muted border-border/60",
                      )}
                      role="switch" aria-checked={fullDraft}
                    >
                      <span className={cn(
                        "absolute top-0.5 size-3.5 rounded-full bg-background shadow transition-transform",
                        fullDraft ? "translate-x-[18px]" : "translate-x-0.5",
                      )} />
                    </button>
                  </div>

                  {fullDraft ? (
                    <>
                      {ENEMY_LANES.map(lane => (
                        <EnemySelect
                          key={lane}
                          label={`Enemy ${LANE_LABEL[lane].toLowerCase()}`}
                          candidates={filteredCandidatesByLane[lane]}
                          champDB={champDB}
                          value={enemiesByLane[lane]}
                          onChange={(k) => setEnemyForLane(lane, k)}
                          metaKeys={metaByLane[lane]}
                        />
                      ))}
                      <p className="text-[11px] text-muted-foreground leading-relaxed">
                        Each duo's expected WR is averaged across all picked enemies, weighted: <span className="text-foreground/90">Mid = Jg (1.0) &gt; Top = Sup (0.4) &gt; ADC (0.25)</span>.
                      </p>
                    </>
                  ) : (
                    <>
                      <EnemySelect label="Enemy mid" candidates={midCandidates} champDB={champDB} value={enemyMid} onChange={setEnemyMid} metaKeys={metaMid} />
                      <EnemySelect label="Enemy jungle" candidates={jgCandidates} champDB={champDB} value={enemyJg} onChange={setEnemyJg} metaKeys={metaJg} />
                      <p className="text-[11px] text-muted-foreground leading-relaxed">
                        Choose either or both. If you pick an enemy that's also in your ally pool, that ally is removed from recommendations.
                      </p>
                    </>
                  )}
                </>
              ) : (
                <>
                  {ENEMY_LANES.map(lane => (
                    <EnemySelect
                      key={lane}
                      label={`Enemy ${LANE_LABEL[lane].toLowerCase()}`}
                      candidates={filteredCandidatesByLane[lane]}
                      champDB={champDB}
                      value={enemiesByLane[lane]}
                      onChange={(k) => setEnemyForLane(lane, k)}
                      metaKeys={metaByLane[lane]}
                    />
                  ))}
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    Pick any combination of enemies. Each matchup is weighted by lane importance for {viewMode === "mid" ? "mid" : "jungle"}: <span className="text-foreground/90">{viewMode === "mid" ? "Mid > Jg ≥ Top > Sup > ADC" : "Jg > Mid = Top > Sup > ADC"}</span>.
                  </p>
                </>
              )}
            </Panel>

            <Panel title="Ally Draft">
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Add your drafted teammates (top, ADC, support) to factor real synergy data from Lolalytics into duo scoring.
              </p>
              {(["top", "bottom", "support"] as EnemyLane[]).map(lane => (
                <EnemySelect
                  key={lane}
                  label={`Ally ${LANE_LABEL[lane].toLowerCase()}`}
                  candidates={allChampKeys}
                  champDB={champDB}
                  value={allyDraftByLane[lane]}
                  onChange={(k) => setAllyForLane(lane, k)}
                  placeholder={`Select ally ${LANE_LABEL[lane].toLowerCase()}…`}
                />
              ))}
              {Object.values(allyDraftByLane).some(v => v !== undefined) && (
                <p className="text-[10px] text-muted-foreground/70 pt-1">
                  Synergy weights: Top &amp; Support (0.4) · ADC (0.25) — applied in all scoring modes.
                </p>
              )}
            </Panel>

            <Panel title="Ranking Mode">
              <div className="space-y-2">
                <ToggleGroup type="single" value={mode} onValueChange={(v) => v && setMode(v as Mode)} className="w-full grid grid-cols-2">
                  <ToggleGroupItem value="winrate" className="data-[state=on]:gold-grad data-[state=on]:text-primary-foreground">Winrate</ToggleGroupItem>
                  <ToggleGroupItem value="delta" className="data-[state=on]:gold-grad data-[state=on]:text-primary-foreground">Delta 2</ToggleGroupItem>
                </ToggleGroup>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  {mode === "winrate"
                    ? "Mode A — ranks duos by raw composite winrate. Favors what's currently strong in the meta."
                    : "Mode B — ranks duos by Δ2 (how much they over/underperform expectation). Favors picks that improve each other regardless of base power."}
                </p>
              </div>
            </Panel>

            <Panel title={`Stats vs Qualitative — ${weight}% stats`}>
              <Slider value={[weight]} onValueChange={([v]) => setWeight(v)} min={0} max={100} step={5} />
              <div className="flex justify-between text-[10px] uppercase tracking-wider text-muted-foreground">
                <span>100% qualitative</span><span>50/50</span><span>100% stats</span>
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Slide to weight Lolalytics statistics against curated kit-synergy descriptions (CC chains, damage profile, community consensus).
              </p>
            </Panel>

            <Panel title="Patch Window">
              <Select value={patch} onValueChange={(v) => setPatch(v as PatchValue)}>
                <SelectTrigger className="bg-input/40"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {PATCHES.map(p => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Patches roll forward every 2 weeks from April 18 2026 (e.g. 16.8 → 16.9 → 16.10).
              </p>
            </Panel>

            {/* Champion Pool — dynamic, editable */}
            <Panel title="Champion Pool">
              <button
                onClick={() => setPoolPickerOpen(true)}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded border border-border/60 bg-card/40 hover:bg-card/70 transition-colors text-sm"
              >
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Users className="size-3.5" />
                  <span className="text-[11px]">{midPool.length} mid{midPool.length !== 1 ? "s" : ""} · {jgPool.length} jungler{jgPool.length !== 1 ? "s" : ""}</span>
                  {rememberPool && <span className="text-[9px] uppercase tracking-wider text-primary/70 border border-primary/30 px-1 rounded">saved</span>}
                </div>
                <span className="text-[11px] gold-text font-semibold">Edit Pool →</span>
              </button>

              {/* Mid pool toggle */}
              <div className="space-y-1">
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Mid Laners</p>
                <div className="grid grid-cols-2 gap-1">
                  {midPool.map(c => {
                    const enabled = enabledMids.has(c.key);
                    const dd = champDB[c.key];
                    return (
                      <button
                        key={c.key}
                        onClick={() => toggleAlly(c.key, "mid")}
                        className={cn(
                          "flex items-center gap-2 px-2 py-1.5 rounded border text-left hover-elevate active-elevate-2",
                          enabled ? "bg-card/50 border-border/60" : "bg-muted/40 border-border/40 opacity-40 line-through"
                        )}
                      >
                        <span className="text-[10px] text-muted-foreground font-mono-num w-4">M</span>
                        {dd && (
                          <img
                            src={`https://ddragon.leagueoflegends.com/cdn/${getDDragonVersion()}/img/champion/${dd.id}.png`}
                            className={cn("size-5 rounded ring-1 ring-border", !enabled && "grayscale")}
                            alt={c.name}
                          />
                        )}
                        <span className="text-xs truncate">{c.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Jungle pool toggle */}
              <div className="space-y-1">
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Junglers</p>
                <div className="grid grid-cols-2 gap-1">
                  {jgPool.map(c => {
                    const enabled = enabledJgs.has(c.key);
                    const dd = champDB[c.key];
                    return (
                      <button
                        key={c.key}
                        onClick={() => toggleAlly(c.key, "jg")}
                        className={cn(
                          "flex items-center gap-2 px-2 py-1.5 rounded border text-left hover-elevate active-elevate-2",
                          enabled ? "bg-card/50 border-border/60" : "bg-muted/40 border-border/40 opacity-40 line-through"
                        )}
                      >
                        <span className="text-[10px] text-muted-foreground font-mono-num w-4">J</span>
                        {dd && (
                          <img
                            src={`https://ddragon.leagueoflegends.com/cdn/${getDDragonVersion()}/img/champion/${dd.id}.png`}
                            className={cn("size-5 rounded ring-1 ring-border", !enabled && "grayscale")}
                            alt={c.name}
                          />
                        )}
                        <span className="text-xs truncate">{c.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {(enabledMids.size === 0 || enabledJgs.size === 0) && (
                <p className="text-[11px] text-rose-400">Need at least 1 mid and 1 jungler enabled.</p>
              )}
            </Panel>

            <Panel title="Comfort Rating">
              <div className="space-y-3">
                {allPoolChamps.map(c => {
                  const enabled = c.lane === "mid" ? enabledMids.has(c.key) : enabledJgs.has(c.key);
                  const comfort = comfortByKey[c.key] ?? 5;
                  const dd = champDB[c.key];
                  return (
                    <div key={c.key} className={cn("space-y-1.5", !enabled && "opacity-40 pointer-events-none")}>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-muted-foreground font-mono-num w-4">{c.lane === "mid" ? "M" : "J"}</span>
                        {dd && (
                          <img
                            src={`https://ddragon.leagueoflegends.com/cdn/${getDDragonVersion()}/img/champion/${dd.id}.png`}
                            className="size-5 rounded ring-1 ring-border"
                            alt={c.name}
                          />
                        )}
                        <span className="text-xs flex-1">{c.name}</span>
                        <span className={cn(
                          "text-xs font-mono-num font-semibold tabular-nums",
                          comfort >= 8 ? "gold-text" : comfort <= 3 ? "text-rose-400" : "text-foreground/80"
                        )}>{comfort}<span className="text-muted-foreground font-normal">/10</span></span>
                      </div>
                      <Slider
                        value={[comfort]}
                        onValueChange={([v]) => setComfort(c.key, v)}
                        min={1} max={10} step={1}
                        disabled={!enabled}
                      />
                    </div>
                  );
                })}
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  5 = neutral · 10 = <span className="gold-text">+50% score boost</span> · 1 = <span className="text-rose-400">−40% penalty</span>. Comfort matters as much as matchup stats.
                </p>
              </div>
            </Panel>
          </aside>

          <section>
            {error && (
              <div className="mb-4 rounded border border-destructive/40 bg-destructive/10 text-sm p-3">
                Failed to load Lolalytics data: {error}
              </div>
            )}

            {!snap && loading && <SkeletonList />}

            {snap && (
              <>
                <div className="mb-4 panel-clip bg-card border border-card-border p-1">
                  <ToggleGroup
                    type="single"
                    value={viewMode}
                    onValueChange={(v) => v && setViewMode(v as "mid" | "duo" | "jg")}
                    className="w-full grid grid-cols-3"
                  >
                    <ToggleGroupItem value="mid" className="data-[state=on]:gold-grad data-[state=on]:text-primary-foreground text-xs uppercase tracking-wider">Mid Only</ToggleGroupItem>
                    <ToggleGroupItem value="duo" className="data-[state=on]:gold-grad data-[state=on]:text-primary-foreground text-xs uppercase tracking-wider">Duo</ToggleGroupItem>
                    <ToggleGroupItem value="jg"  className="data-[state=on]:gold-grad data-[state=on]:text-primary-foreground text-xs uppercase tracking-wider">Jungle Only</ToggleGroupItem>
                  </ToggleGroup>
                </div>

                {viewMode === "duo" && (
                  <>
                    <div className="flex items-baseline justify-between mb-4 gap-3 flex-wrap">
                      <div>
                        <h2 className="font-semibold text-lg flex items-center gap-2">
                          {blindMode && (
                            <span className="text-[11px] uppercase tracking-[0.2em] gold-text border border-primary/40 bg-primary/10 px-2 py-0.5 rounded">Blind Pick</span>
                          )}
                          {fullDraft && !blindMode && (
                            <span className="text-[11px] uppercase tracking-[0.2em] text-primary border border-primary/40 bg-primary/10 px-2 py-0.5 rounded">Full Draft</span>
                          )}
                          {duos.length} ranked duo{duos.length !== 1 && "s"}
                        </h2>
                        <p className="text-xs text-muted-foreground max-w-2xl">
                          {blindMode
                            ? "No enemy revealed. Ranking by meta-weighted expected winrate across every realistic enemy mid + jungler, minus a polarization penalty so duos with hard counters drop. Synergy and qualitative kit fit still factor in."
                            : fullDraft
                              ? "Each duo is scored by averaging the mid and jungle picks' matchups against every chosen enemy, with lane importance weighting (Mid = Jg > Top = Sup > ADC). Synergy and base WR still factor in."
                              : "Composite WR weights direct matchups (mid-mid, jg-jg) heaviest, cross-lane (mid-vs-jg, jg-vs-mid) lighter, plus team-page synergy."}
                        </p>
                      </div>
                    </div>

                    {!blindMode && !fullDraft && (enemyMid !== undefined || enemyJg !== undefined) && (
                      <div className="mb-4 grid gap-3 md:grid-cols-2">
                        {enemyMid !== undefined && (
                          <SoloLanePanel lane="mid" enemyKey={enemyMid} picks={soloMids} champDB={champDB} mode={mode} />
                        )}
                        {enemyJg !== undefined && (
                          <SoloLanePanel lane="jg" enemyKey={enemyJg} picks={soloJgs} champDB={champDB} mode={mode} />
                        )}
                        <p className="md:col-span-2 text-[11px] text-muted-foreground -mt-1">
                          Solo-lane view ignores cross-lane data and synergies — useful when your mid and jungle are playing independently and just want pure 1v1 matchup data.
                        </p>
                      </div>
                    )}

                    <div className="mb-4">
                      <AiDraftAnalysis
                        enemyNames={selectedEnemyNames}
                        enabledMidNames={enabledMidNames}
                        enabledJgNames={enabledJgNames}
                        allyTeammates={allyTeammates}
                        champDB={champDB}
                      />
                    </div>

                    <div className="space-y-2">
                      {duos.map((d, i) => (
                        <DuoCard
                          key={`${d.midName}-${d.jgName}`}
                          duo={d}
                          rank={i + 1}
                          champDB={champDB}
                          enemyMidKey={enemyMid}
                          enemyJgKey={enemyJg}
                        />
                      ))}
                    </div>
                  </>
                )}

                {viewMode === "mid" && (
                  <SoloModeView lane="mid" enemies={enemiesByLane} rankings={soloModeMidRankings} champDB={champDB} mode={mode} />
                )}
                {viewMode === "jg" && (
                  <SoloModeView lane="jg" enemies={enemiesByLane} rankings={soloModeJgRankings} champDB={champDB} mode={mode} />
                )}

                <footer className="mt-8 pt-6 border-t border-border/70 text-[11px] text-muted-foreground space-y-1">
                  <p>
                    Stats fetched directly from <code className="text-foreground/80">a1.lolalytics.com</code> (ep=counter & ep=build-team) and <code className="text-foreground/80">ddragon.leagueoflegends.com</code>.
                    Tier: emerald_plus · Queue: ranked · Region: all · Patch parameter: <code className="text-foreground/80">{patch}</code>.
                  </p>
                  <p>
                    Re-scrape any time to verify against the live Lolalytics pages. Qualitative descriptions are static, written against League patch 26.07 / 26.08 kit mechanics.
                  </p>
                </footer>
              </>
            )}
          </section>
        </main>
      </div>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="panel-clip bg-card border border-card-border">
      <div className="px-4 py-2.5 border-b border-border/70 bg-background/40">
        <h3 className="text-[11px] uppercase tracking-[0.2em] gold-text font-semibold">{title}</h3>
      </div>
      <div className="p-4 space-y-3">{children}</div>
    </div>
  );
}

function SkeletonList() {
  return (
    <div className="space-y-2">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="h-16 rounded bg-card/60 border border-card-border animate-pulse panel-clip" />
      ))}
    </div>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={200}>
        <Evaluator />
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}
export default App;
