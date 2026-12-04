import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Info, ShieldAlert, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import Alert from '@/components/smoothui/alert';
import Kbd from '@/components/smoothui/kbd';
import SmoothButton from '@/components/smoothui/smooth-button';
import { Badge } from '@/components/ui/badge';
import {
  type AblationCell,
  type BreakingPointCell,
  type ExactTwinCell,
  formatNullableMetric,
  formatRatioPct,
  MISSING_SLATE_CLASS,
  type Tier1Cell,
} from '@/core/matrixData';
import { cn } from '@/lib/utils';

export type MatrixCellSelection =
  | { kind: 'tier1'; cell: Tier1Cell }
  | { kind: 'breaking_point'; cell: BreakingPointCell }
  | { kind: 'ablation'; cell: AblationCell }
  | { kind: 'exact_twin'; cell: ExactTwinCell };

interface RunDrillDownSheetProps {
  selection: MatrixCellSelection | null;
  drawerOpen: boolean;
  isDesktopXl?: boolean;
  onClose: () => void;
}

const DRILLDOWN_EASE = [0.22, 1, 0.36, 1] as const;

function getSelectionMeta(selection: MatrixCellSelection) {
  switch (selection.kind) {
    case 'tier1': {
      const { cell } = selection;
      return {
        versionLabel: 'V3 Tier 1',
        subtitle: `${cell.aggregator} × ${cell.attack}`,
        scopeBadge: `${cell.rows.length} runs · ${cell.totalSeeds} seeds`,
      };
    }
    case 'breaking_point': {
      const { cell } = selection;
      return {
        versionLabel: 'V3 Breaking Point',
        subtitle: `${cell.aggregator} × ${cell.attack} @ ${formatRatioPct(cell.ratio)}`,
        scopeBadge: `f = ${cell.expectedF}/${cell.nClients}`,
      };
    }
    case 'ablation': {
      const { cell } = selection;
      return {
        versionLabel: 'V3 Ablation',
        subtitle: `${cell.aggregator} × ${cell.attack}`,
        scopeBadge: `ratio ${formatRatioPct(cell.ratio)} · intensity ${cell.intensity}`,
      };
    }
    case 'exact_twin': {
      const { cell } = selection;
      return {
        versionLabel: 'V4 Exact-Twin',
        subtitle: `${cell.aggregator} × ${cell.attack} @ ${formatRatioPct(cell.ratio)}`,
        scopeBadge: `f_used = ${cell.fUsed ?? 'null'} · ${cell.pairs.length} pairs`,
      };
    }
  }
}

/**
 * Non-blocking Run Drill-Down inspecting raw CSV rows behind any clicked matrix cell.
 * Renders as an inline sticky split-pane sibling on desktop (`xl+`) and a portaled
 * slide-over sheet on `< xl`. Updates live on cell-to-cell clicks and closes on
 * Escape, Close button, or when Data & Control opens.
 */
