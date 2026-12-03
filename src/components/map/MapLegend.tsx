import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, RotateCcw, Search, X } from 'lucide-react';
import { GlossaryHint } from '@/components/layout/GlossaryHint';
import {
  CollapsiblePanel,
  CollapsibleRoot,
  CollapsibleTrigger,
} from '@/components/smoothui/collapsible';
import Input from '@/components/smoothui/input';
import SmoothButton from '@/components/smoothui/smooth-button';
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
  onResetView?: () => void;
}

export function MapLegend({
  summaries,
  sensors = [],
  totalSensors,
  corridorCount,
  selectedClient,
  onSelectClient,
  onSelectSensor,
  onResetView,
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

  const handleJumpSensor = (sensorId: string) => {
    if (typeof window !== 'undefined' && window.innerWidth < 640) {
      setExpanded(false);
    }
    onSelectSensor?.(sensorId);
  };

  return (
    <section
      aria-label="Client map legend"
      className="pointer-events-auto w-72 max-w-[calc(100vw-2rem)]"
    >
      <CollapsibleRoot
        className="rounded-xl border border-border/80 bg-card/94 text-card-foreground shadow-lg backdrop-blur-md"
        onOpenChange={setExpanded}
        open={expanded}
      >
        <div className="flex items-center justify-between gap-2 px-3.5 py-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-sm font-semibold tracking-wide text-foreground">
              Clients ({summaries.length})
            </span>
            <GlossaryHint term="Client" />
          </div>

          <div className="flex items-center gap-1">
            {selectedClient !== null && (
              <SmoothButton
                aria-label="Reset client filter"
                className="h-9 px-2.5 text-sm font-medium text-brand hover:bg-brand/10"
                onClick={() => {
                  onSelectClient(null);
                  onResetView?.();
                }}
                size="sm"
                type="button"
                variant="ghost"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                All
              </SmoothButton>
            )}
            <CollapsibleTrigger
              aria-label={expanded ? 'Collapse legend' : 'Expand legend'}
              className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-md border-0 p-0 text-muted-foreground hover:bg-muted/70 hover:text-foreground"
              hideChevron
            >
              <span className="flex items-center justify-center">
                {expanded ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronUp className="h-4 w-4" />
                )}
              </span>
            </CollapsibleTrigger>
          </div>
        </div>

        <div className="border-t border-border/60 px-3.5 py-1.5 text-xs text-muted-foreground tabular-nums">
          {totalSensors.toLocaleString()} Sensors · {corridorCount} Corridors
        </div>

        <CollapsiblePanel className="border-t border-border/60 [&>div]:p-0">
          <div className="px-3 py-2.5">
            <div className="relative flex items-center">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3 h-4 w-4 text-muted-foreground"
              />
              <Input
                aria-label="Filter Clients or jump to Sensor ID"
                className="h-10 border-border/80 bg-background/70 pr-9 pl-9 text-sm text-foreground placeholder:text-muted-foreground md:text-sm"
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    if (matchingSensors.length > 0 && onSelectSensor) {
                      handleJumpSensor(String(matchingSensors[0].properties.id));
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
                <SmoothButton
                  aria-label="Clear filter query"
                  className="absolute right-0.5 h-9 w-9 text-muted-foreground hover:text-foreground"
                  onClick={() => setQuery('')}
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                >
                  <X className="h-4 w-4" />
                </SmoothButton>
              )}
            </div>
          </div>

          <div className="max-h-32 overflow-y-auto border-t border-border/60 py-1 sm:max-h-56">
            {matchingSensors.length > 0 && (
              <div className="border-b border-border/50 pb-1">
                {matchingSensors.map((s) => (
                  <button
                    key={s.properties.id}
                    className="flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 px-3.5 py-2 text-left text-sm hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => handleJumpSensor(String(s.properties.id))}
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
                    'flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 px-3.5 py-2 text-left text-sm transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    isSelected && 'bg-brand/15 font-semibold text-foreground',
                    isDimmed && 'opacity-75',
                  )}
                  onClick={() => onSelectClient(isSelected ? null : row.client)}
                  type="button"
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span
                      aria-hidden="true"
                      className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/20 dark:ring-white/25"
                      style={{ backgroundColor: row.color }}
                    />
                    <span className="truncate font-mono text-sm">{row.client}</span>
                  </span>

                  <span className="flex shrink-0 items-center gap-2 font-mono text-sm text-muted-foreground tabular-nums">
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
              <p className="px-3.5 py-2.5 text-sm text-muted-foreground">
                No matching Client or Sensor ID.
              </p>
            )}
          </div>
        </CollapsiblePanel>
      </CollapsibleRoot>
    </section>
  );
}
