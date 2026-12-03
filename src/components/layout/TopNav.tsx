import {
  Activity,
  GitCompare,
  Map as MapIcon,
  ShieldAlert,
  Table2,
} from 'lucide-react';
import FloatingNavbar, { type FloatingNavbarItem } from '@/components/smoothui/floating-navbar';
import type { ViewId } from '@/core/types';
import { cn } from '@/lib/utils';
import { useBenchStore } from '@/store/useBenchStore';

const NAV_ITEMS: Array<{ id: ViewId; label: string; icon: React.ReactNode }> = [
  { id: 'map-replay', label: 'Map & Replay', icon: <MapIcon className="h-4 w-4" /> },
  { id: 'matrix', label: 'Matrix', icon: <Table2 className="h-4 w-4" /> },
  { id: 'tradeoffs', label: 'Trade-offs', icon: <GitCompare className="h-4 w-4" /> },
  { id: 'fault-lab', label: 'Integrity', icon: <ShieldAlert className="h-4 w-4" /> },
];

export function TopNav() {
  const activeView = useBenchStore((s) => s.activeView);
  const setActiveView = useBenchStore((s) => s.setActiveView);
  const readiness = useBenchStore((s) => s.readiness);
  const activeFault = useBenchStore((s) => s.activeFault);
  const schemaErrors = useBenchStore((s) => s.schemaErrors);
  const gateFindings = useBenchStore((s) => s.gateFindings);
  const mapAutoOfflineReason = useBenchStore((s) => s.mapAutoOfflineReason);

  const hasSchemaErrors = schemaErrors.length > 0;
  const hasAlert = hasSchemaErrors || activeFault !== null;
  const hasIntegrityAttention =
    gateFindings.some((g) => g.status === 'fail') || hasSchemaErrors || activeFault !== null;
  const hasMapAttention = mapAutoOfflineReason !== null;
  const alertLabel = activeFault
    ? `Active fault simulation ${activeFault}`
    : `${schemaErrors.length} schema error(s)`;
  const readyCount = readiness.filter((r) => r.ready).length;

  const items: FloatingNavbarItem[] = NAV_ITEMS.map((item) => {
    const isActive = item.id === activeView;
    const showIntegrityDot = item.id === 'fault-lab' && hasIntegrityAttention;
    const showMapDot = item.id === 'map-replay' && hasMapAttention;

    return {
      id: item.id,
      label: item.label,
      icon: (
        <span className="inline-flex items-center gap-1.5">
          {showIntegrityDot && (
            <span className="h-2 w-2 shrink-0 rounded-full bg-destructive ring-2 ring-destructive/30" />
          )}
          {showMapDot && (
            <span className="h-2 w-2 shrink-0 rounded-full bg-amber ring-2 ring-amber/30" />
          )}
          <span className={cn(isActive ? 'text-brand' : 'text-muted-foreground')}>{item.icon}</span>
        </span>
      ),
    };
  });

  return (
    <header
      data-map-clearance="header"
      className="pointer-events-none fixed inset-x-0 top-0 z-50 flex max-w-full flex-wrap items-center justify-between gap-2 bg-gradient-to-b from-background/90 via-background/55 to-transparent px-3.5 pb-4 pt-3 sm:px-5 sm:pt-3.5 lg:grid lg:grid-cols-[1fr_auto_1fr]"
    >
      {/* Minimal ByzBench home capsule */}
      <div className="pointer-events-auto flex shrink-0 items-center rounded-full border border-border/80 bg-card/90 p-1 shadow-sm backdrop-blur-md transition-colors hover:border-brand/50 lg:justify-self-start xl:p-1.5">
        <button
          aria-label={`ByzBench home (${readyCount}/${readiness.length} modules ready)`}
          className="group inline-flex h-10 cursor-pointer items-center gap-2 rounded-full px-3 text-sm transition-colors hover:bg-brand/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => setActiveView('map-replay')}
          title={
            readyCount === readiness.length
              ? `ByzBench Observatory (${readyCount}/${readiness.length} modules ready)`
              : `Return to Map & Replay (${readyCount}/${readiness.length} modules ready)`
          }
          type="button"
        >
          <Activity className="h-4 w-4 text-brand transition-transform duration-150 group-hover:scale-110" />
          <span className="font-display text-sm font-bold tracking-tight text-foreground">
            ByzBench
          </span>
          {hasAlert && (
            <span
              aria-label={alertLabel}
              className="h-2 w-2 rounded-full bg-destructive"
              title={alertLabel}
            />
          )}
        </button>
      </div>

      {/* Center FloatingNavbar (constrained inside viewport with horizontal scroll on narrow mobile) */}
      <div className="pointer-events-auto order-3 flex w-full min-w-0 max-w-full justify-start overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:order-none lg:w-auto lg:justify-center lg:justify-self-center">
        <FloatingNavbar
          activeId={activeView}
          className="relative top-0 max-w-full overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden border-border/80 bg-card/95 shadow-sm transition-colors hover:border-brand/45"
          hideOnScroll={false}
          items={items}
          onActiveChange={(id) => setActiveView(id as ViewId)}
        />
      </div>

      <div aria-hidden="true" className="hidden lg:block" />
    </header>
  );
}
