import { useMemo } from 'react';
import { AlertTriangle, ShieldAlert, Upload } from 'lucide-react';
import { GlossaryHint } from '@/components/layout/GlossaryHint';
import Alert from '@/components/smoothui/alert';
import SmoothButton from '@/components/smoothui/smooth-button';
import { ToggleGroupItem, ToggleGroupRoot } from '@/components/smoothui/toggle-group';
import {
  type BreakingPointCell,
  buildBreakingPointMatrix,
  formatNullableMetric,
  formatRatioPct,
  MISSING_SLATE_CLASS,
} from '@/core/matrixData';
import type { BreakingPointRow } from '@/core/types';
import { cn } from '@/lib/utils';

interface BreakingPointTableProps {
  rows: BreakingPointRow[] | null;
  attack: string;
  onAttackChange: (attack: string) => void;
  selectedKey: string | null;
  onSelectCell: (cell: BreakingPointCell) => void;
  onRequestUpload: () => void;
}

function describeCeiling(aggregator: string, ceiling: number | null, nClients: number) {
  if (ceiling === null) return null;
  const exact = ceiling / nClients;
  return `${aggregator} ≤ ${ceiling}/${nClients} = ${(exact * 100).toFixed(1)}% (${exact.toFixed(4)})`;
}

function cellClass(cell: BreakingPointCell): string {
  if (cell.unflaggedR4Count > 0) {
    return 'border-destructive/45 bg-destructive/15 hover:bg-destructive/25';
  }
  if (cell.exceedsCeiling) {
    return 'border-border bg-muted/55 hover:bg-muted/75';
  }
  if (cell.above110Count > 0) {
    return 'border-brand/40 bg-brand/15 hover:bg-brand/25';
  }
  return 'border-border/80 bg-muted/35 hover:bg-muted/65';
}

/**
 * V3 Breaking Point sweep: 4 aggregators × 11 adversarial ratios for one attack,
 * with exact integer Byzantine ceilings and the R4 unflagged bulyan row count.
 */
