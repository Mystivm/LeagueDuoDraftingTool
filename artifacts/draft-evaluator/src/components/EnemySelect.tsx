import { useMemo, useState } from "react";
import { Check, ChevronsUpDown, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { getDDragonVersion, type DDragonChamp } from "@/lib/lolalytics";

interface Props {
  label: string;
  candidates: number[]; // champion IDs in dropdown
  champDB: Record<number, DDragonChamp>;
  value?: number;
  onChange: (v?: number) => void;
  metaKeys?: Set<number>; // keys considered meta — others get a "non-meta" tag
  placeholder?: string;
}

export function EnemySelect({ label, candidates, champDB, value, onChange, metaKeys, placeholder = "Select an enemy..." }: Props) {
  const [open, setOpen] = useState(false);

  const items = useMemo(() => {
    const arr = candidates
      .map(k => ({ key: k, name: champDB[k]?.name ?? `#${k}`, id: champDB[k]?.id ?? "" }))
      .filter(c => c.name);
    arr.sort((a, b) => a.name.localeCompare(b.name));
    return arr;
  }, [candidates, champDB]);

  const selected = value !== undefined ? champDB[value] : undefined;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <label className="text-xs uppercase tracking-[0.18em] text-muted-foreground">{label}</label>
        {value !== undefined && (
          <button onClick={() => onChange(undefined)} className="text-xs text-muted-foreground hover-elevate rounded px-1.5 py-0.5 inline-flex items-center gap-1">
            <X className="size-3" /> clear
          </button>
        )}
      </div>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            role="combobox"
            className="w-full justify-between bg-input/40 border-border h-11 hover-elevate active-elevate-2"
          >
            {selected ? (
              <span className="flex items-center gap-2">
                <ChampIcon champ={selected} />
                <span className="font-medium">{selected.name}</span>
              </span>
            ) : (
              <span className="text-muted-foreground">{placeholder}</span>
            )}
            <ChevronsUpDown className="size-4 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
          <Command>
            <CommandInput placeholder={`Search ${items.length} champions...`} />
            <CommandList>
              <CommandEmpty>No champion found.</CommandEmpty>
              <CommandGroup>
                {items.map(it => {
                  const isMeta = !metaKeys || metaKeys.has(it.key);
                  return (
                    <CommandItem
                      key={it.key}
                      value={it.name}
                      onSelect={() => { onChange(it.key); setOpen(false); }}
                      className="gap-2"
                    >
                      <Check className={cn("size-4", value === it.key ? "opacity-100 text-primary" : "opacity-0")} />
                      <ChampIcon champ={{ id: it.id, name: it.name }} />
                      <span>{it.name}</span>
                      {!isMeta && (
                        <span className="ml-auto text-[10px] uppercase tracking-wider text-muted-foreground border border-border rounded px-1.5 py-0.5">
                          off-meta
                        </span>
                      )}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}

export function ChampIcon({ champ, size = 24 }: { champ: { id: string; name: string } | undefined; size?: number }) {
  if (!champ?.id) return <div className="rounded bg-muted" style={{ width: size, height: size }} />;
  // ddragon champion square — small and reliable.
  return (
    <img
      src={`https://ddragon.leagueoflegends.com/cdn/${getDDragonVersion()}/img/champion/${champ.id}.png`}
      alt={champ.name}
      width={size}
      height={size}
      className="rounded ring-1 ring-border object-cover shrink-0"
      loading="lazy"
    />
  );
}
