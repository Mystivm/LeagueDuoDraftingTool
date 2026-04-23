import { useEffect, useMemo, useState, useCallback } from "react";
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
import { Loader2, RefreshCw, Swords, Database } from "lucide-react";
import {
  fetchFullSnapshot, getChampDB, loadCache, saveCache, getDDragonVersion,
  type DDragonChamp, type Snapshot,
} from "@/lib/lolalytics";
import { ALL_ALLIES, ALLY_MIDS, ALLY_JGS, PATCHES, type PatchValue } from "@/lib/data";
import { rankDuos, recommendBans, type Mode, type BanRecommendation } from "@/lib/score";
import { EnemySelect } from "@/components/EnemySelect";
import { DuoCard } from "@/components/DuoCard";
import { cn } from "@/lib/utils";

const queryClient = new QueryClient();

function Evaluator() {
  const { toast } = useToast();
  const [patch, setPatch] = useState<PatchValue>("14");
  const [mode, setMode] = useState<Mode>("winrate");
  const [weight, setWeight] = useState(50); // 0=qual, 100=stats
  const [enemyMid, setEnemyMid] = useState<number | undefined>();
  const [enemyJg, setEnemyJg] = useState<number | undefined>();
  const [enabledMids, setEnabledMids] = useState<Set<number>>(() => new Set(ALLY_MIDS.map(m => m.key)));
  const [enabledJgs, setEnabledJgs]   = useState<Set<number>>(() => new Set(ALLY_JGS.map(j => j.key)));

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

  const [champDB, setChampDB] = useState<Record<number, DDragonChamp>>({});
  const [snapshots, setSnapshots] = useState<Partial<Record<PatchValue, Snapshot>>>({});
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [error, setError] = useState<string | null>(null);

  // bootstrap: load champ DB + cached snapshots, then fetch current patch if missing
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

  // ensure data exists for selected patch
  useEffect(() => {
    if (snapshots[patch]) return;
    void doRefresh(patch, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patch]);

  const doRefresh = useCallback(async (p: PatchValue, force: boolean) => {
    setLoading(true); setError(null); setProgress({ done: 0, total: 8 });
    try {
      const snap = await fetchFullSnapshot(p, (done, total) => setProgress({ done, total }));
      setSnapshots(prev => {
        const next = { ...prev, [p]: snap };
        saveCache(next);
        return next;
      });
      if (force) toast({ title: "Data refreshed", description: `Re-scraped Lolalytics for patch=${p} at ${new Date().toLocaleTimeString()}.` });
    } catch (e: any) {
      setError(e?.message ?? "Failed to fetch from Lolalytics");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  const snap = snapshots[patch];

  // candidates for enemy dropdowns: union of all mid/jg counters (across all 4 ally champs)
  // mid candidates = union of counterSame for ally mids ∪ counterCross for ally jgs
  // jg candidates  = union of counterSame for ally jgs  ∪ counterCross for ally mids
  const { midCandidates, jgCandidates } = useMemo(() => {
    if (!snap) return { midCandidates: [] as number[], jgCandidates: [] as number[] };
    const midSet = new Set<number>();
    const jgSet = new Set<number>();
    for (const m of Object.values(snap.mids)) {
      m.counterSame.forEach(c => midSet.add(c.cid));
      m.counterCross.forEach(c => jgSet.add(c.cid));
    }
    for (const j of Object.values(snap.jgs)) {
      j.counterSame.forEach(c => jgSet.add(c.cid));
      j.counterCross.forEach(c => midSet.add(c.cid));
    }
    return { midCandidates: [...midSet], jgCandidates: [...jgSet] };
  }, [snap]);

  // meta = sample size threshold based on largest matchup count for that lane
  const { metaMid, metaJg } = useMemo(() => {
    const collect = (which: "counterSame" | "counterCross", srcMids: boolean) => {
      const map = new Map<number, number>();
      const src = srcMids ? Object.values(snap?.mids ?? {}) : Object.values(snap?.jgs ?? {});
      for (const s of src) for (const c of s[which]) map.set(c.cid, (map.get(c.cid) ?? 0) + c.n);
      return map;
    };
    if (!snap) return { metaMid: new Set<number>(), metaJg: new Set<number>() };
    const midMap = new Map<number, number>();
    Object.values(snap.mids).forEach(m => m.counterSame.forEach(c => midMap.set(c.cid, (midMap.get(c.cid) ?? 0) + c.n)));
    Object.values(snap.jgs).forEach(j => j.counterCross.forEach(c => midMap.set(c.cid, (midMap.get(c.cid) ?? 0) + c.n)));
    const jgMap = new Map<number, number>();
    Object.values(snap.jgs).forEach(j => j.counterSame.forEach(c => jgMap.set(c.cid, (jgMap.get(c.cid) ?? 0) + c.n)));
    Object.values(snap.mids).forEach(m => m.counterCross.forEach(c => jgMap.set(c.cid, (jgMap.get(c.cid) ?? 0) + c.n)));
    const cutoff = (m: Map<number, number>) => {
      const max = Math.max(...m.values(), 1);
      return max * 0.05; // 5% of the most-played champ
    };
    const cm = cutoff(midMap), cj = cutoff(jgMap);
    return {
      metaMid: new Set([...midMap.entries()].filter(([, n]) => n >= cm).map(([k]) => k)),
      metaJg: new Set([...jgMap.entries()].filter(([, n]) => n >= cj).map(([k]) => k)),
    };
  }, [snap]);

  const duos = useMemo(() => {
    if (!snap) return [];
    return rankDuos({ snap, enemyMidKey: enemyMid, enemyJgKey: enemyJg, mode, weight, enabledMidKeys: enabledMids, enabledJgKeys: enabledJgs, metaMidKeys: metaMid, metaJgKeys: metaJg });
  }, [snap, enemyMid, enemyJg, mode, weight, enabledMids, enabledJgs, metaMid, metaJg]);

  const blindMode = enemyMid === undefined && enemyJg === undefined;

  const bans = useMemo<BanRecommendation[]>(() => {
    if (!snap || !blindMode) return [];
    return recommendBans({ snap, enabledMidKeys: enabledMids, enabledJgKeys: enabledJgs, metaMidKeys: metaMid, metaJgKeys: metaJg, topN: 5 });
  }, [snap, blindMode, enabledMids, enabledJgs, metaMid, metaJg]);

  const fetchedLabel = snap?.fetchedAt
    ? `${new Date(snap.fetchedAt).toLocaleString()}`
    : loading ? "fetching…" : "—";

  return (
    <div className="min-h-screen text-foreground">
      <div className="hex-grid">
        {/* Header */}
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
          {/* Sidebar — controls */}
          <aside className="space-y-6">
            <Panel title="Enemy Selection">
              <EnemySelect
                label="Enemy mid"
                candidates={midCandidates}
                champDB={champDB}
                value={enemyMid}
                onChange={setEnemyMid}
                metaKeys={metaMid}
              />
              <EnemySelect
                label="Enemy jungle"
                candidates={jgCandidates}
                champDB={champDB}
                value={enemyJg}
                onChange={setEnemyJg}
                metaKeys={metaJg}
              />
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Choose either or both. If you pick an enemy that's also in your ally pool, that ally is removed from recommendations.
              </p>
            </Panel>

            <Panel title="Ranking Mode">
              <div className="space-y-2">
                <ToggleGroup
                  type="single"
                  value={mode}
                  onValueChange={(v) => v && setMode(v as Mode)}
                  className="w-full grid grid-cols-2"
                >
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
                <SelectTrigger className="bg-input/40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PATCHES.map(p => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Patches roll forward every 2 weeks from April 18 2026 (e.g. 16.8 → 16.9 → 16.10).
              </p>
            </Panel>

            <Panel title="Ally Pool — click to toggle">
              <div className="grid grid-cols-2 gap-1.5 text-xs">
                {ALL_ALLIES.map((c, i) => {
                  const lane: "mid" | "jg" = i < 4 ? "mid" : "jg";
                  const enabled = lane === "mid" ? enabledMids.has(c.key) : enabledJgs.has(c.key);
                  return (
                    <button
                      key={c.key}
                      onClick={() => toggleAlly(c.key, lane)}
                      className={cn(
                        "flex items-center gap-2 px-2 py-1.5 rounded border text-left hover-elevate active-elevate-2",
                        enabled
                          ? "bg-card/50 border-border/60"
                          : "bg-muted/40 border-border/40 opacity-40 line-through"
                      )}
                    >
                      <span className="text-[10px] text-muted-foreground font-mono-num w-4">{lane === "mid" ? "M" : "J"}</span>
                      {champDB[c.key] && (
                        <img
                          src={`https://ddragon.leagueoflegends.com/cdn/${getDDragonVersion()}/img/champion/${champDB[c.key].id}.png`}
                          className={cn("size-5 rounded ring-1 ring-border", !enabled && "grayscale")} alt={c.name}
                        />
                      )}
                      <span>{c.name}</span>
                    </button>
                  );
                })}
              </div>
              {(enabledMids.size === 0 || enabledJgs.size === 0) && (
                <p className="text-[11px] text-rose-400">You need at least 1 mid and 1 jungler enabled to see recommendations.</p>
              )}
            </Panel>
          </aside>

          {/* Main — duo list */}
          <section>
            {error && (
              <div className="mb-4 rounded border border-destructive/40 bg-destructive/10 text-sm p-3">
                Failed to load Lolalytics data: {error}
              </div>
            )}

            {!snap && loading && (
              <SkeletonList />
            )}

            {snap && (
              <>
                <div className="flex items-baseline justify-between mb-4 gap-3 flex-wrap">
                  <div>
                    <h2 className="font-semibold text-lg flex items-center gap-2">
                      {blindMode && (
                        <span className="text-[11px] uppercase tracking-[0.2em] gold-text border border-primary/40 bg-primary/10 px-2 py-0.5 rounded">Blind Pick</span>
                      )}
                      {duos.length} ranked duo{duos.length !== 1 && "s"}
                    </h2>
                    <p className="text-xs text-muted-foreground max-w-2xl">
                      {blindMode
                        ? "No enemy revealed. Ranking by meta-weighted expected winrate across every realistic enemy mid + jungler, minus a polarization penalty so duos with hard counters drop. Synergy and qualitative kit fit still factor in."
                        : "Composite WR weights direct matchups (mid-mid, jg-jg) heaviest, cross-lane (mid-vs-jg, jg-vs-mid) lighter, plus team-page synergy."}
                    </p>
                  </div>
                </div>

                {blindMode && bans.length > 0 && (
                  <BanPanel bans={bans} champDB={champDB} />
                )}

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

function BanPanel({ bans, champDB }: { bans: BanRecommendation[]; champDB: Record<number, DDragonChamp> }) {
  return (
    <div className="panel-clip bg-card border border-card-border mb-4">
      <div className="px-4 py-2.5 border-b border-border/70 bg-background/40 flex items-center justify-between gap-3">
        <h3 className="text-[11px] uppercase tracking-[0.2em] gold-text font-semibold">Suggested Bans · vs your enabled ally pool</h3>
        <span className="text-[10px] uppercase tracking-wider text-muted-foreground">meta only · sorted by threat</span>
      </div>
      <div className="p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
        {bans.map((b, i) => {
          const champ = champDB[b.cid];
          const tone = i === 0 ? "border-rose-400/60 bg-rose-400/10" : i <= 1 ? "border-orange-400/40 bg-orange-400/5" : "border-border/60 bg-card/40";
          return (
            <div key={`${b.lane}-${b.cid}`} className={cn("rounded border p-2.5 flex flex-col gap-1.5", tone)}>
              <div className="flex items-center gap-2">
                <span className="font-mono-num text-xs text-muted-foreground w-4">#{i + 1}</span>
                {champ && (
                  <img
                    src={`https://ddragon.leagueoflegends.com/cdn/${getDDragonVersion()}/img/champion/${champ.id}.png`}
                    className="size-7 rounded ring-1 ring-border" alt={champ.name}
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold truncate">{champ?.name ?? `#${b.cid}`}</div>
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{b.lane === "mid" ? "mid lane" : "jungle"}</div>
                </div>
              </div>
              <div className="flex items-baseline justify-between font-mono-num">
                <span className="text-[10px] uppercase tracking-wider text-muted-foreground">avg Δ2</span>
                <span className={cn("text-base font-bold", b.avgD2 <= -3 ? "text-rose-400" : b.avgD2 <= -1.5 ? "text-orange-400" : "text-amber-300")}>
                  {b.avgD2.toFixed(2)}
                </span>
              </div>
              {b.worstAlly && (
                <div className="text-[11px] text-muted-foreground">
                  Worst into <span className="text-foreground/90">{b.worstAlly.name}</span>
                  <span className="font-mono-num text-rose-400 ml-1">{b.worstAlly.d2.toFixed(2)}</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="px-4 py-2 border-t border-border/70 text-[11px] text-muted-foreground">
        Threat = average Δ2 these enemy picks impose on your duos (same-lane matchup weighted heaviest, cross-lane lighter). Banning #1 removes the biggest cumulative pain across your enabled pool.
      </div>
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
