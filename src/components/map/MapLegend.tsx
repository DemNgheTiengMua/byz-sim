import { useState } from 'react';
import { ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';
import { GlossaryHint } from '@/components/layout/GlossaryHint';
import type { MapClientSummary } from '@/core/mapData';
import { cn } from '@/lib/utils';

interface MapLegendProps {
  summaries: MapClientSummary[];
  totalSensors: number;
  corridorCount: number;
  selectedClient: string | null;
  onSelectClient: (client: string | null) => void;
}

export function MapLegend({
  summaries,
  totalSensors,
  corridorCount,
  selectedClient,
  onSelectClient,
}: MapLegendProps) {
  const [expanded, setExpanded] = useState(true);

  const ordered = [...summaries].sort(
    (a, b) => b.sensorCount - a.sensorCount || a.client.localeCompare(b.client),
  );

  return (
    <section
      aria-label="Client map legend"
      className="pointer-events-auto w-72 max-w-[calc(100vw-2.5rem)] rounded-xl border border-border/80 bg-card/92 text-card-foreground shadow-lg backdrop-blur-md"
    >
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-xs font-semibold tracking-wide text-foreground uppercase">
            Clients ({summaries.length})
          </span>
          <GlossaryHint term="Client" />
          <GlossaryHint term="Corridor" />
        </div>

        <div className="flex items-center gap-1">
          {selectedClient !== null && (
            <button
              aria-label="Reset client filter"
              className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-brand hover:bg-brand/10"
              onClick={() => onSelectClient(null)}
              type="button"
            >
              <RotateCcw className="h-3 w-3" />
              All
            </button>
          )}
          <button
            aria-expanded={expanded}
            aria-label={expanded ? 'Collapse legend' : 'Expand legend'}
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted/70 hover:text-foreground"
            onClick={() => setExpanded((v) => !v)}
            type="button"
          >
            {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-border/60 px-3.5 py-1.5 text-[11px] text-muted-foreground tabular-nums">
        <span>
          {totalSensors.toLocaleString()} Sensors · {corridorCount} Corridors
        </span>
        <GlossaryHint term="Sensor" />
      </div>

      {expanded && (
        <div className="max-h-56 overflow-y-auto border-t border-border/60 py-1">
          {ordered.map((row) => {
            const isSelected = selectedClient === row.client;
            const isDimmed = selectedClient !== null && !isSelected;

            return (
              <button
                key={row.client}
                className={cn(
                  'flex w-full cursor-pointer items-center justify-between gap-2 px-3.5 py-1.5 text-left text-xs transition-opacity hover:bg-muted/60',
                  isSelected && 'bg-brand/12 font-semibold text-foreground',
                  isDimmed && 'opacity-45',
                )}
                onClick={() => onSelectClient(isSelected ? null : row.client)}
                type="button"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/20 dark:ring-white/25"
                    style={{ backgroundColor: row.color }}
                  />
                  <span className="truncate font-mono text-[11.5px]">{row.client}</span>
                </span>

                <span className="flex shrink-0 items-center gap-2 font-mono text-[11px] text-muted-foreground tabular-nums">
                  {typeof row.localGain === 'number' && Number.isFinite(row.localGain) && (
                    <span className="text-green-ink">
                      {row.localGain > 0 ? `+${row.localGain.toFixed(1)}` : row.localGain.toFixed(1)}
                    </span>
                  )}
                  <span>{row.sensorCount}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
