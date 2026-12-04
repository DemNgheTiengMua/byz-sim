import { Fragment, useMemo } from 'react';
import { AlertTriangle, Upload } from 'lucide-react';
import SmoothButton from '@/components/smoothui/smooth-button';
import {
  buildTier1Matrix,
  formatNullableMetric,
  MISSING_SLATE_CLASS,
  type Tier1Cell,
} from '@/core/matrixData';
import type { Tier1Row } from '@/core/types';
import { cn } from '@/lib/utils';

interface Tier1HeatmapProps {
  rows: Tier1Row[] | null;
  selectedKey: string | null;
  onSelectCell: (cell: Tier1Cell) => void;
  onRequestUpload: () => void;
}

function getTier1HeatClass(
  meanMae: number | null,
  minMae: number,
  maxMae: number,
  r8Collapsed: boolean,
  hasInvalid: boolean
): string {
  if (hasInvalid && !r8Collapsed) {
    return 'border-destructive/45 bg-destructive/15 text-foreground hover:bg-destructive/25';
  }
  if (r8Collapsed) {
    return 'border-amber/40 bg-amber/15 text-foreground hover:bg-amber/25';
  }
  if (meanMae === null) {
    return cn('border-border bg-muted/40', MISSING_SLATE_CLASS);
  }
  const span = maxMae - minMae;
  const t = span > 0 ? Math.max(0, Math.min(1, (meanMae - minMae) / span)) : 0;

  if (t >= 0.55) {
    return 'border-brand/45 bg-brand/30 text-foreground hover:bg-brand/40';
  }
  if (t >= 0.2) {
    return 'border-brand/35 bg-brand/15 text-foreground hover:bg-brand/25';
  }
  return 'border-border/80 bg-muted/35 text-foreground hover:bg-muted/65';
}

function formatColumnLabel(aggregator: string) {
  const parts = aggregator.split('_');
  if (parts.length <= 1) return aggregator;
  return parts.map((part, idx) => (
    <Fragment key={`${aggregator}-${idx}`}>
      {idx > 0 ? (
        <>
          _<wbr />
        </>
      ) : null}
      {part}
    </Fragment>
  ));
}

/**
 * Transposed V3 Tier 1 matrix (14 Attack rows × 10 Aggregator columns).
 * Fits 10 columns cleanly within max-w-6xl on desktop without horizontal scroll.
 */
export function Tier1Heatmap({
  rows,
  selectedKey,
  onSelectCell,
  onRequestUpload,
}: Tier1HeatmapProps) {
  const matrix = useMemo(() => buildTier1Matrix(rows), [rows]);

  if (!rows || rows.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-border bg-card/85 px-6 py-12 text-center">
        <p className="font-display text-base font-semibold text-foreground">
          Main Experiment Runs (tier1.csv) not loaded
        </p>
        <p className="max-w-md text-sm text-muted-foreground">
          Upload or drop <span className="font-mono text-foreground">tier1.csv</span> in
          Data &amp; Control to inspect the 14 × 10 V3 Tier 1 matrix.
        </p>
        <SmoothButton
          color="accent"
          onClick={onRequestUpload}
          prefix={<Upload className="h-4 w-4" />}
          variant="candy"
        >
          Upload tier1.csv
        </SmoothButton>
      </div>
    );
  }

  return (
    <section className="rounded-xl border border-border bg-card/85">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/80 px-4 py-3">
        <div>
          <h2 className="font-display text-base font-semibold text-foreground">
            V3 Tier 1 Matrix ({matrix.attacks.length} Attacks × {matrix.aggregators.length}{' '}
            Aggregators)
          </h2>
          <p className="text-xs text-muted-foreground">
            {rows.length.toLocaleString()} runs · ratio 0.20 · intensity 0.50 · hover for
            source run_ids, click any cell to drill down
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber/40 bg-amber/15 px-2.5 py-0.5 font-mono text-amber-ink">
            <AlertTriangle aria-hidden="true" className="h-3 w-3" />
            {matrix.blockedCellCount} R8 collapsed cells
          </span>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[980px] table-fixed border-collapse text-left">
          <thead>
            <tr className="border-b border-border bg-muted/40">
              <th
                className="w-32 px-2.5 py-2 font-mono text-xs font-semibold text-foreground"
                scope="col"
              >
                Attack
              </th>
              {matrix.aggregators.map((agg) => (
                <th
                  className="px-1 py-2 text-center font-mono text-xs leading-tight font-medium text-muted-foreground"
                  key={agg}
                  scope="col"
                >
                  {formatColumnLabel(agg)}
                </th>
              ))}
            </tr>
          </thead>

          <tbody className="divide-y divide-border/70">
            {matrix.attacks.map((attack) => (
              <tr className="hover:bg-muted/20" key={attack}>
                <th
                  className="truncate px-2.5 py-1.5 font-mono text-xs font-medium text-foreground"
                  scope="row"
                  title={attack}
                >
                  {attack}
                </th>

                {matrix.aggregators.map((agg) => {
                  const key = `${attack}|${agg}`;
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

                  const isSelected = selectedKey === key;
                  return (
                    <td className="p-1" key={key}>
                      <button
                        className={cn(
                          'flex w-full cursor-pointer flex-col items-center justify-center rounded-md border px-1 py-1.5 font-mono text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          getTier1HeatClass(
                            cell.meanMae,
                            matrix.minMae,
                            matrix.maxMae,
                            cell.r8Collapsed,
                            cell.invalidCount > 0
                          ),
                          isSelected &&
                            'ring-2 ring-brand ring-offset-1 ring-offset-card'
                        )}
                        onClick={() => onSelectCell(cell)}
                        title={cell.titleTooltip}
                        type="button"
                      >
                        <span className="font-semibold tabular-nums">
                          {formatNullableMetric(cell.meanMae, 2)}
                        </span>
                        {cell.invalidCount > 0 && (
                          <span className="mt-0.5 rounded bg-destructive/20 px-1 text-[11px] leading-tight font-medium text-destructive-ink tabular-nums">
                            invalid {cell.invalidCount}/{cell.rows.length}
                          </span>
                        )}
                        {cell.r8Collapsed ? (
                          <span className="mt-0.5 rounded bg-amber/20 px-1 text-[11px] leading-tight font-medium text-amber-ink tabular-nums">
                            R8 {cell.r8CollapsedSeeds}/{cell.totalSeeds}
                          </span>
                        ) : (
                          cell.invalidCount === 0 && (
                            <span className="mt-0.5 text-[11px] leading-tight text-muted-foreground tabular-nums">
                              n={cell.rows.length}
                            </span>
                          )
                        )}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
