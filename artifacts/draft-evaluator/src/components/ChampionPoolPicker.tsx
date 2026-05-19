import { useState, useMemo, useCallback } from "react";
import { X, Search, Check, Users, ChevronRight } from "lucide-react";
import { type DDragonChamp, getDDragonVersion } from "@/lib/lolalytics";
import { type AllyChamp } from "@/lib/data";
import { cn } from "@/lib/utils";

interface Props {
  champDB: Record<number, DDragonChamp>;
  initialMids: AllyChamp[];
  initialJgs: AllyChamp[];
  remember: boolean;
  onApply: (mids: AllyChamp[], jgs: AllyChamp[], remember: boolean) => void;
  onClose: () => void;
}

const MAX_POOL = 5;
const DDRAGON_VER = getDDragonVersion();

function champImg(dd: DDragonChamp) {
  return `https://ddragon.leagueoflegends.com/cdn/${DDRAGON_VER}/img/champion/${dd.id}.png`;
}

function ddToAlly(dd: DDragonChamp): AllyChamp {
  return { key: Number(dd.key), name: dd.name, slug: dd.id.toLowerCase() };
}

interface SectionProps {
  label: string;
  pool: AllyChamp[];
  champDB: Record<number, DDragonChamp>;
  search: string;
  setSearch: (v: string) => void;
  results: DDragonChamp[];
  onAdd: (dd: DDragonChamp) => void;
  onRemove: (key: number) => void;
}

function PoolSection({ label, pool, champDB, search, setSearch, results, onAdd, onRemove }: SectionProps) {
  const full = pool.length >= MAX_POOL;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-[11px] uppercase tracking-[0.18em] gold-text font-semibold">{label}</span>
        <span className={cn(
          "text-[10px] font-mono-num px-1.5 py-0.5 rounded border",
          full
            ? "text-amber-300 border-amber-300/40 bg-amber-300/10"
            : "text-muted-foreground border-border/60"
        )}>
          {pool.length}/{MAX_POOL}
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5 min-h-[36px]">
        {pool.length === 0 && (
          <span className="text-[11px] text-muted-foreground italic">None selected</span>
        )}
        {pool.map(c => {
          const dd = champDB[c.key];
          return (
            <div
              key={c.key}
              className="flex items-center gap-1 pl-1 pr-1.5 py-0.5 rounded bg-card/80 border border-border/60 text-xs"
            >
              {dd && (
                <img
                  src={champImg(dd)}
                  className="size-5 rounded"
                  alt={c.name}
                  onError={e => { (e.target as HTMLImageElement).style.display = "none"; }}
                />
              )}
              <span className="text-[11px]">{c.name}</span>
              <button
                onClick={() => onRemove(c.key)}
                className="text-muted-foreground hover:text-rose-400 transition-colors ml-0.5"
                aria-label={`Remove ${c.name}`}
              >
                <X className="size-3" />
              </button>
            </div>
          );
        })}
      </div>

      <div className="relative">
        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3 text-muted-foreground pointer-events-none" />
        <input
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder={full ? `Pool full (${MAX_POOL}/${MAX_POOL})` : `Search champions…`}
          disabled={full}
          className={cn(
            "w-full pl-7 pr-3 py-1.5 text-xs bg-input/40 border border-border/60 rounded outline-none",
            "focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-colors",
            full && "opacity-40 cursor-not-allowed"
          )}
        />
      </div>

      {results.length > 0 && (
        <div className="border border-border/60 rounded bg-background/60 divide-y divide-border/40 max-h-48 overflow-y-auto">
          {results.map(dd => (
            <button
              key={dd.key}
              onClick={() => onAdd(dd)}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 hover:bg-card/60 transition-colors text-left"
            >
              <img
                src={champImg(dd)}
                className="size-6 rounded flex-shrink-0"
                alt={dd.name}
                onError={e => { (e.target as HTMLImageElement).style.display = "none"; }}
              />
              <span className="text-xs flex-1">{dd.name}</span>
              <ChevronRight className="size-3 text-muted-foreground" />
            </button>
          ))}
        </div>
      )}

      {search.trim() && results.length === 0 && (
        <p className="text-[11px] text-muted-foreground italic">No champions match "{search}"</p>
      )}
    </div>
  );
}

