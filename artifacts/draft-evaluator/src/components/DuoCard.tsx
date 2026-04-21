import { ChevronDown, AlertTriangle, Sword, Shield, Sparkles } from "lucide-react";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { ChampIcon } from "./EnemySelect";
import type { DuoBreakdown } from "@/lib/score";
import type { DDragonChamp } from "@/lib/lolalytics";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

interface Props {
  duo: DuoBreakdown;
  rank: number;
  champDB: Record<number, DDragonChamp>;
  enemyMidKey?: number;
  enemyJgKey?: number;
}

const fmt = (n: number | undefined, dp = 2) => n === undefined ? "—" : n.toFixed(dp);
const fmtSigned = (n: number | undefined, dp = 2) => n === undefined ? "—" : (n >= 0 ? "+" : "") + n.toFixed(dp);

function wrColor(wr: number | undefined) {
  if (wr === undefined) return "text-muted-foreground";
  if (wr >= 52) return "text-emerald-400";
  if (wr >= 50) return "text-emerald-300";
  if (wr >= 48) return "text-amber-300";
  return "text-rose-400";
}
function d2Color(d2: number | undefined) {
  if (d2 === undefined) return "text-muted-foreground";
  if (d2 >= 1) return "text-emerald-400";
  if (d2 >= 0) return "text-emerald-300";
  if (d2 >= -1) return "text-amber-300";
  return "text-rose-400";
}

