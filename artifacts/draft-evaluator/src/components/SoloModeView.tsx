import { getDDragonVersion, type DDragonChamp, type EnemyLane, LANE_LABEL } from "@/lib/lolalytics";
import type { SoloRanking, Mode } from "@/lib/score";
import { cn } from "@/lib/utils";
import { TrendingDown, TrendingUp, Eye, Target } from "lucide-react";

interface Props {
  lane: "mid" | "jg";
  enemies: Partial<Record<EnemyLane, number>>;
  rankings: SoloRanking[];
  champDB: Record<number, DDragonChamp>;
  mode: Mode;
}

export function SoloModeView({ lane, enemies, rankings, champDB, mode }: Props) {
  const blind = Object.values(enemies).every(v => v === undefined);
  const laneTitle = lane === "mid" ? "Mid Lane" : "Jungle";

  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-3 flex-wrap">
        <div>
          <h2 className="font-semibold text-lg flex items-center gap-2">
            <span className={cn(
              "text-[11px] uppercase tracking-[0.2em] gold-text border border-primary/40 bg-primary/10 px-2 py-0.5 rounded",
            )}>
              Solo {laneTitle}
            </span>
            {rankings.length} ranked pick{rankings.length !== 1 && "s"}
          </h2>
          <p className="text-xs text-muted-foreground max-w-2xl">
            {blind
              ? `No enemies revealed. Each pick is scored by expected winrate against the meta ${laneTitle.toLowerCase()} pool, minus a polarization penalty so picks with hard counters drop.`
              : `Each pick is scored by lane-weighted average across the enemy team. ${lane === "mid" ? "Mid > Jg ≥ Top > Sup > ADC" : "Jg > Mid = Top > Sup > ADC"}.`}
          </p>
        </div>
      </div>

      {rankings.length === 0 ? (
        <div className="rounded panel-clip border border-card-border bg-card p-6 text-sm text-muted-foreground">
          No rankings available — toggle on at least one ally in the sidebar.
        </div>
      ) : (
        <div className="space-y-2">
          {rankings.map((r, i) => (
            <SoloCard
              key={r.key}
              ranking={r}
              rank={i + 1}
              champDB={champDB}
              mode={mode}
              blind={blind}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function SoloCard({ ranking: r, rank, champDB, mode, blind }: {
  ranking: SoloRanking;
  rank: number;
  champDB: Record<number, DDragonChamp>;
  mode: Mode;
  blind: boolean;
}) {
  const champ = champDB[r.key];
  const tierLetter = r.score >= 80 ? "S+" : r.score >= 70 ? "S" : r.score >= 60 ? "A" : r.score >= 50 ? "B" : "C";
  const tierTone = r.score >= 70 ? "gold-grad text-primary-foreground" : r.score >= 50 ? "bg-card border border-border" : "bg-muted/50 border border-border text-muted-foreground";
  const wr = blind ? r.blindExpectedWr ?? r.baseWr : r.expectedWr;
  const d2 = blind ? r.blindExpectedD2 ?? 0 : r.expectedD2;

  const wrTone = wr >= 52 ? "text-emerald-400" : wr >= 50 ? "text-amber-300" : "text-rose-400";
  const d2Tone = d2 >= 1 ? "text-emerald-400" : d2 >= -1 ? "text-amber-300" : "text-rose-400";

  return (
    <div className="panel-clip bg-card border border-card-border">
      <div className="px-4 py-3 flex items-center gap-3">
        <span className={cn(
          "panel-clip size-9 grid place-items-center text-sm font-bold font-mono-num",
          tierTone,
        )}>{tierLetter}</span>
        {champ && (
          <img
            src={`https://ddragon.leagueoflegends.com/cdn/${getDDragonVersion()}/img/champion/${champ.id}.png`}
            className="size-10 rounded ring-1 ring-border"
            alt={champ.name}
          />
        )}
        <div className="flex-1 min-w-0">
          <div className="font-semibold text-base">{r.name}</div>
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">#{rank} of recommendations</div>
        </div>
        <div className="text-right">
          <div className={cn("font-mono-num text-xl font-bold", wrTone)}>{wr.toFixed(2)}%</div>
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{blind ? "expected wr" : "weighted wr"}</div>
        </div>
        <div className="text-right w-20">
          <div className={cn("font-mono-num text-xl font-bold", d2Tone)}>
            {d2 > 0 ? "+" : ""}{d2.toFixed(2)}
          </div>
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Δ2</div>
        </div>
        <div className="text-right w-14">
          <div className="font-mono-num text-xl font-bold gold-text">{Math.round(r.score)}</div>
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">score</div>
        </div>
      </div>

      {!blind && r.matchups.length > 0 && (
        <div className="border-t border-border/60 px-4 py-2.5">
          <div className="flex items-center gap-1.5 mb-2 text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
            <Target className="size-3" /> matchup breakdown · sorted by lane weight
          </div>
          <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
            {r.matchups
              .slice()
              .sort((a, b) => b.laneWeight - a.laneWeight)
              .map((mu) => {
                const enemy = champDB[mu.enemyCid];
                const tone = mu.d2 >= 1 ? "text-emerald-400" : mu.d2 >= -1 ? "text-amber-300" : "text-rose-400";
                return (
                  <div key={`${mu.enemyLane}-${mu.enemyCid}`} className="flex items-center gap-2 text-xs bg-background/30 rounded px-2 py-1.5 border border-border/50">
                    {enemy && (
                      <img
                        src={`https://ddragon.leagueoflegends.com/cdn/${getDDragonVersion()}/img/champion/${enemy.id}.png`}
                        className="size-6 rounded ring-1 ring-border shrink-0"
                        alt={enemy.name}
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-foreground">{enemy?.name ?? `#${mu.enemyCid}`}</div>
                      <div className="text-[9px] uppercase tracking-wider text-muted-foreground">
                        {LANE_LABEL[mu.enemyLane]} · w {mu.laneWeight.toFixed(2)}
                      </div>
                    </div>
                    <div className="text-right font-mono-num">
                      <div className={cn("text-xs font-semibold", mu.vsWr >= 50 ? "text-emerald-300" : "text-rose-300")}>
                        {mu.vsWr.toFixed(1)}%
                      </div>
                      <div className={cn("text-[10px]", tone)}>
                        {mu.d2 > 0 ? "+" : ""}{mu.d2.toFixed(1)}
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {blind && (r.blindWorst?.length || r.blindBest?.length) && (
        <div className="border-t border-border/60 px-4 py-2.5 grid sm:grid-cols-2 gap-3">
          <div>
            <div className="flex items-center gap-1.5 mb-1.5 text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
              <TrendingDown className="size-3 text-rose-400" /> Worst matchups
            </div>
            <div className="space-y-1">
              {r.blindWorst?.map(m => {
                const c = champDB[m.cid];
                return (
                  <div key={m.cid} className="flex items-center gap-2 text-xs">
                    {c && <img src={`https://ddragon.leagueoflegends.com/cdn/${getDDragonVersion()}/img/champion/${c.id}.png`} className="size-5 rounded ring-1 ring-border" alt={c.name} />}
                    <span className="flex-1 truncate">{c?.name ?? `#${m.cid}`}</span>
                    <span className="font-mono-num text-rose-400">{m.vsWr.toFixed(1)}%</span>
                    <span className="font-mono-num text-rose-400 text-[11px]">Δ2 {m.d2.toFixed(1)}</span>
                  </div>
                );
              })}
            </div>
          </div>
          <div>
            <div className="flex items-center gap-1.5 mb-1.5 text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
              <TrendingUp className="size-3 text-emerald-400" /> Best matchups
            </div>
            <div className="space-y-1">
              {r.blindBest?.map(m => {
                const c = champDB[m.cid];
                return (
                  <div key={m.cid} className="flex items-center gap-2 text-xs">
                    {c && <img src={`https://ddragon.leagueoflegends.com/cdn/${getDDragonVersion()}/img/champion/${c.id}.png`} className="size-5 rounded ring-1 ring-border" alt={c.name} />}
                    <span className="flex-1 truncate">{c?.name ?? `#${m.cid}`}</span>
                    <span className="font-mono-num text-emerald-400">{m.vsWr.toFixed(1)}%</span>
                    <span className="font-mono-num text-emerald-400 text-[11px]">Δ2 {m.d2.toFixed(1)}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {blind && r.blindPolarization !== undefined && (
        <div className="border-t border-border/60 px-4 py-2 flex items-center gap-2 text-[10px] uppercase tracking-wider text-muted-foreground">
          <Eye className="size-3" /> polarization σ <span className="text-foreground font-mono-num">{r.blindPolarization.toFixed(2)}</span>
          <span className="text-muted-foreground">— lower = more consistent across the meta</span>
        </div>
      )}
    </div>
  );
}
