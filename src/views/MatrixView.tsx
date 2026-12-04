import { useCallback, useState, useSyncExternalStore } from 'react';
import { Table2 } from 'lucide-react';
import { AblationHeatmap } from '@/components/matrix/AblationHeatmap';
import { BreakingPointTable } from '@/components/matrix/BreakingPointTable';
import { ExactTwinTable } from '@/components/matrix/ExactTwinTable';
import { MatrixLegend } from '@/components/matrix/MatrixLegend';
import {
  type MatrixCellSelection,
  RunDrillDownSheet,
} from '@/components/matrix/RunDrillDownSheet';
import { Tier1Heatmap } from '@/components/matrix/Tier1Heatmap';
import { ToggleGroupItem, ToggleGroupRoot } from '@/components/smoothui/toggle-group';
import { cn } from '@/lib/utils';
import { useBenchStore } from '@/store/useBenchStore';

type MatrixVersion = 'v3' | 'v4';
type V3Panel = 'tier1' | 'breaking_point' | 'ablation';

interface ActiveSelection {
  selection: MatrixCellSelection;
  /** Dataset rows the cell was built from; a replaced dataset invalidates the selection. */
  source: unknown;
}

const DESKTOP_XL_MEDIA_QUERY = '(min-width: 1280px)';

function getIsDesktopXl(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia(DESKTOP_XL_MEDIA_QUERY).matches;
  }
  return window.innerWidth >= 1280;
}

function subscribeDesktopXl(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {};
  }
  const mql = window.matchMedia(DESKTOP_XL_MEDIA_QUERY);
  if (typeof mql.addEventListener === 'function') {
    mql.addEventListener('change', onStoreChange);
    return () => mql.removeEventListener('change', onStoreChange);
  }
  mql.addListener(onStoreChange);
  return () => mql.removeListener(onStoreChange);
}

function useIsDesktopXl(): boolean {
  return useSyncExternalStore(subscribeDesktopXl, getIsDesktopXl, () => false);
}

function selectionKey(selection: MatrixCellSelection | null): string | null {
  if (!selection) return null;
  switch (selection.kind) {
    case 'tier1':
      return `${selection.cell.attack}|${selection.cell.aggregator}`;
    case 'ablation':
      return `${selection.cell.ratio}|${selection.cell.intensity}`;
    case 'breaking_point':
    case 'exact_twin':
      return `${selection.cell.aggregator}|${selection.cell.ratio}`;
  }
}

/**
 * Benchmark Matrix workbench: strictly separated V3 (Tier 1 / Breaking Point / Ablation)
 * and V4 (Exact-Twin) datasets with click-to-source Run Drill-Down.
 */