export function DuoCard({ duo, rank, champDB, enemyMidKey, enemyJgKey }: Props) {
  const [open, setOpen] = useState(rank === 1);
  const mid = champDB[duo.midKey];
  const jg = champDB[duo.jgKey];
  const eMid = enemyMidKey !== undefined ? champDB[enemyMidKey] : undefined;
  const eJg  = enemyJgKey !== undefined ? champDB[enemyJgKey] : undefined;

  const tier = rank === 1 ? "S+" : rank <= 3 ? "S" : rank <= 6 ? "A" : rank <= 10 ? "B" : "C";
  const tierTone = rank === 1 ? "gold-grad text-primary-foreground"
    : rank <= 3 ? "bg-primary/20 text-primary border border-primary/40"
    : rank <= 6 ? "bg-accent/20 text-accent border border-accent/40"
    : rank <= 10 ? "bg-secondary text-secondary-foreground border border-border"
    : "bg-muted text-muted-foreground border border-border";

  return (
    <Card className="panel-clip overflow-hidden bg-card border border-card-border">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full p-3 flex items-center gap-3 hover-elevate text-left"
      >
        <div className={cn("font-mono-num font-bold text-base size-9 grid place-items-center rounded", tierTone)}>
          {tier}
        </div>
        <div className="flex items-center gap-2 min-w-0">
          <ChampIcon champ={mid} size={36} />
          <span className="text-primary/80 text-xs font-mono-num">+</span>
          <ChampIcon champ={jg} size={36} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold truncate">
            {duo.midName} <span className="text-muted-foreground font-normal">/</span> {duo.jgName}
          </div>
          <div className="text-[11px] text-muted-foreground">#{rank} of recommendations</div>
        </div>

        <div className="hidden sm:flex flex-col items-end leading-tight">
          <div className={cn("font-mono-num text-lg font-semibold", wrColor(duo.combinedWr))}>{fmt(duo.combinedWr, 2)}%</div>
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">composite WR</div>
        </div>

        <div className="hidden md:flex flex-col items-end leading-tight w-20">
          <div className={cn("font-mono-num text-lg font-semibold", d2Color(duo.combinedDelta))}>{fmtSigned(duo.combinedDelta, 2)}</div>
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Δ2</div>
        </div>

        <div className="flex flex-col items-end leading-tight w-16">
          <div className="font-mono-num text-lg font-semibold gold-text">{duo.finalScore.toFixed(0)}</div>
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">score</div>
        </div>

        {duo.doubleCountered && (
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="inline-flex items-center justify-center size-8 rounded bg-destructive/15 text-destructive border border-destructive/40">
                <AlertTriangle className="size-4" />
              </span>
            </TooltipTrigger>
            <TooltipContent>Both ally champs have a notably losing matchup against the enemy pick(s).</TooltipContent>
          </Tooltip>
        )}

        <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="border-t border-border/70 p-4 grid gap-4 md:grid-cols-2 bg-background/40">
          {/* Stats panel */}
          <div className="space-y-3">
            <SectionLabel icon={<Sword className="size-3.5" />}>Matchup data — {duo.midName}/{duo.jgName} vs enemies</SectionLabel>

            <div className="grid grid-cols-1 gap-2">
              <MatchupRow
                label={`${duo.midName} vs ${eMid?.name ?? "enemy mid"}`}
                weight="primary"
                stat={duo.midVsEnemyMid}
                disabled={enemyMidKey === undefined}
              />
              <MatchupRow
                label={`${duo.jgName} vs ${eJg?.name ?? "enemy jungler"}`}
                weight="primary"
                stat={duo.jgVsEnemyJg}
                disabled={enemyJgKey === undefined}
              />
              <MatchupRow
                label={`${duo.midName} vs ${eJg?.name ?? "enemy jungler"}`}
                weight="cross"
                stat={duo.midVsEnemyJg}
                disabled={enemyJgKey === undefined}
              />
              <MatchupRow
                label={`${duo.jgName} vs ${eMid?.name ?? "enemy mid"}`}
                weight="cross"
                stat={duo.jgVsEnemyMid}
                disabled={enemyMidKey === undefined}
              />
            </div>

            <SectionLabel icon={<Sparkles className="size-3.5" />}>Ally synergy — {duo.midName} + {duo.jgName}</SectionLabel>
            <SynergyBlock duo={duo} />
          </div>

          {/* Qualitative panel */}
          <div className="space-y-3">
            <SectionLabel icon={<Shield className="size-3.5" />}>
              Draft logic <span className="text-muted-foreground normal-case font-normal">(kit synergy, patch 26.08)</span>
            </SectionLabel>
            <div className="rounded border border-border/70 bg-card/50 p-3 text-sm leading-relaxed text-foreground/90">
              {duo.qualDescription}
            </div>
            <div className="flex items-center gap-3 pt-1">
              <Bar label="Stats score" value={duo.statsScore} tone="cyan" />
              <Bar label="Qualitative" value={duo.qualScore} tone="gold" />
            </div>
            {duo.doubleCountered && (
              <div className="rounded border border-destructive/40 bg-destructive/10 p-3 text-sm flex items-start gap-2">
                <AlertTriangle className="size-4 mt-0.5 text-destructive shrink-0" />
                <span><span className="font-semibold text-destructive">Counter-synergy warning.</span> This duo has multiple losing matchups against the enemy selection — consider a different pick.</span>
              </div>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}

function SectionLabel({ icon, children }: { icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
      {icon}{children}
    </div>
  );
}

function MatchupRow({ label, stat, weight, disabled }: { label: string; stat?: { vsWr: number; d2: number; n: number }; weight: "primary" | "cross"; disabled: boolean }) {
  return (
    <div className={cn("flex items-center justify-between rounded border border-border/60 bg-card/40 px-3 py-2 text-sm",
      disabled && "opacity-40")}>
      <div className="flex items-center gap-2 min-w-0">
        <span className={cn("inline-block size-1.5 rounded-full", weight === "primary" ? "bg-primary" : "bg-accent/60")} />
        <span className="truncate">{label}</span>
        {weight === "cross" && <span className="text-[10px] text-muted-foreground uppercase tracking-wider">cross-lane</span>}
      </div>
      <div className="flex items-center gap-3 shrink-0">
        <div className="font-mono-num text-right">
          <div className={cn("font-semibold", wrColor(stat?.vsWr))}>{fmt(stat?.vsWr, 2)}%</div>
          <div className={cn("text-[11px]", d2Color(stat?.d2))}>Δ2 {fmtSigned(stat?.d2, 2)}</div>
        </div>
        <div className="text-[10px] text-muted-foreground w-12 text-right">n={stat?.n ?? "—"}</div>
      </div>
    </div>
  );
}

function SynergyBlock({ duo }: { duo: DuoBreakdown }) {
  const rows: { label: string; wr?: number; d2?: number; n?: number; src: string }[] = [
    { label: `From ${duo.midName}'s team page`, wr: duo.synFromMid?.wr, d2: duo.synFromMid?.d2, n: duo.synFromMid?.n, src: "mid build-team" },
    { label: `From ${duo.jgName}'s team page`,  wr: duo.synFromJg?.wr,  d2: duo.synFromJg?.d2,  n: duo.synFromJg?.n,  src: "jg build-team"  },
    { label: "Reconciled (n-weighted average)",  wr: duo.synAvg?.wr,    d2: duo.synAvg?.d2,    n: duo.synAvg?.n,    src: "average"        },
  ];
  return (
    <div className="grid grid-cols-1 gap-1.5">
      {rows.map((r, i) => (
        <Tooltip key={i}>
          <TooltipTrigger asChild>
            <div className={cn("flex items-center justify-between rounded border border-border/60 bg-card/40 px-3 py-1.5 text-sm",
              i === 2 && "border-primary/40 bg-primary/5")}>
              <span className="truncate">{r.label}</span>
              <div className="flex items-center gap-3 shrink-0 font-mono-num">
                <span className={cn("font-semibold", wrColor(r.wr))}>{fmt(r.wr, 2)}%</span>
                <span className={cn("text-[11px]", d2Color(r.d2))}>Δ2 {fmtSigned(r.d2, 2)}</span>
                <span className="text-[10px] text-muted-foreground w-12 text-right">n={r.n ?? "—"}</span>
              </div>
            </div>
          </TooltipTrigger>
          <TooltipContent>Source: {r.src}</TooltipContent>
        </Tooltip>
      ))}
    </div>
  );
}

function Bar({ label, value, tone }: { label: string; value: number; tone: "cyan" | "gold" }) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className="flex-1">
      <div className="flex justify-between text-[10px] uppercase tracking-[0.18em] text-muted-foreground mb-1">
        <span>{label}</span><span className="font-mono-num">{v.toFixed(0)}</span>
      </div>
      <div className="h-1.5 bg-muted rounded overflow-hidden">
        <div
          className={cn("h-full", tone === "gold" ? "gold-grad" : "bg-accent")}
          style={{ width: `${v}%` }}
        />
      </div>
    </div>
  );
}
