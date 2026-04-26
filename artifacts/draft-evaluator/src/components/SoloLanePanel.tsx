import { getDDragonVersion, type DDragonChamp } from "@/lib/lolalytics";
import type { SoloPick, Mode } from "@/lib/score";
import { cn } from "@/lib/utils";
import { User } from "lucide-react";

interface Props {
  lane: "mid" | "jg";
  enemyKey: number;
  picks: SoloPick[];
  champDB: Record<number, DDragonChamp>;
  mode: Mode;
}

export function SoloLanePanel({ lane, enemyKey, picks, champDB, mode }: Props) {
  const enemy = champDB[enemyKey];
  const laneLabel = lane === "mid" ? "Mid Lane" : "Jungle";
  const accent = lane === "mid" ? "text-sky-300" : "text-emerald-300";

  return (
    <div className="panel-clip bg-card border border-card-border">
      <div className="px-4 py-2.5 border-b border-border/70 bg-background/40 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <User className={cn("size-3.5", accent)} />
          <h3 className="text-[11px] uppercase tracking-[0.2em] gold-text font-semibold">
            Solo {laneLabel} · Direct Matchup
          </h3>
        </div>
        <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
          ranked by {mode === "winrate" ? "winrate" : "Δ2"}
        </span>
      </div>

      <div className="px-4 py-2.5 border-b border-border/70 bg-background/20 flex items-center gap-2.5 text-xs">
        <span className="text-[10px] uppercase tracking-wider text-muted-foreground">into</span>
        {enemy && (
          <img
            src={`https://ddragon.leagueoflegends.com/cdn/${getDDragonVersion()}/img/champion/${enemy.id}.png`}
            className="size-6 rounded ring-1 ring-rose-400/40"
            alt={enemy.name}
          />
        )}
        <span className="font-semibold text-foreground">{enemy?.name ?? `#${enemyKey}`}</span>
        <span className="text-muted-foreground text-[11px]">enemy {laneLabel.toLowerCase()}</span>
      </div>

      {picks.length === 0 ? (
        <div className="p-4 text-[11px] text-muted-foreground">
          No direct matchup data found in your enabled pool. Try toggling more allies on.
        </div>
      ) : (
        <div className="divide-y divide-border/50">
          {picks.map((p, i) => {
            const champ = champDB[p.key];
            const wrTone = p.vsWr >= 52 ? "text-emerald-400" : p.vsWr >= 50 ? "text-amber-300" : "text-rose-400";
            const d2Tone = p.d2 >= 1 ? "text-emerald-400" : p.d2 >= -1 ? "text-amber-300" : "text-rose-400";
            const isBest = i === 0;
            return (
              <div
                key={p.key}
                className={cn(
                  "px-4 py-2 flex items-center gap-3",
                  isBest && "bg-primary/5"
                )}
              >
                <span
                  className={cn(
                    "font-mono-num text-xs w-5 text-center font-semibold",
                    isBest ? "gold-text" : "text-muted-foreground"
                  )}
                >
                  #{i + 1}
                </span>
                {champ && (
                  <img
                    src={`https://ddragon.leagueoflegends.com/cdn/${getDDragonVersion()}/img/champion/${champ.id}.png`}
                    className={cn("size-7 rounded ring-1", isBest ? "ring-primary/60" : "ring-border")}
                    alt={champ.name}
                  />
                )}
                <span className={cn("flex-1 text-sm", isBest && "font-semibold")}>{p.name}</span>
                <div className="flex items-baseline gap-3 font-mono-num">
                  <div className="text-right">
                    <div className={cn("text-sm font-bold", wrTone)}>{p.vsWr.toFixed(2)}%</div>
                    <div className="text-[9px] uppercase tracking-wider text-muted-foreground">vs WR</div>
                  </div>
                  <div className="text-right w-14">
                    <div className={cn("text-sm font-bold", d2Tone)}>
                      {p.d2 > 0 ? "+" : ""}{p.d2.toFixed(2)}
                    </div>
                    <div className="text-[9px] uppercase tracking-wider text-muted-foreground">Δ2</div>
                  </div>
                  <div className="text-right w-14 text-[11px] text-muted-foreground">
                    n={p.n.toLocaleString()}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
