import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, RotateCcw, Search, X } from 'lucide-react';
import { GlossaryHint } from '@/components/layout/GlossaryHint';
import type { MapClientSummary } from '@/core/mapData';
import type { SensorFeature } from '@/core/types';
import { cn } from '@/lib/utils';

interface MapLegendProps {
  summaries: MapClientSummary[];
  sensors?: SensorFeature[];
  totalSensors: number;
  corridorCount: number;
  selectedClient: string | null;
  onSelectClient: (client: string | null) => void;
  onSelectSensor?: (sensorId: string) => void;
}

export function MapLegend({
  summaries,
  sensors = [],
  totalSensors,
  corridorCount,
  selectedClient,
  onSelectClient,
  onSelectSensor,
}: MapLegendProps) {
  const [expanded, setExpanded] = useState(() =>
    typeof window === 'undefined' ? true : window.innerWidth >= 640,
  );
  const [query, setQuery] = useState('');

  const trimmed = query.trim().toLowerCase();

  const ordered = useMemo(() => {
    const base = [...summaries].sort(
      (a, b) => b.sensorCount - a.sensorCount || a.client.localeCompare(b.client),
    );
    if (!trimmed) return base;
    return base.filter(
      (row) =>
        row.client.toLowerCase().includes(trimmed) ||
        row.corridorNames.some((c) => c.toLowerCase().includes(trimmed)),
    );
  }, [summaries, trimmed]);

  const matchingSensors = useMemo(() => {
    if (!trimmed || trimmed.length < 2 || !onSelectSensor) return [];
    const hits: SensorFeature[] = [];
    for (const s of sensors) {
      if (String(s.properties.id).toLowerCase().includes(trimmed)) {
        hits.push(s);
        if (hits.length >= 4) break;
      }
    }
    return hits;
  }, [sensors, trimmed, onSelectSensor]);

  return (
    <section
      aria-label="Client map legend"
      className="pointer-events-auto w-64 max-w-[calc(100vw-4.5rem)] rounded-xl border border-border/80 bg-card/94 text-card-foreground shadow-lg backdrop-blur-md sm:w-72"
    >
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-xs font-semibold tracking-wide text-foreground uppercase">
            Clients ({summaries.length})
          </span>
          <GlossaryHint term="Client" />
        </div>

        <div className="flex items-center gap-1">
          {selectedClient !== null && (
            <button
              aria-label="Reset client filter"
              className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-brand hover:bg-brand/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted/70 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => setExpanded((v) => !v)}
            type="button"
          >
            {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <div className="border-t border-border/60 px-3.5 py-1.5 text-xs text-muted-foreground tabular-nums">
        {totalSensors.toLocaleString()} Sensors · {corridorCount} Corridors
      </div>

      {expanded && (
        <>
          <div className="border-t border-border/60 px-2.5 py-2">
            <div className="relative flex items-center">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted-foreground"
              />
              <input
                aria-label="Filter Clients or jump to Sensor ID"
                className="h-8 w-full rounded-md border border-border/80 bg-background/70 pl-8 pr-7 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    if (matchingSensors.length > 0 && onSelectSensor) {
                      onSelectSensor(String(matchingSensors[0].properties.id));
                    } else if (ordered.length > 0) {
                      onSelectClient(ordered[0].client);
                    }
                  } else if (e.key === 'Escape' && query) {
                    e.stopPropagation();
                    setQuery('');
                  }
                }}
                placeholder="Filter client or Sensor ID..."
                type="text"
                value={query}
              />
              {query && (
                <button
                  aria-label="Clear filter query"
                  className="absolute right-1.5 inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded text-muted-foreground hover:text-foreground"
                  onClick={() => setQuery('')}
                  type="button"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          <div className="max-h-40 overflow-y-auto border-t border-border/60 py-1 sm:max-h-52">
            {matchingSensors.length > 0 && (
              <div className="border-b border-border/50 pb-1">
                {matchingSensors.map((s) => (
                  <button
                    key={s.properties.id}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 px-3.5 py-1.5 text-left text-xs hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => onSelectSensor?.(String(s.properties.id))}
                    type="button"
                  >
                    <span className="font-mono font-medium text-foreground">
                      Sensor {s.properties.id}
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {s.properties.fwy}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {ordered.map((row) => {
              const isSelected = selectedClient === row.client;
              const isDimmed = selectedClient !== null && !isSelected;

              return (
                <button
                  key={row.client}
                  aria-pressed={isSelected}
                  className={cn(
                    'flex w-full cursor-pointer items-center justify-between gap-2 px-3.5 py-1.5 text-left text-xs transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    isSelected && 'bg-brand/15 font-semibold text-foreground',
                    isDimmed && 'opacity-75',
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
                    <span className="truncate font-mono text-xs">{row.client}</span>
                  </span>

                  <span className="flex shrink-0 items-center gap-2 font-mono text-xs text-muted-foreground tabular-nums">
                    {typeof row.localGain === 'number' && Number.isFinite(row.localGain) && (
                      <span className="text-green-ink">
                        {row.localGain > 0
                          ? `+${row.localGain.toFixed(1)}`
                          : row.localGain.toFixed(1)}
                      </span>
                    )}
                    <span>{row.sensorCount}</span>
                  </span>
                </button>
              );
            })}

            {ordered.length === 0 && matchingSensors.length === 0 && (
              <p className="px-3.5 py-2 text-xs text-muted-foreground">
                No matching Client or Sensor ID.
              </p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