export function BreakingPointTable({
  rows,
  attack,
  onAttackChange,
  selectedKey,
  onSelectCell,
  onRequestUpload,
}: BreakingPointTableProps) {
  const matrix = useMemo(() => buildBreakingPointMatrix(rows, attack), [rows, attack]);

  const ceilingByAggregator = useMemo(() => {
    const map = new Map<string, { ceiling: number | null; nClients: number }>();
    for (const cell of matrix.cells.values()) {
      if (!map.has(cell.aggregator)) {
        map.set(cell.aggregator, {
          ceiling: cell.byzantineCeiling,
          nClients: cell.nClients,
        });
      }
    }
    return map;
  }, [matrix]);

  if (!rows || rows.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-border bg-card/85 px-6 py-12 text-center">
        <p className="font-display text-base font-semibold text-foreground">
          Breaking-Point Ratio Sweep not loaded
        </p>
        <p className="max-w-md text-sm text-muted-foreground">
          Upload or drop <span className="font-mono text-foreground">breaking_point.csv</span>{' '}
          in Data &amp; Control to inspect aggregator breaking points and exact Byzantine
          ceilings.
        </p>
        <SmoothButton
          color="accent"
          onClick={onRequestUpload}
          prefix={<Upload className="h-4 w-4" />}
          variant="candy"
        >
          Upload breaking_point.csv
        </SmoothButton>
      </div>
    );
  }

  const sampleCell = matrix.cells.values().next().value as BreakingPointCell | undefined;
  const nClients = sampleCell?.nClients ?? 22;
  const bulyanInfo = ceilingByAggregator.get('bulyan');
  const bulyanCeiling = bulyanInfo?.ceiling;
  const bulyanClients = bulyanInfo?.nClients ?? nClients;
  const bulyanCeilingLabel =
    bulyanCeiling !== null && bulyanCeiling !== undefined
      ? `${bulyanCeiling}/${bulyanClients} = ${((bulyanCeiling / bulyanClients) * 100).toFixed(1)}%`
      : 'exact integer ceiling';

  return (
    <section className="space-y-3">
      {matrix.unflaggedBulyanCount > 0 && (
        <Alert
          className="border-destructive/45 bg-destructive/15 text-destructive-ink"
          icon={<ShieldAlert className="h-4 w-4" />}
          title={`R4: ${matrix.unflaggedBulyanCount} unflagged out-of-bound bulyan rows`}
          variant="destructive"
        >
          {matrix.unflaggedBulyanCount} bulyan runs across all attacks use f above the exact
          integer ceiling ({bulyanCeilingLabel}) yet are marked{' '}
          <span className="font-mono">invalid = 0</span>. The asymptotic 0.25 bound is never
          used.
        </Alert>
      )}

      <div className="rounded-xl border border-border bg-card/85">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/80 px-4 py-3">
          <div className="min-w-0">
            <h2 className="inline-flex items-center gap-1 font-display text-base font-semibold text-foreground">
              V3 Breaking Point · {attack}
              <GlossaryHint term="Byzantine Ceiling" />
            </h2>
            <p className="text-xs text-muted-foreground">
              {matrix.aggregators.length} aggregators × {matrix.ratios.length} ratios · n ={' '}
              {nClients} clients · f = ceil(ratio × n)
            </p>
          </div>

          <ToggleGroupRoot
            aria-label="Breaking point attack"
            onValueChange={(values) => {
              const next = values[0];
              if (next) onAttackChange(next);
            }}
            type="single"
            value={[attack]}
          >
            {matrix.attacks.map((name) => (
              <ToggleGroupItem className="h-8 px-3 font-mono text-xs" key={name} value={name}>
                {name}
              </ToggleGroupItem>
            ))}
          </ToggleGroupRoot>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="px-2.5 py-2 font-mono text-xs font-semibold text-foreground" scope="col">
                  Ratio
                </th>
                <th className="px-2 py-2 font-mono text-xs font-medium text-muted-foreground" scope="col">
                  expected f
                </th>
                {matrix.aggregators.map((agg) => {
                  const info = ceilingByAggregator.get(agg);
                  const note = info
                    ? describeCeiling(agg, info.ceiling, info.nClients)
                    : null;
                  return (
                    <th
                      className="px-1.5 py-2 text-center font-mono text-xs font-medium text-muted-foreground"
                      key={agg}
                      scope="col"
                    >
                      <div className="text-foreground">{agg}</div>
                      <div className="mt-0.5 text-[11px] font-normal">
                        {note ?? 'no ceiling'}
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody className="divide-y divide-border/70">
              {matrix.ratios.map((ratio) => {
                const first = matrix.cells.get(`${matrix.aggregators[0]}|${ratio}`);
                return (
                  <tr className="hover:bg-muted/20" key={ratio}>
                    <th
                      className="px-2.5 py-1.5 font-mono text-xs font-medium text-foreground tabular-nums"
                      scope="row"
                    >
                      {formatRatioPct(ratio)}
                    </th>
                    <td className="px-2 py-1.5 font-mono text-xs text-muted-foreground tabular-nums">
                      f = {first?.expectedF ?? 'null'}
                    </td>
                    {matrix.aggregators.map((agg) => {
                      const key = `${agg}|${ratio}`;
                      const cell = matrix.cells.get(key);
                      if (!cell) {
                        return (
                          <td className="p-1 text-center" key={key}>
                            <span className={cn('font-mono text-xs', MISSING_SLATE_CLASS)}>
                              null
                            </span>
                          </td>
                        );
                      }
                      return (
                        <td className="p-1" key={key}>
                          <button
                            className={cn(
                              'flex w-full cursor-pointer flex-col items-center justify-center gap-0.5 rounded-md border px-1.5 py-1.5 font-mono text-xs text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                              cellClass(cell),
                              selectedKey === key &&
                                'ring-2 ring-brand ring-offset-1 ring-offset-card'
                            )}
                            onClick={() => onSelectCell(cell)}
                            title={cell.titleTooltip}
                            type="button"
                          >
                            <span className="font-semibold tabular-nums">
                              {formatNullableMetric(cell.meanMae, 2)}
                            </span>
                            <span className="flex flex-wrap items-center justify-center gap-1 text-[11px] leading-tight">
                              {cell.above110Count > 0 && (
                                <span className="rounded bg-brand/20 px-1 text-brand-ink tabular-nums">
                                  &gt;110% {cell.above110Count}/{cell.rows.length}
                                </span>
                              )}
                              {cell.unflaggedR4Count > 0 && (
                                <span className="inline-flex items-center gap-0.5 rounded bg-destructive/20 px-1 text-destructive-ink tabular-nums">
                                  <AlertTriangle aria-hidden="true" className="h-3 w-3" />
                                  R4 ×{cell.unflaggedR4Count}
                                </span>
                              )}
                              {cell.exceedsCeiling && cell.unflaggedR4Count === 0 && (
                                <span
                                  className={cn(
                                    'rounded bg-muted px-1',
                                    MISSING_SLATE_CLASS
                                  )}
                                >
                                  &gt; ceiling
                                </span>
                              )}
                            </span>
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
