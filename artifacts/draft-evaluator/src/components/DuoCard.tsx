import { ChevronDown, AlertTriangle, Sword, Shield, Sparkles, Eye, TrendingUp, TrendingDown } from "lucide-react";
import { useState } from "react";
import { Card } from "@/components/ui/card";
import { ChampIcon } from "./EnemySelect";
import type { DuoBreakdown, BlindMatchup, FullDraftMatchup } from "@/lib/score";
import type { DDragonChamp } from "@/lib/lolalytics";
import { LANE_LABEL } from "@/lib/lolalytics";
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
function polarLabel(p: number) {
  if (p < 1.5) return { label: "Stable",     tone: "text-emerald-400 border-emerald-400/40 bg-emerald-400/10" };
  if (p < 2.5) return { label: "Balanced",   tone: "text-amber-300 border-amber-300/40 bg-amber-300/10" };
  if (p < 3.5) return { label: "Volatile",   tone: "text-orange-400 border-orange-400/40 bg-orange-400/10" };
  return         { label: "Polarizing", tone: "text-rose-400 border-rose-400/40 bg-rose-400/10" };
}

export function DuoCard({ duo, rank, champDB, enemyMidKey, enemyJgKey }: Props) {
  const [open, setOpen] = useState(rank === 1);
  const mid = champDB[duo.midKey];
  const jg = champDB[duo.jgKey];
  const eMid = enemyMidKey !== undefined ? champDB[enemyMidKey] : undefined;
  const eJg  = enemyJgKey !== undefined ? champDB[enemyJgKey] : undefined;
  const isBlind = duo.blind !== undefined;
  const isFullDraft = duo.fullDraft !== undefined;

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

        {isBlind && duo.blind && (
          <div className="hidden md:flex">
            <PolarChip polarization={duo.blind.polarization} />
          </div>
        )}

        <div className="hidden sm:flex flex-col items-end leading-tight">
          <div className={cn("font-mono-num text-lg font-semibold", wrColor(duo.combinedWr))}>{fmt(duo.combinedWr, 2)}%</div>
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{isBlind ? "expected WR" : "composite WR"}</div>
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
            {isBlind && duo.blind ? (
              <BlindStats duo={duo} champDB={champDB} />
            ) : isFullDraft && duo.fullDraft ? (
              <FullDraftStats duo={duo} champDB={champDB} />
            ) : (
              <EnemyAwareStats duo={duo} eMid={eMid} eJg={eJg} enemyMidKey={enemyMidKey} enemyJgKey={enemyJgKey} />
            )}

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

function EnemyAwareStats({ duo, eMid, eJg, enemyMidKey, enemyJgKey }: { duo: DuoBreakdown; eMid?: DDragonChamp; eJg?: DDragonChamp; enemyMidKey?: number; enemyJgKey?: number }) {
  return (
    <>
      <SectionLabel icon={<Sword className="size-3.5" />}>Matchup data — {duo.midName}/{duo.jgName} vs enemies</SectionLabel>
      <div className="grid grid-cols-1 gap-2">
        <MatchupRow label={`${duo.midName} vs ${eMid?.name ?? "enemy mid"}`}     weight="primary" stat={duo.midVsEnemyMid} disabled={enemyMidKey === undefined} />
        <MatchupRow label={`${duo.jgName} vs ${eJg?.name ?? "enemy jungler"}`}    weight="primary" stat={duo.jgVsEnemyJg}  disabled={enemyJgKey  === undefined} />
        <MatchupRow label={`${duo.midName} vs ${eJg?.name ?? "enemy jungler"}`}   weight="cross"   stat={duo.midVsEnemyJg} disabled={enemyJgKey  === undefined} />
        <MatchupRow label={`${duo.jgName} vs ${eMid?.name ?? "enemy mid"}`}        weight="cross"   stat={duo.jgVsEnemyMid} disabled={enemyMidKey === undefined} />
      </div>
    </>
  );
}

function BlindStats({ duo, champDB }: { duo: DuoBreakdown; champDB: Record<number, DDragonChamp> }) {
  const b = duo.blind!;
  const polar = polarLabel(b.polarization);
  return (
    <>
      <SectionLabel icon={<Eye className="size-3.5" />}>Blind-pick fitness — meta-weighted across {b.poolSize} matchups</SectionLabel>

      <div className="grid grid-cols-3 gap-2">
        <Stat label="Vs enemy mids" value={`${b.expectedWrVsMids.toFixed(2)}%`} tone={wrColor(b.expectedWrVsMids)} />
        <Stat label="Vs enemy jgs"  value={`${b.expectedWrVsJgs.toFixed(2)}%`} tone={wrColor(b.expectedWrVsJgs)} />
        <Stat label="Polarization"  value={`σ ${b.polarization.toFixed(2)}`}  tone={polar.tone.split(" ")[0]} extra={
          <span className={cn("text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded border mt-0.5", polar.tone)}>{polar.label}</span>
        } />
      </div>

      <SectionLabel icon={<TrendingDown className="size-3.5" />}>Worst matchups (avoid getting countered into)</SectionLabel>
      <MatchupList rows={b.worstMatchups} champDB={champDB} kind="bad" />

      <SectionLabel icon={<TrendingUp className="size-3.5" />}>Best matchups (free wins if they pick this)</SectionLabel>
      <MatchupList rows={b.bestMatchups} champDB={champDB} kind="good" />
    </>
  );
}

function FullDraftStats({ duo, champDB }: { duo: DuoBreakdown; champDB: Record<number, DDragonChamp> }) {
  const f = duo.fullDraft!;
  // Sort matchups by lane importance descending so the heaviest signals show first.
  const ordered = [...f.matchups].sort((a, b) => b.laneWeight - a.laneWeight);
  return (
    <>
      <SectionLabel icon={<Sword className="size-3.5" />}>
        Full draft matchups — duo vs {ordered.length} enemy {ordered.length === 1 ? "lane" : "lanes"}
      </SectionLabel>
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Expected duo WR" value={`${f.expectedWr.toFixed(2)}%`} tone={wrColor(f.expectedWr)} />
        <Stat label="Expected Δ2" value={fmtSigned(f.expectedD2, 2)} tone={d2Color(f.expectedD2)} />
      </div>
      <div className="grid grid-cols-1 gap-1.5">
        {ordered.map(m => (
          <FullDraftRow key={m.enemyLane} m={m} duo={duo} champDB={champDB} />
        ))}
      </div>
    </>
  );
}

function FullDraftRow({ m, duo, champDB }: { m: FullDraftMatchup; duo: DuoBreakdown; champDB: Record<number, DDragonChamp> }) {
  const enemy = champDB[m.enemyCid];
  return (
    <div className="rounded border border-border/60 bg-card/40 px-3 py-2">
      <div className="flex items-center gap-2">
        <ChampIcon champ={enemy} size={22} />
        <span className="text-sm truncate">{enemy?.name ?? `#${m.enemyCid}`}</span>
        <span className="text-[10px] uppercase tracking-wider text-muted-foreground">{LANE_LABEL[m.enemyLane]}</span>
        <span className="text-[10px] font-mono-num text-primary/80 ml-auto">w{m.laneWeight.toFixed(2)}</span>
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 mt-1.5 text-[11px] font-mono-num">
        <SideRow label={duo.midName} stat={m.midSide} />
        <SideRow label={duo.jgName}  stat={m.jgSide} />
      </div>
      {m.duoVsWr !== undefined && (
        <div className="flex items-center justify-between mt-1.5 pt-1.5 border-t border-border/50 text-[11px] font-mono-num">
          <span className="text-muted-foreground uppercase tracking-wider text-[10px]">Duo avg</span>
          <span className="flex items-center gap-3">
            <span className={cn("font-semibold", wrColor(m.duoVsWr))}>{m.duoVsWr.toFixed(2)}%</span>
            <span className={cn(d2Color(m.duoD2))}>Δ2 {fmtSigned(m.duoD2, 2)}</span>
          </span>
        </div>
      )}
    </div>
  );
}

function SideRow({ label, stat }: { label: string; stat?: { vsWr: number; d2: number; n: number } }) {
  if (!stat) {
    return (
      <div className="flex items-center justify-between text-muted-foreground/60">
        <span className="truncate">{label}</span>
        <span>—</span>
      </div>
    );
  }
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="truncate text-foreground/80">{label}</span>
      <span className="flex items-center gap-2 shrink-0">
        <span className={cn(wrColor(stat.vsWr))}>{stat.vsWr.toFixed(2)}%</span>
        <span className={cn("text-[10px]", d2Color(stat.d2))}>Δ{fmtSigned(stat.d2, 1)}</span>
      </span>
    </div>
  );
}

