import { HelpCircle } from 'lucide-react';
import { GlossaryHint } from '@/components/layout/GlossaryHint';
import {
  CollapsiblePanel,
  CollapsibleRoot,
  CollapsibleTrigger,
} from '@/components/smoothui/collapsible';
import { MISSING_SLATE_CLASS } from '@/core/matrixData';
import { cn } from '@/lib/utils';

/**
 * Collapsible legend documenting the Vice Nocturne matrix color semantics,
 * blocked attack rules (attack_reached = 0 / R8), reserved crimson flags (R4),
 * literal null preservation (N6), and inline ? glossary guides.
 */
export function MatrixLegend() {
  return (
    <CollapsibleRoot
      className="rounded-xl border border-border bg-card/85"
      defaultOpen={false}
    >
      <CollapsibleTrigger className="px-4 py-3 text-sm font-medium text-foreground">
        <span className="inline-flex items-center gap-2">
          <HelpCircle aria-hidden="true" className="h-4 w-4 text-brand" />
          <span>Matrix Legend</span>
          <span className="hidden text-xs font-normal text-muted-foreground sm:inline">
            Heat scale, Blocked Amber, Reserved Crimson, literal null &amp; glossary
          </span>
        </span>
      </CollapsibleTrigger>

      <CollapsiblePanel>
        <div className="grid grid-cols-1 gap-3 border-t border-border/70 pt-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 font-medium text-foreground">
              <span
                aria-hidden="true"
                className="inline-flex h-3 w-10 rounded-sm border border-border bg-gradient-to-r from-muted via-brand/15 to-brand/40"
              />
              <span>MAE Heat Scale</span>
            </div>
            <p className="text-muted-foreground">
              Neutral surface marks low error; deeper brand pink marks higher MAE.
              Amber and crimson are never used for heat. Click any cell to inspect raw runs.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-2 font-medium text-foreground">
              <span className="inline-flex items-center rounded border border-amber/45 bg-amber/15 px-1.5 py-0.5 font-mono text-[11px] font-medium text-amber-ink">
                Blocked Amber
              </span>
            </div>
            <p className="text-muted-foreground">
              Marks <span className="font-mono text-foreground">attack_reached = 0</span> or{' '}
              <span className="font-mono text-foreground">R8</span> cross-attack collapse
              (malicious updates excluded; never colored green).
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-2 font-medium text-foreground">
              <span className="inline-flex items-center rounded border border-destructive/45 bg-destructive/15 px-1.5 py-0.5 font-mono text-[11px] font-medium text-destructive-ink">
                Reserved Crimson
              </span>
            </div>
            <p className="text-muted-foreground">
              Reserved for <span className="font-mono text-foreground">R4</span> unflagged
              out-of-bound runs exceeding integer Byzantine ceilings and{' '}
              <span className="font-mono text-foreground">invalid = 1</span>.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-2 font-medium text-foreground">
              <span
                className={cn(
                  'inline-flex items-center rounded border border-border bg-muted/60 px-1.5 py-0.5 font-mono text-[11px] font-medium',
                  MISSING_SLATE_CLASS
                )}
              >
                null
              </span>
              <span>Missing Slate (N6)</span>
            </div>
            <p className="text-muted-foreground">
              Out-of-bound or pending measurements always render as literal{' '}
              <span className="font-mono text-foreground">null</span>, never{' '}
              <span className="font-mono text-foreground">0</span>.
            </p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-border/70 pt-2.5 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">Glossary Guides:</span>
          <span className="inline-flex items-center gap-1">
            <span>Exact-Twin</span>
            <GlossaryHint term="Exact-Twin" />
          </span>
          <span className="inline-flex items-center gap-1">
            <span>Defense Price</span>
            <GlossaryHint term="Defense Price" />
          </span>
          <span className="inline-flex items-center gap-1">
            <span>Byzantine Ceiling</span>
            <GlossaryHint term="Byzantine Ceiling" />
          </span>
          <span className="inline-flex items-center gap-1">
            <span>attack_reached</span>
            <GlossaryHint term="attack_reached" />
          </span>
        </div>
      </CollapsiblePanel>
    </CollapsibleRoot>
  );
}