export function MatrixView() {
  const workingStore = useBenchStore((s) => s.workingStore);
  const drawerOpen = useBenchStore((s) => s.drawerOpen);
  const openDataDrawer = useBenchStore((s) => s.openDataDrawer);

  const [version, setVersion] = useState<MatrixVersion>('v3');
  const [panel, setPanel] = useState<V3Panel>('tier1');
  const [bpAttack, setBpAttack] = useState('sign_flip');
  const [etAttack, setEtAttack] = useState('sign_flip');
  const [active, setActive] = useState<ActiveSelection | null>(null);
  const isDesktopXl = useIsDesktopXl();

  const { tier1, breaking_point, ablation, exact_twin, clean_grid } = workingStore;
  const v3RunCount =
    (tier1?.length ?? 0) +
    (breaking_point?.length ?? 0) +
    (ablation?.length ?? 0) +
    (clean_grid?.length ?? 0);

  const sourceFor = (kind: MatrixCellSelection['kind']): unknown =>
    kind === 'tier1'
      ? tier1
      : kind === 'breaking_point'
        ? breaking_point
        : kind === 'ablation'
          ? ablation
          : exact_twin;

  const selection =
    active && active.source === sourceFor(active.selection.kind) ? active.selection : null;

  const closeSheet = useCallback(() => setActive(null), []);

  const select = (next: MatrixCellSelection) =>
    setActive({ selection: next, source: sourceFor(next.kind) });

  const changeVersion = (next: MatrixVersion) => {
    setVersion(next);
    setActive(null);
  };
  const changePanel = (next: V3Panel) => {
    setPanel(next);
    setActive(null);
  };

  const selectedKey = selectionKey(selection);
  const isSplitOpen = isDesktopXl && selection !== null;

  return (
    <div className="h-full w-full overflow-y-auto px-4 pt-36 pb-28 sm:px-6 lg:px-10 lg:pt-24">
      <div
        className={cn(
          'mx-auto flex items-start transition-[max-width,margin,transform] duration-300 ease-out motion-reduce:transition-none',
          isSplitOpen ? 'max-w-[1840px] xl:pr-14' : 'max-w-6xl'
        )}
      >
        <div className="min-w-0 flex-1 space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="inline-flex items-center gap-2.5 font-display text-2xl font-bold text-foreground">
              <Table2 aria-hidden="true" className="h-6 w-6 text-brand" />
              Benchmark Matrix
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              V3 and V4 are never mixed. Click any cell to open its source runs.
            </p>
          </div>

          <ToggleGroupRoot
            aria-label="Dataset version"
            onValueChange={(values) => {
              const next = values[0];
              if (next === 'v3' || next === 'v4') changeVersion(next);
            }}
            type="single"
            value={[version]}
          >
            <ToggleGroupItem className="h-9 px-3.5 text-sm" value="v3">
              {v3RunCount > 0 ? `V3 Dataset (${v3RunCount.toLocaleString()} Runs)` : 'V3 Dataset'}
            </ToggleGroupItem>
            <ToggleGroupItem className="h-9 px-3.5 text-sm" value="v4">
              {exact_twin
                ? `V4 Dataset (${exact_twin.length.toLocaleString()} Runs)`
                : 'V4 Dataset (Exact-Twin)'}
            </ToggleGroupItem>
          </ToggleGroupRoot>
        </header>

        <MatrixLegend />

        {version === 'v3' ? (
          <div className="space-y-4">
            <ToggleGroupRoot
              aria-label="V3 matrix"
              onValueChange={(values) => {
                const next = values[0];
                if (next === 'tier1' || next === 'breaking_point' || next === 'ablation') {
                  changePanel(next);
                }
              }}
              type="single"
              value={[panel]}
            >
              <ToggleGroupItem className="h-8 px-3.5 text-sm" value="tier1">
                Tier 1
              </ToggleGroupItem>
              <ToggleGroupItem className="h-8 px-3.5 text-sm" value="breaking_point">
                Breaking Point
              </ToggleGroupItem>
              <ToggleGroupItem className="h-8 px-3.5 text-sm" value="ablation">
                Ablation
              </ToggleGroupItem>
            </ToggleGroupRoot>

            {panel === 'tier1' && (
              <Tier1Heatmap
                onRequestUpload={openDataDrawer}
                onSelectCell={(cell) => select({ kind: 'tier1', cell })}
                rows={tier1}
                selectedKey={selection?.kind === 'tier1' ? selectedKey : null}
              />
            )}
            {panel === 'breaking_point' && (
              <BreakingPointTable
                attack={bpAttack}
                onAttackChange={(next) => {
                  setBpAttack(next);
                  setActive(null);
                }}
                onRequestUpload={openDataDrawer}
                onSelectCell={(cell) => select({ kind: 'breaking_point', cell })}
                rows={breaking_point}
                selectedKey={selection?.kind === 'breaking_point' ? selectedKey : null}
              />
            )}
            {panel === 'ablation' && (
              <AblationHeatmap
                onRequestUpload={openDataDrawer}
                onSelectCell={(cell) => select({ kind: 'ablation', cell })}
                rows={ablation}
                selectedKey={selection?.kind === 'ablation' ? selectedKey : null}
              />
            )}
          </div>
        ) : (
          <ExactTwinTable
            attack={etAttack}
            onAttackChange={(next) => {
              setEtAttack(next);
              setActive(null);
            }}
            onRequestUpload={openDataDrawer}
            onSelectCell={(cell) => select({ kind: 'exact_twin', cell })}
            rows={exact_twin}
            selectedKey={selection?.kind === 'exact_twin' ? selectedKey : null}
          />
        )}
        </div>

        {isDesktopXl && (
          <RunDrillDownSheet
            drawerOpen={drawerOpen}
            isDesktopXl
            onClose={closeSheet}
            selection={selection}
          />
        )}
      </div>

      {!isDesktopXl && (
        <RunDrillDownSheet
          drawerOpen={drawerOpen}
          isDesktopXl={false}
          onClose={closeSheet}
          selection={selection}
        />
      )}
    </div>
  );
}