function MatchupList({ rows, champDB, kind }: { rows: BlindMatchup[]; champDB: Record<number, DDragonChamp>; kind: "good" | "bad" }) {
  if (rows.length === 0) return <div className="text-xs text-muted-foreground italic">No matchups with enough data.</div>;
  return (
    <div className="grid grid-cols-1 gap-1.5">
      {rows.map(r => {
        const champ = champDB[r.cid];
        return (
          <div key={`${r.lane}-${r.cid}`} className={cn("flex items-center gap-2 rounded border px-3 py-1.5 text-sm",
            kind === "good" ? "border-emerald-400/30 bg-emerald-400/5" : "border-rose-400/30 bg-rose-400/5")}>
            <ChampIcon champ={champ} size={22} />
            <span className="truncate">{champ?.name ?? `#${r.cid}`}</span>
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground">{r.lane === "mid" ? "mid" : "jungle"}</span>
            <div className="flex items-center gap-3 ml-auto shrink-0 font-mono-num">
              <span className={cn("font-semibold", wrColor(r.vsWr))}>{r.vsWr.toFixed(2)}%</span>
              <span className={cn("text-[11px]", d2Color(r.d2))}>Δ2 {fmtSigned(r.d2, 2)}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Stat({ label, value, tone, extra }: { label: string; value: string; tone?: string; extra?: React.ReactNode }) {
  return (
    <div className="rounded border border-border/60 bg-card/40 px-3 py-2 flex flex-col">
      <span className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</span>
      <span className={cn("font-mono-num text-base font-semibold", tone)}>{value}</span>
      {extra}
    </div>
  );
}

function PolarChip({ polarization }: { polarization: number }) {
  const p = polarLabel(polarization);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className={cn("text-[10px] uppercase tracking-wider px-2 py-1 rounded border font-mono-num", p.tone)}>
          {p.label} σ{polarization.toFixed(1)}
        </span>
      </TooltipTrigger>
      <TooltipContent>
        Polarization = standard deviation of Δ2 across the meta matchup pool.<br />
        Lower = more consistent, fewer hard counters. Higher = boom-or-bust.
      </TooltipContent>
    </Tooltip>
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
