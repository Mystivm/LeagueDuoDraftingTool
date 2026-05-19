import { useState, useCallback } from "react";
import { Sparkles, Loader2, ChevronDown, ChevronUp, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { DDragonChamp } from "@/lib/lolalytics";

export interface AllyTeammate {
  name: string;
  role: string; // "top" | "adc" | "support"
}

interface Props {
  enemyNames: string[];
  enabledMidNames: string[];
  enabledJgNames: string[];
  allyTeammates?: AllyTeammate[];
  champDB: Record<number, DDragonChamp>;
}

type Status = "idle" | "loading" | "done" | "error";

function formatAnalysis(text: string): React.ReactNode {
  const lines = text.split("\n");
  return lines.map((line, i) => {
    if (!line.trim()) return <div key={i} className="h-2" />;
    const boldified = line.split(/(\*\*[^*]+\*\*)/g).map((part, j) => {
      if (part.startsWith("**") && part.endsWith("**")) {
        return <span key={j} className="font-semibold text-foreground">{part.slice(2, -2)}</span>;
      }
      return part;
    });
    return <p key={i} className="leading-relaxed">{boldified}</p>;
  });
}

export function AiDraftAnalysis({ enemyNames, enabledMidNames, enabledJgNames, allyTeammates = [] }: Props) {
  const [status, setStatus] = useState<Status>("idle");
  const [analysis, setAnalysis] = useState<string>("");
  const [expanded, setExpanded] = useState(true);
  const [lastKey, setLastKey] = useState<string>("");

  const currentKey = [
    ...enemyNames,
    ...enabledMidNames,
    ...enabledJgNames,
    ...allyTeammates.map(t => `${t.role}:${t.name}`),
  ].join("|");
  const isDirty = lastKey !== "" && lastKey !== currentKey;

  const runAnalysis = useCallback(async () => {
    setStatus("loading");
    setExpanded(true);
    setLastKey(currentKey);
    try {
      const res = await fetch("/api/ai/draft-analysis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enemies: enemyNames,
          enabledMids: enabledMidNames,
          enabledJgs: enabledJgNames,
          allyTeammates,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({})) as { error?: string };
        throw new Error(err.error ?? "Request failed");
      }
      const data = await res.json() as { analysis: string };
      setAnalysis(data.analysis);
      setStatus("done");
    } catch (err) {
      setAnalysis(err instanceof Error ? err.message : "Unknown error");
      setStatus("error");
    }
  }, [currentKey, enemyNames, enabledMidNames, enabledJgNames, allyTeammates]);

  return (
    <div className={cn(
      "rounded-lg border transition-colors",
      status === "done" ? "border-primary/30 bg-primary/5" : "border-border/60 bg-card/40"
    )}>
      <div className="flex items-center gap-2 p-3">
        <Sparkles className="size-4 text-primary shrink-0" />
        <span className="text-sm font-medium flex-1">AI Kit Analysis</span>
        {isDirty && status === "done" && (
          <span className="text-[10px] text-amber-400 uppercase tracking-wide flex items-center gap-1">
            <TriangleAlert className="size-3" /> Draft changed
          </span>
        )}
        <Button
          size="sm"
          variant={status === "done" ? "outline" : "default"}
          className={cn(
            "h-7 text-xs gap-1.5",
            status !== "done" && "gold-grad text-primary-foreground"
          )}
          onClick={runAnalysis}
          disabled={status === "loading"}
        >
          {status === "loading" ? (
            <><Loader2 className="size-3 animate-spin" /> Analyzing…</>
          ) : status === "done" ? (
            <><Sparkles className="size-3" /> Re-analyze</>
          ) : (
            <><Sparkles className="size-3" /> Analyze</>
          )}
        </Button>
        {status === "done" && (
          <button
            onClick={() => setExpanded(e => !e)}
            className="text-muted-foreground hover:text-foreground transition-colors"
          >
            {expanded ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
          </button>
        )}
      </div>

      {status === "idle" && (
        <p className="px-3 pb-3 text-[11px] text-muted-foreground leading-relaxed">
          Click Analyze to get AI-powered kit synergy reasoning based on champion abilities from the League wiki.
          Stats from Lolalytics remain the primary ranking signal — this adds qualitative context.
        </p>
      )}

      {status === "loading" && (
        <div className="px-3 pb-3 space-y-1.5">
          {["w-3/4", "w-full", "w-5/6", "w-2/3"].map((w, i) => (
            <div key={i} className={cn("h-3 rounded bg-muted/50 animate-pulse", w)} />
          ))}
        </div>
      )}

      {status === "error" && (
        <p className="px-3 pb-3 text-[11px] text-rose-400">{analysis}</p>
      )}

      {status === "done" && expanded && (
        <div className="px-3 pb-3 text-[12px] text-muted-foreground space-y-0.5 border-t border-border/40 pt-3">
          {formatAnalysis(analysis)}
          <p className="text-[10px] text-muted-foreground/60 mt-3 pt-2 border-t border-border/30">
            AI analysis is supplementary — Lolalytics winrate data is the primary ranking signal.
            Powered by OpenAI via Replit AI Integrations.
          </p>
        </div>
      )}
    </div>
  );
}
