import { useMemo } from 'react';
import { AlertTriangle, Hourglass, Upload } from 'lucide-react';
import { GlossaryHint } from '@/components/layout/GlossaryHint';
import { RollingCount } from '@/components/layout/RollingCount';
import SmoothButton from '@/components/smoothui/smooth-button';
import { ToggleGroupItem, ToggleGroupRoot } from '@/components/smoothui/toggle-group';
import {
  buildExactTwinMatrix,
  type ExactTwinCell,
  formatNullableMetric,
  formatRatioPct,
  MISSING_SLATE_CLASS,
} from '@/core/matrixData';
import type { ExactTwinRow } from '@/core/types';
import { cn } from '@/lib/utils';

interface ExactTwinTableProps {
  rows: ExactTwinRow[] | null;
  attack: string;
  onAttackChange: (attack: string) => void;
  selectedKey: string | null;
  onSelectCell: (cell: ExactTwinCell) => void;
  onRequestUpload: () => void;
}

function formatPrice(price: number | null): string {
  if (price === null) return 'null';
  return `${price >= 0 ? '+' : ''}${price.toFixed(4)}`;
}

function cellClass(cell: ExactTwinCell): string {
  if (cell.fUsedMismatchCount > 0) {
    return 'border-destructive/45 bg-destructive/15 hover:bg-destructive/25';
  }
  if (cell.isNullOutOfBound) return 'border-border border-dashed bg-muted/40 hover:bg-muted/65';
  if (cell.ratio > 0 && cell.blockedCount > 0) {
    return 'border-amber/40 bg-amber/12 hover:bg-amber/22';
  }
  return 'border-border/80 bg-muted/35 hover:bg-muted/65';
}

/**
 * V4 Exact-Twin paired table (4 aggregators × 9 ratios): Clean MAE vs Attack MAE,
 * Defense Price Δ, f_used, attack_reached. Out-of-bound bulyan cells stay literal null.
 */