export function ChampionPoolPicker({ champDB, initialMids, initialJgs, remember: initialRemember, onApply, onClose }: Props) {
  const [mids, setMids] = useState<AllyChamp[]>(initialMids);
  const [jgs,  setJgs]  = useState<AllyChamp[]>(initialJgs);
  const [remember, setRemember] = useState(initialRemember);
  const [midSearch, setMidSearch] = useState("");
  const [jgSearch,  setJgSearch]  = useState("");

  const allChamps = useMemo(() =>
    Object.values(champDB).sort((a, b) => a.name.localeCompare(b.name)),
    [champDB]
  );

  const selectedKeys = useMemo(
    () => new Set([...mids, ...jgs].map(c => c.key)),
    [mids, jgs]
  );

  const midResults = useMemo(() => {
    if (!midSearch.trim()) return [];
    const q = midSearch.toLowerCase();
    return allChamps
      .filter(dd => !selectedKeys.has(Number(dd.key)) && dd.name.toLowerCase().includes(q))
      .slice(0, 8);
  }, [midSearch, allChamps, selectedKeys]);

  const jgResults = useMemo(() => {
    if (!jgSearch.trim()) return [];
    const q = jgSearch.toLowerCase();
    return allChamps
      .filter(dd => !selectedKeys.has(Number(dd.key)) && dd.name.toLowerCase().includes(q))
      .slice(0, 8);
  }, [jgSearch, allChamps, selectedKeys]);

  const addMid = useCallback((dd: DDragonChamp) => {
    if (mids.length >= MAX_POOL) return;
    setMids(prev => [...prev, ddToAlly(dd)]);
    setMidSearch("");
  }, [mids.length]);

  const addJg = useCallback((dd: DDragonChamp) => {
    if (jgs.length >= MAX_POOL) return;
    setJgs(prev => [...prev, ddToAlly(dd)]);
    setJgSearch("");
  }, [jgs.length]);

  const removeMid = (key: number) => setMids(prev => prev.filter(c => c.key !== key));
  const removeJg  = (key: number) => setJgs(prev =>  prev.filter(c => c.key !== key));

  const canApply = mids.length >= 1 && jgs.length >= 1;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="w-full max-w-2xl bg-card border border-card-border panel-clip shadow-2xl flex flex-col max-h-[90vh]">
        <div className="px-5 py-3 border-b border-border/70 bg-background/40 flex items-center justify-between flex-shrink-0">
          <div className="flex items-center gap-2">
            <Users className="size-4 gold-text" />
            <h2 className="font-mono-num text-sm font-bold uppercase tracking-[0.2em] gold-text">Champion Pool</h2>
            <span className="text-[10px] text-muted-foreground">— up to 5 per lane</span>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground transition-colors p-1">
            <X className="size-4" />
          </button>
        </div>

        <div className="p-5 flex-1 overflow-y-auto">
          <div className="grid grid-cols-2 gap-6">
            <PoolSection
              label="Mid Laners"
              pool={mids}
              champDB={champDB}
              search={midSearch}
              setSearch={setMidSearch}
              results={midResults}
              onAdd={addMid}
              onRemove={removeMid}
            />
            <PoolSection
              label="Junglers"
              pool={jgs}
              champDB={champDB}
              search={jgSearch}
              setSearch={setJgSearch}
              results={jgResults}
              onAdd={addJg}
              onRemove={removeJg}
            />
          </div>

          {(mids.length === 0 || jgs.length === 0) && (
            <p className="mt-4 text-[11px] text-rose-400 text-center">
              You need at least 1 mid laner and 1 jungler to generate recommendations.
            </p>
          )}
        </div>

        <div className="px-5 py-3 border-t border-border/70 bg-background/40 flex items-center justify-between gap-4 flex-shrink-0">
          <button
            onClick={() => setRemember(v => !v)}
            className="flex items-center gap-2 text-[12px] text-muted-foreground hover:text-foreground transition-colors"
          >
            <div className={cn(
              "size-4 rounded border flex items-center justify-center transition-colors flex-shrink-0",
              remember ? "gold-grad border-primary/40" : "border-border bg-background"
            )}>
              {remember && <Check className="size-2.5 text-primary-foreground" />}
            </div>
            Remember my pool across sessions
          </button>

          <button
            onClick={() => canApply && onApply(mids, jgs, remember)}
            disabled={!canApply}
            className={cn(
              "px-4 py-2 text-sm font-semibold rounded transition-all",
              canApply
                ? "gold-grad text-primary-foreground hover-elevate active-elevate-2"
                : "bg-muted text-muted-foreground cursor-not-allowed"
            )}
          >
            Apply & Load Data
          </button>
        </div>
      </div>
    </div>
  );
}
