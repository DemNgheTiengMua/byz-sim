import { useMemo } from 'react';
import { Upload } from 'lucide-react';
import SmoothButton from '@/components/smoothui/smooth-button';
import {
  type AblationCell,
  buildAblationMatrix,
  formatNullableMetric,
  formatRatioPct,
  MISSING_SLATE_CLASS,
} from '@/core/matrixData';
import type { Tier1Row } from '@/core/types';
import { cn } from '@/lib/utils';

interface AblationHeatmapProps {
  rows: Tier1Row[] | null;
  selectedKey: string | null;
  onSelectCell: (cell: AblationCell) => void;
  onRequestUpload: () => void;
}

function heatClass(
  mean: number | null,
  min: number,
  max: number,
  hasInvalid: boolean
): string {
  if (hasInvalid) return 'border-destructive/45 bg-destructive/15 hover:bg-destructive/25';
  if (mean === null) return 'border-border bg-muted/40';
  const span = max - min;
  const t = span > 0 ? (mean - min) / span : 0;
  if (t >= 0.55) return 'border-brand/45 bg-brand/30 hover:bg-brand/40';
  if (t >= 0.2) return 'border-brand/35 bg-brand/15 hover:bg-brand/25';
  return 'border-border/80 bg-muted/35 hover:bg-muted/65';
}

/**
 * V3 factor ablation: 5 ratios × 5 intensities. The sweep is one-factor-at-a-time,
 * so only measured cells are interactive; unmeasured combinations stay literal null.
 */
export function AblationHeatmap({
  rows,
  selectedKey,
  onSelectCell,
  onRequestUpload,
}: AblationHeatmapProps) {
  const matrix = useMemo(() => buildAblationMatrix(rows), [rows]);

  if (!rows || rows.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-border bg-card/85 px-6 py-12 text-center">
        <p className="font-display text-base font-semibold text-foreground">
          Factor Ablation Grid not loaded
        </p>
        <p className="max-w-md text-sm text-muted-foreground">
          Upload or drop <span className="font-mono text-foreground">ablation.csv</span> in Data
          &amp; Control to inspect the ratio × intensity ablation grid.
        </p>
        <SmoothButton
          color="accent"
          onClick={onRequestUpload}
          prefix={<Upload className="h-4 w-4" />}
          variant="candy"
        >
          Upload ablation.csv
        </SmoothButton>
      </div>
    );
  }

  const populated = [...matrix.cells.values()].filter((c) => c.rows.length > 0).length;

  return (
    <section className="rounded-xl border border-border bg-card/85">
      <div className="border-b border-border/80 px-4 py-3">
        <h2 className="font-display text-base font-semibold text-foreground">
          V3 Factor Ablation · ratio × intensity
        </h2>
        <p className="text-xs text-muted-foreground">
          <span className="font-mono">{matrix.aggregator}</span> ×{' '}
          <span className="font-mono">{matrix.attack}</span> · {populated} of{' '}
          {matrix.ratios.length * matrix.intensities.length} combinations measured (one factor
          at a time); the rest are null, never interpolated.
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse text-left">
          <thead>
            <tr className="border-b border-border bg-muted/40">
              <th className="px-2.5 py-2 font-mono text-xs font-semibold text-foreground" scope="col">
                ratio ↓ / intensity →
              </th>
              {matrix.intensities.map((intensity) => (
                <th
                  className="px-2 py-2 text-center font-mono text-xs font-medium text-muted-foreground tabular-nums"
                  key={intensity}
                  scope="col"
                >
                  intensity {intensity}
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
                  ratio {formatRatioPct(ratio)}
                </th>
                {matrix.intensities.map((intensity) => {
                  const key = `${ratio}|${intensity}`;
                  const cell = matrix.cells.get(key);
                  if (!cell || cell.rows.length === 0) {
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
                          heatClass(
                            cell.meanMae,
                            matrix.minMae,
                            matrix.maxMae,
                            cell.invalidCount > 0
                          ),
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
                        {cell.invalidCount > 0 && (
                          <span className="rounded bg-destructive/20 px-1 text-[11px] leading-tight font-medium text-destructive-ink tabular-nums">
                            invalid {cell.invalidCount}/{cell.rows.length}
                          </span>
                        )}
                        <span className="rounded bg-foreground/10 px-1 text-[11px] leading-tight text-muted-foreground tabular-nums">
                          n={cell.rows.length}
                        </span>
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
