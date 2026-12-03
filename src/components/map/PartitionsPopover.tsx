import {
  Content as PopoverContent,
  Portal as PopoverPortal,
  Root as PopoverRoot,
  Trigger as PopoverTrigger,
} from '@radix-ui/react-popover';
import { Split } from 'lucide-react';
import { GlossaryHint } from '@/components/layout/GlossaryHint';
import type { PartitionsCompareMap } from '@/core/types';
import { cn } from '@/lib/utils';

interface PartitionsPopoverProps {
  partitions: PartitionsCompareMap | null;
}

function fmtNum(value: unknown, digits = 0, suffix = ''): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'null';
  return `${value.toFixed(digits)}${suffix}`;
}

export function PartitionsPopover({ partitions }: PartitionsPopoverProps) {
  const entries = partitions
    ? Object.entries(partitions).sort(([a], [b]) => a.localeCompare(b))
    : [];

  return (
    <PopoverRoot>
      <PopoverTrigger asChild>
        <button
          className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border/80 bg-card/90 px-2.5 text-xs font-medium text-foreground shadow-sm backdrop-blur-md transition-colors hover:bg-muted/80"
          type="button"
        >
          <Split className="h-3.5 w-3.5 text-brand" />
          Partitions
          {entries.length > 0 && (
            <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
              ({entries.length})
            </span>
          )}
        </button>
      </PopoverTrigger>

      <PopoverPortal>
        <PopoverContent
          align="end"
          className="z-50 w-[430px] max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-card/96 p-3.5 text-card-foreground shadow-2xl backdrop-blur-md outline-none"
          sideOffset={8}
        >
          <div className="flex items-center justify-between gap-2 pb-2.5">
            <div className="flex items-center gap-1.5">
              <h4 className="text-xs font-semibold tracking-wide text-foreground uppercase">
                Spatial Partition Comparison
              </h4>
              <GlossaryHint term="Partition" />
            </div>
            <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
              {entries.length > 0 ? `${entries.length} schemes` : 'Optional dataset'}
            </span>
          </div>

          {entries.length === 0 ? (
            <p className="border-t border-border/60 pt-2.5 text-xs text-muted-foreground">
              Upload <span className="font-mono text-foreground">partitions_compare.json</span> via
              the Data Drawer to compare all 7 Client partitioning schemes (P-A, P-B, P-C).
            </p>
          ) : (
            <div className="max-h-72 overflow-y-auto border-t border-border/60 pt-2">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-border/60 text-[11px] text-muted-foreground">
                    <th className="py-1.5 pr-2 font-medium">Scheme</th>
                    <th className="px-2 py-1.5 text-right font-medium">Clients</th>
                    <th className="px-2 py-1.5 text-right font-medium">Min / Med / Max</th>
                    <th className="px-2 py-1.5 text-right font-medium">Ratio</th>
                    <th className="py-1.5 pl-2 text-right font-medium">Gini</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/40 font-mono text-[11.5px] tabular-nums">
                  {entries.map(([scheme, row]) => {
                    const isDefault = scheme === 'P-A';
                    return (
                      <tr
                        key={scheme}
                        className={cn(
                          'transition-colors hover:bg-muted/50',
                          isDefault && 'bg-brand/10 font-semibold text-foreground',
                        )}
                      >
                        <td className="py-1.5 pr-2">
                          {scheme}
                          {isDefault && (
                            <span className="ml-1.5 text-[10px] font-sans font-medium text-brand">
                              active
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-1.5 text-right">{fmtNum(row.clients, 0)}</td>
                        <td className="px-2 py-1.5 text-right text-muted-foreground">
                          {fmtNum(row.size_min, 0)} / {fmtNum(row.size_median, 0)} /{' '}
                          {fmtNum(row.size_max, 0)}
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          {fmtNum(row.size_ratio_max_over_min, 1, '×')}
                        </td>
                        <td className="py-1.5 pl-2 text-right">{fmtNum(row.gini, 3)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </PopoverContent>
      </PopoverPortal>
    </PopoverRoot>
  );
}