export function RunDrillDownSheet({
  selection,
  drawerOpen,
  isDesktopXl = false,
  onClose,
}: RunDrillDownSheetProps) {
  const shouldReduceMotion = useReducedMotion();
  const sheetRef = useRef<HTMLElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    const isOpen = selection !== null;
    if (isOpen && !wasOpenRef.current) {
      previousFocusRef.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      sheetRef.current?.focus();
    } else if (!isOpen && wasOpenRef.current) {
      const prev = previousFocusRef.current;
      previousFocusRef.current = null;
      if (prev && prev.isConnected) {
        prev.focus();
      }
    }
    wasOpenRef.current = isOpen;
  }, [selection]);

  useEffect(() => {
    if (drawerOpen && selection !== null) {
      onClose();
    }
  }, [drawerOpen, selection, onClose]);

  useEffect(() => {
    if (selection === null) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== 'Escape') return;
      event.preventDefault();
      onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [selection, onClose]);

  const meta = selection ? getSelectionMeta(selection) : null;
  const hasTier1R8 = selection?.kind === 'tier1' && selection.cell.r8Collapsed;
  const hasExactTwinBlocked =
    selection?.kind === 'exact_twin' &&
    !selection.cell.isNullOutOfBound &&
    selection.cell.ratio > 0 &&
    selection.cell.blockedCount > 0;
  const hasExactTwinMismatch =
    selection?.kind === 'exact_twin' && selection.cell.fUsedMismatchCount > 0;
  const hasBreakingR4 =
    selection?.kind === 'breaking_point' && selection.cell.unflaggedR4Count > 0;
  const hasBreakingCeiling =
    selection?.kind === 'breaking_point' &&
    selection.cell.exceedsCeiling &&
    selection.cell.unflaggedR4Count === 0;
  const hasExactTwinOutOfBound =
    selection?.kind === 'exact_twin' && selection.cell.isNullOutOfBound;

  const sheetTransition = shouldReduceMotion
    ? { duration: 0 }
    : { duration: 0.26, ease: DRILLDOWN_EASE };
  const backdropTransition = shouldReduceMotion
    ? { duration: 0 }
    : { duration: 0.22, ease: DRILLDOWN_EASE };

  const sheetContent =
    selection && meta ? (
      <>
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border px-4 py-3.5">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              className="border-brand/35 bg-brand/10 px-2 py-0.5 text-xs text-brand-ink"
              variant="outline"
            >
              {meta.versionLabel}
            </Badge>
            <span className="font-mono text-xs text-muted-foreground">
              {meta.scopeBadge}
            </span>
          </div>
          <h2 className="font-display text-base font-bold text-foreground">
            Run Drill-Down
          </h2>
          <p className="truncate font-mono text-xs text-muted-foreground">
            {meta.subtitle}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Kbd className="hidden sm:inline-flex">Esc</Kbd>
          <SmoothButton
            aria-label="Close Run Drill-Down"
            onClick={onClose}
            size="icon-sm"
            variant="ghost"
          >
            <X className="h-4 w-4" />
          </SmoothButton>
        </div>
      </div>

      {/* Scrollable body */}
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3.5">
        {/* Summary strip (flat hairline surface, zero nested cards) */}
        {selection.kind === 'tier1' && (
          <div className="grid grid-cols-3 divide-x divide-border rounded-lg border border-border bg-muted/30">
            <div className="px-3 py-2">
              <div className="text-xs text-muted-foreground">Mean ± SD</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-foreground tabular-nums">
                {formatNullableMetric(selection.cell.meanMae, 4)} ±{' '}
                {formatNullableMetric(selection.cell.sdMae, 3)}
              </div>
            </div>
            <div className="px-3 py-2">
              <div className="text-xs text-muted-foreground">Valid Rows</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-foreground tabular-nums">
                {selection.cell.validCount}/{selection.cell.rows.length}
              </div>
            </div>
            <div className="px-3 py-2">
              <div className="text-xs text-muted-foreground">Invalid Flagged</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-foreground tabular-nums">
                {selection.cell.invalidCount}
              </div>
            </div>
          </div>
        )}

        {selection.kind === 'breaking_point' && (
          <div className="grid grid-cols-2 gap-px rounded-lg border border-border bg-border sm:grid-cols-4">
            <div className="bg-muted/30 px-3 py-2">
              <div className="text-xs text-muted-foreground">Mean ± SD</div>
              <div className="mt-0.5 font-mono text-xs font-semibold text-foreground tabular-nums">
                {formatNullableMetric(selection.cell.meanMae, 3)} ±{' '}
                {formatNullableMetric(selection.cell.sdMae, 2)}
              </div>
            </div>
            <div className="bg-muted/30 px-3 py-2">
              <div className="text-xs text-muted-foreground">% of Clean</div>
              <div className="mt-0.5 font-mono text-xs font-semibold text-foreground tabular-nums">
                {selection.cell.meanPctOfClean === null
                  ? 'null'
                  : `${selection.cell.meanPctOfClean.toFixed(1)}%`}
              </div>
            </div>
            <div className="bg-muted/30 px-3 py-2">
              <div className="text-xs text-muted-foreground">Ceiling</div>
              <div className="mt-0.5 font-mono text-xs font-semibold text-foreground tabular-nums">
                {selection.cell.byzantineCeiling === null
                  ? 'none'
                  : `${selection.cell.expectedF} / ${selection.cell.byzantineCeiling}`}
              </div>
            </div>
            <div className="bg-muted/30 px-3 py-2">
              <div className="text-xs text-muted-foreground">&gt;110% Clean</div>
              <div className="mt-0.5 font-mono text-xs font-semibold text-foreground tabular-nums">
                {selection.cell.above110Count}/{selection.cell.rows.length}
              </div>
            </div>
          </div>
        )}

        {selection.kind === 'ablation' && (
          <div className="grid grid-cols-3 divide-x divide-border rounded-lg border border-border bg-muted/30">
            <div className="px-3 py-2">
              <div className="text-xs text-muted-foreground">Mean ± SD</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-foreground tabular-nums">
                {formatNullableMetric(selection.cell.meanMae, 4)} ±{' '}
                {formatNullableMetric(selection.cell.sdMae, 3)}
              </div>
            </div>
            <div className="px-3 py-2">
              <div className="text-xs text-muted-foreground">Factor Slice</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-foreground tabular-nums">
                r={selection.cell.ratio} · i={selection.cell.intensity}
              </div>
            </div>
            <div className="px-3 py-2">
              <div className="text-xs text-muted-foreground">Rows</div>
              <div className="mt-0.5 font-mono text-sm font-semibold text-foreground tabular-nums">
                {selection.cell.rows.length}
              </div>
            </div>
          </div>
        )}

        {selection.kind === 'exact_twin' && (
          <div className="grid grid-cols-2 gap-px rounded-lg border border-border bg-border sm:grid-cols-4">
            <div className="bg-muted/30 px-3 py-2">
              <div className="text-xs text-muted-foreground">Clean MAE</div>
              <div
                className={cn(
                  'mt-0.5 font-mono text-xs font-semibold tabular-nums',
                  selection.cell.cleanMeanMae === null ? MISSING_SLATE_CLASS : 'text-foreground'
                )}
              >
                {formatNullableMetric(selection.cell.cleanMeanMae, 4)}
              </div>
            </div>
            <div className="bg-muted/30 px-3 py-2">
              <div className="text-xs text-muted-foreground">Attack MAE</div>
              <div
                className={cn(
                  'mt-0.5 font-mono text-xs font-semibold tabular-nums',
                  selection.cell.attackMeanMae === null ? MISSING_SLATE_CLASS : 'text-foreground'
                )}
              >
                {formatNullableMetric(selection.cell.attackMeanMae, 4)}
              </div>
            </div>
            <div className="bg-muted/30 px-3 py-2">
              <div className="text-xs text-muted-foreground">Defense Price Δ</div>
              <div
                className={cn(
                  'mt-0.5 font-mono text-xs font-semibold tabular-nums',
                  selection.cell.defensePrice === null ? MISSING_SLATE_CLASS : 'text-foreground'
                )}
              >
                {selection.cell.defensePrice === null
                  ? 'null'
                  : `${selection.cell.defensePrice >= 0 ? '+' : ''}${selection.cell.defensePrice.toFixed(4)}`}
              </div>
            </div>
            <div className="bg-muted/30 px-3 py-2">
              <div className="text-xs text-muted-foreground">attack_reached</div>
              <div className="mt-0.5 font-mono text-xs font-semibold text-foreground tabular-nums">
                {selection.cell.attackReachedCount}/{selection.cell.attackTotalCount}
              </div>
            </div>
          </div>
        )}

        {/* Conditional Alerts: Blocked Amber (R8 / attack_reached = 0) & Reserved Crimson (R4) */}
        {hasTier1R8 && selection.kind === 'tier1' && (
          <Alert
            className="border-amber/45 bg-amber/15 text-amber-ink"
            icon={<AlertTriangle className="h-4 w-4" />}
            title="R8 Cross-Attack Collapse (Blocked Baseline)"
            variant="warning"
          >
            {selection.cell.r8CollapsedSeeds}/{selection.cell.totalSeeds} seeds collapsed
            across ≥8 attacks to identical MAE (attack updates blocked before
            aggregation). Never interpret this flat baseline as model robustness.
          </Alert>
        )}

        {hasExactTwinBlocked && selection.kind === 'exact_twin' && (
          <Alert
            className="border-amber/45 bg-amber/15 text-amber-ink"
            icon={<AlertTriangle className="h-4 w-4" />}
            title="Blocked Attack Seeds (attack_reached = 0 / R8)"
            variant="warning"
          >
            {selection.cell.blockedCount}/{selection.cell.attackTotalCount} attack-arm
            seeds were blocked by the aggregator filter (attack_reached = 0), yielding
            the honest-only baseline.
          </Alert>
        )}

        {hasBreakingR4 && selection.kind === 'breaking_point' && (
          <Alert
            className="border-destructive/45 bg-destructive/15 text-destructive-ink"
            icon={<ShieldAlert className="h-4 w-4" />}
            title="R4 Unflagged Out-of-Bound Runs"
            variant="destructive"
          >
            {selection.cell.unflaggedR4Count} row(s) exceed the exact integer{' '}
            {selection.cell.aggregator} ceiling ({selection.cell.expectedF} &gt;{' '}
            {selection.cell.byzantineCeiling} of {selection.cell.nClients} clients) while
            still marked <span className="font-mono">invalid = 0</span>.
          </Alert>
        )}

        {hasExactTwinMismatch && selection.kind === 'exact_twin' && (
          <Alert
            className="border-destructive/45 bg-destructive/15 text-destructive-ink"
            icon={<ShieldAlert className="h-4 w-4" />}
            title="T10 Violation: f_used Mismatch Across Paired Arms"
            variant="destructive"
          >
            {selection.cell.fUsedMismatchCount} seed pair(s) have different{' '}
            <span className="font-mono">f_used</span> values between clean and attack arms.
          </Alert>
        )}

        {hasBreakingCeiling && selection.kind === 'breaking_point' && (
          <Alert
            className={cn('border-border bg-muted/50', MISSING_SLATE_CLASS)}
            icon={<Info className="h-4 w-4" />}
            title="Byzantine Ceiling Exceeded"
            variant="info"
          >
            Expected malicious count f = {selection.cell.expectedF} exceeds the exact
            integer ceiling {selection.cell.byzantineCeiling}/{selection.cell.nClients}.
          </Alert>
        )}

        {hasExactTwinOutOfBound && selection.kind === 'exact_twin' && (
          <Alert
            className={cn('border-border bg-muted/50', MISSING_SLATE_CLASS)}
            icon={<Info className="h-4 w-4" />}
            title="Out-of-Bound Literal null (N6)"
            variant="info"
          >
            f_used = {selection.cell.fUsed} exceeds exact integer bulyan ceiling (
            {selection.cell.byzantineCeiling}/{selection.cell.nClients}). All MAE values
            are preserved as literal <span className="font-mono">null</span>, never 0.
          </Alert>
        )}

        {/* Raw CSV Rows Table */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="font-medium text-foreground">Raw Source Rows</span>
            <span className="font-mono tabular-nums">
              {selection.cell.rows.length} rows
            </span>
          </div>

          <div className="overflow-x-auto rounded-lg border border-border">
            {selection.kind === 'exact_twin' ? (
              <table className="w-full border-collapse text-left font-mono text-xs">
                <thead className="border-b border-border bg-muted/50 text-muted-foreground">
                  <tr>
                    <th className="px-2.5 py-2 font-medium" scope="col">
                      row_key
                    </th>
                    <th className="px-2 py-2 font-medium" scope="col">
                      seed
                    </th>
                    <th className="px-2 py-2 font-medium" scope="col">
                      mae
                    </th>
                    <th className="px-2 py-2 font-medium" scope="col">
                      mae_train
                    </th>
                    <th className="px-2 py-2 font-medium" scope="col">
                      f_used
                    </th>
                    <th className="px-2 py-2 font-medium" scope="col">
                      attack_reached
                    </th>
                    <th className="px-2 py-2 font-medium" scope="col">
                      wall_s
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {selection.cell.rows.map((row) => (
                    <tr className="hover:bg-muted/35" key={row.row_key}>
                      <td
                        className="max-w-[230px] truncate px-2.5 py-1.5 text-foreground"
                        title={row.row_key}
                      >
                        {row.row_key}
                      </td>
                      <td className="px-2 py-1.5 text-muted-foreground tabular-nums">
                        {row.seed}
                      </td>
                      <td
                        className={cn(
                          'px-2 py-1.5 tabular-nums',
                          row.mae === null ? MISSING_SLATE_CLASS : 'text-foreground'
                        )}
                      >
                        {formatNullableMetric(row.mae, 4)}
                      </td>
                      <td
                        className={cn(
                          'px-2 py-1.5 tabular-nums',
                          row.mae_train === null ? MISSING_SLATE_CLASS : 'text-foreground'
                        )}
                      >
                        {formatNullableMetric(row.mae_train, 4)}
                      </td>
                      <td className="px-2 py-1.5 text-foreground tabular-nums">
                        {row.f_used}
                      </td>
                      <td className="px-2 py-1.5 tabular-nums">
                        {row.arm === 'clean' ? (
                          <span className="text-muted-foreground">clean (0)</span>
                        ) : row.attack_reached === 0 ? (
                          <span className="rounded bg-amber/15 px-1.5 py-0.5 text-amber-ink">
                            0 (blocked)
                          </span>
                        ) : (
                          <span className="text-foreground">1</span>
                        )}
                      </td>
                      <td className="px-2 py-1.5 text-muted-foreground tabular-nums">
                        {formatNullableMetric(row.wall_s, 3)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="w-full border-collapse text-left font-mono text-xs">
                <thead className="border-b border-border bg-muted/50 text-muted-foreground">
                  <tr>
                    <th className="px-2.5 py-2 font-medium" scope="col">
                      run_id
                    </th>
                    <th className="px-2 py-2 font-medium" scope="col">
                      seed
                    </th>
                    <th className="px-2 py-2 font-medium" scope="col">
                      mae
                    </th>
                    <th className="px-2 py-2 font-medium" scope="col">
                      {selection.kind === 'breaking_point' ? 'pct_clean' : 'rmse'}
                    </th>
                    <th className="px-2 py-2 font-medium" scope="col">
                      invalid
                    </th>
                    <th className="px-2 py-2 font-medium" scope="col">
                      wall_s
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {selection.cell.rows.map((row) => (
                    <tr className="hover:bg-muted/35" key={row.run_id}>
                      <td className="px-2.5 py-1.5 text-foreground">{row.run_id}</td>
                      <td className="px-2 py-1.5 text-muted-foreground tabular-nums">
                        {row.seed}
                      </td>
                      <td
                        className={cn(
                          'px-2 py-1.5 tabular-nums',
                          row.mae === null ? MISSING_SLATE_CLASS : 'text-foreground'
                        )}
                      >
                        {formatNullableMetric(row.mae, 4)}
                      </td>
                      <td className="px-2 py-1.5 text-muted-foreground tabular-nums">
                        {selection.kind === 'breaking_point'
                          ? 'pct_of_clean' in row
                            ? formatNullableMetric(row.pct_of_clean, 1)
                            : 'null'
                          : 'rmse' in row
                            ? formatNullableMetric(row.rmse, 4)
                            : 'null'}
                      </td>
                      <td className="px-2 py-1.5 tabular-nums">
                        {row.invalid === 1 ? (
                          <span className="rounded bg-destructive/15 px-1.5 py-0.5 text-destructive-ink">
                            1
                          </span>
                        ) : (
                          <span className="text-muted-foreground">0</span>
                        )}
                      </td>
                      <td className="px-2 py-1.5 text-muted-foreground tabular-nums">
                        {formatNullableMetric(row.wall_s, 3)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
      </>
    ) : null;

  if (isDesktopXl) {
    return (
      <AnimatePresence initial={false}>
        {selection && meta && sheetContent ? (
          <motion.aside
            animate={{ marginLeft: 24, opacity: 1, width: 'auto', x: 0 }}
            aria-label={`Run Drill-Down: ${meta.subtitle}`}
            className="sticky top-24 z-30 flex max-h-[calc(100dvh-7.5rem)] w-[clamp(420px,33vw,560px)] shrink-0 flex-col overflow-hidden rounded-2xl border border-border bg-card/95 text-card-foreground shadow-2xl outline-none backdrop-blur-xl"
            exit={{ marginLeft: 0, opacity: 0, width: 0, x: 24 }}
            initial={{ marginLeft: 0, opacity: 0, width: 0, x: 24 }}
            key="run-drill-down-sheet"
            ref={sheetRef}
            role="dialog"
            tabIndex={-1}
            transition={sheetTransition}
          >
            <div className="flex max-h-[calc(100dvh-7.5rem)] min-h-0 w-[clamp(420px,33vw,560px)] flex-1 flex-col overflow-hidden">
              {sheetContent}
            </div>
          </motion.aside>
        ) : null}
      </AnimatePresence>
    );
  }

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence initial={false}>
      {selection && meta ? (
        <motion.div
          animate={{ opacity: 1 }}
          aria-hidden="true"
          className="fixed inset-0 z-40 bg-background/50 backdrop-blur-[2px]"
          exit={{ opacity: 0 }}
          initial={{ opacity: 0 }}
          key="run-drill-down-backdrop"
          onClick={onClose}
          transition={backdropTransition}
        />
      ) : null}
      {selection && meta && sheetContent ? (
        <motion.aside
          animate={{ opacity: 1, x: 0 }}
          aria-label={`Run Drill-Down: ${meta.subtitle}`}
          className="fixed inset-x-3 top-24 bottom-4 z-40 flex flex-col overflow-hidden rounded-2xl border border-border bg-card/95 text-card-foreground shadow-2xl outline-none backdrop-blur-xl sm:right-14 sm:left-auto sm:w-[min(560px,calc(100vw-72px))]"
          exit={{ opacity: 0, x: 24 }}
          initial={{ opacity: 0, x: 24 }}
          key="run-drill-down-sheet"
          ref={sheetRef}
          role="dialog"
          tabIndex={-1}
          transition={sheetTransition}
        >
          {sheetContent}
        </motion.aside>
      ) : null}
    </AnimatePresence>,
    document.body
  );
}