export function ExactTwinTable({
  rows,
  attack,
  onAttackChange,
  selectedKey,
  onSelectCell,
  onRequestUpload,
}: ExactTwinTableProps) {
  const matrix = useMemo(() => buildExactTwinMatrix(rows, attack), [rows, attack]);

  const summary = useMemo(() => {
    let nullCells = 0;
    let blockedCells = 0;
    let fUsedMismatches = 0;
    let minPairs = Infinity;
    let maxPairs = 0;
    for (const cell of matrix.cells.values()) {
      if (cell.isNullOutOfBound) nullCells += 1;
      if (cell.ratio > 0 && cell.blockedCount > 0) blockedCells += 1;
      fUsedMismatches += cell.fUsedMismatchCount;
      if (cell.pairs.length < minPairs) minPairs = cell.pairs.length;
      if (cell.pairs.length > maxPairs) maxPairs = cell.pairs.length;
    }
    const pairLabel =
      maxPairs === 0
        ? '0 seed pairs'
        : minPairs === maxPairs
          ? `${minPairs} seed pairs per cell`
          : `${minPairs}–${maxPairs} seed pairs per cell`;
    return { nullCells, blockedCells, fUsedMismatches, pairLabel };
  }, [matrix]);

  const pending = matrix.v406Pending;

  if (!rows || rows.length === 0) {
    return (
      <div className="space-y-4">
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-border bg-card/85 px-6 py-12 text-center">
          <p className="font-display text-base font-semibold text-foreground">
            Paired Clean vs. Attack Runs not loaded
          </p>
          <p className="max-w-md text-sm text-muted-foreground">
            Upload or drop <span className="font-mono text-foreground">exact_twin.csv</span> in
            Data &amp; Control to inspect V4 Exact-Twin Defense Price.
          </p>
          <SmoothButton
            color="accent"
            onClick={onRequestUpload}
            prefix={<Upload className="h-4 w-4" />}
            variant="candy"
          >
            Upload exact_twin.csv
          </SmoothButton>
        </div>
        <PendingSection pending={pending} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-border bg-card/85">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/80 px-4 py-3">
          <div className="min-w-0">
            <h2 className="inline-flex items-center gap-1 font-display text-base font-semibold text-foreground">
              V4 Exact-Twin · {attack}
              <GlossaryHint term="Exact-Twin" />
            </h2>
            <p className="text-xs text-muted-foreground">
              {matrix.aggregators.length} aggregators × {matrix.ratios.length} ratios (
              {matrix.ratios.length > 0 ? formatRatioPct(matrix.ratios[0]) : 'null'}–
              {matrix.ratios.length > 0
                ? formatRatioPct(matrix.ratios[matrix.ratios.length - 1])
                : 'null'}
              ) · {summary.pairLabel} ·{' '}
              {summary.fUsedMismatches > 0 ? (
                <span className="rounded bg-destructive/15 px-1.5 py-0.5 font-mono font-medium text-destructive-ink">
                  f_used mismatch ({summary.fUsedMismatches})
                </span>
              ) : (
                'every pair shares f_used'
              )}
            </p>
          </div>

          <ToggleGroupRoot
            aria-label="Exact-Twin attack"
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

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border/70 px-4 py-2 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            Clean MAE → Attack MAE
          </span>
          <span className="inline-flex items-center gap-1">
            Defense Price Δ
            <GlossaryHint term="Defense Price" />
          </span>
          <span className="inline-flex items-center gap-1">
            f_used
            <GlossaryHint term="f_used" />
          </span>
          <span className="inline-flex items-center gap-1">
            attack_reached
            <GlossaryHint term="attack_reached" />
          </span>
          <span className="ml-auto inline-flex flex-wrap items-center gap-3 font-mono">
            <span className={MISSING_SLATE_CLASS}>
              <RollingCount className="font-semibold" value={matrix.totalNullBulyanRows} /> null
              bulyan rows across {matrix.attacks.length} attacks (
              <RollingCount className="font-semibold" value={summary.nullCells} /> cells here)
            </span>
            <span className="text-amber-ink">
              <RollingCount className="font-semibold" value={summary.blockedCells} /> cells with
              blocked seeds
            </span>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-left">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="px-2.5 py-2 font-mono text-xs font-semibold text-foreground" scope="col">
                  Ratio
                </th>
                {matrix.aggregators.map((agg) => (
                  <th
                    className="px-1.5 py-2 text-center font-mono text-xs font-medium text-foreground"
                    key={agg}
                    scope="col"
                  >
                    {agg}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {matrix.ratios.map((ratio) => (
                <tr key={ratio}>
                  <th
                    className="px-2.5 py-1.5 font-mono text-xs font-medium text-foreground tabular-nums"
                    scope="row"
                  >
                    {formatRatioPct(ratio)}
                  </th>
                  {matrix.aggregators.map((agg) => {
                    const key = `${agg}|${ratio}`;
                    const cell = matrix.cells.get(key);
                    if (!cell) {
                      return (
                        <td className="p-1 text-center" key={key}>
                          <span className={cn('font-mono text-xs', MISSING_SLATE_CLASS)}>null</span>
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
                          {cell.isNullOutOfBound ? (
                            <>
                              <span className={cn('text-sm font-semibold', MISSING_SLATE_CLASS)}>
                                null
                              </span>
                              <span
                                className={cn(
                                  'text-[11px] leading-tight tabular-nums',
                                  MISSING_SLATE_CLASS
                                )}
                              >
                                f_used {cell.fUsed ?? 'null'} &gt; {cell.byzantineCeiling}
                              </span>
                            </>
                          ) : (
                            <>
                              <span className="tabular-nums">
                                <span className="font-semibold">
                                  {formatNullableMetric(cell.cleanMeanMae, 2)}
                                </span>
                                <span className="text-muted-foreground"> → </span>
                                <span className="font-semibold">
                                  {formatNullableMetric(cell.attackMeanMae, 2)}
                                </span>
                              </span>{' '}
                              <span className="text-[11px] leading-tight text-muted-foreground tabular-nums">
                                Δ {formatPrice(cell.defensePrice)} · f_used {cell.fUsed ?? 'null'}
                              </span>{' '}
                              {cell.fUsedMismatchCount > 0 && (
                                <span className="rounded bg-destructive/20 px-1 text-[11px] leading-tight font-medium text-destructive-ink tabular-nums">
                                  f_used mismatch ×{cell.fUsedMismatchCount}
                                </span>
                              )}
                              {cell.ratio === 0 ? (
                                <span className="rounded px-1 text-[11px] leading-tight text-muted-foreground tabular-nums">
                                  Baseline (f=0)
                                </span>
                              ) : (
                                <span
                                  className={cn(
                                    'rounded px-1 text-[11px] leading-tight tabular-nums',
                                    cell.blockedCount > 0
                                      ? 'bg-amber/20 font-medium text-amber-ink'
                                      : 'text-muted-foreground'
                                  )}
                                >
                                  {cell.attackReachedCount}/{cell.attackTotalCount} reached
                                  {cell.blockedCount > 0 ? ` · ${cell.blockedCount} blocked` : ''}
                                </span>
                              )}
                            </>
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

        {summary.blockedCells > 0 && (
          <p className="flex items-center gap-1.5 border-t border-border/70 px-4 py-2 text-xs text-amber-ink">
            <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
            Blocked seeds (attack_reached = 0) return the honest-only baseline; a near-zero
            Defense Price there is not evidence of robustness.
          </p>
        )}
      </section>

      <PendingSection pending={pending} />
    </div>
  );
}

function PendingSection({
  pending,
}: {
  pending: { id: string; tag: string; status: string; mae: null; defensePrice: null };
}) {
  return (
    <section className="rounded-xl border border-dashed border-border bg-card/60 px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="inline-flex items-center gap-2 font-display text-sm font-semibold text-foreground">
          <Hourglass aria-hidden="true" className="h-4 w-4 text-muted-foreground" />
          Pending Experiment {pending.id}
        </h3>
        <span className="rounded border border-border bg-muted/50 px-1.5 py-0.5 font-mono text-xs text-muted-foreground">
          {pending.tag}
        </span>
        <span className="rounded border border-amber/40 bg-amber/15 px-1.5 py-0.5 font-mono text-xs text-amber-ink">
          {pending.status}
        </span>
      </div>
      <p className="mt-1.5 text-xs text-muted-foreground">
        The main V4 grid has not been executed. Its measurements are declared as literal{' '}
        <span className="font-mono text-foreground">null</span>, never 0.
      </p>
      <dl className="mt-2 flex flex-wrap gap-x-8 gap-y-1 font-mono text-xs">
        <div className="flex items-center gap-2">
          <dt className="text-muted-foreground">MAE</dt>
          <dd className={cn('font-semibold', MISSING_SLATE_CLASS)}>
            {formatNullableMetric(pending.mae)}
          </dd>
        </div>
        <div className="flex items-center gap-2">
          <dt className="text-muted-foreground">Defense Price</dt>
          <dd className={cn('font-semibold', MISSING_SLATE_CLASS)}>
            {formatNullableMetric(pending.defensePrice)}
          </dd>
        </div>
      </dl>
    </section>
  );
}
