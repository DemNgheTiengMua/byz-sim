import { useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  GitCompare,
  Map as MapIcon,
  ShieldAlert,
  Table2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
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

const MODE_MORPH_SPRING = { stiffness: 460, damping: 28, mass: 0.7, type: 'spring' as const };

export function TopNav() {
  const activeView = useBenchStore((s) => s.activeView);
  const setActiveView = useBenchStore((s) => s.setActiveView);
  const readiness = useBenchStore((s) => s.readiness);
  const activeFault = useBenchStore((s) => s.activeFault);
  const schemaErrors = useBenchStore((s) => s.schemaErrors);
  const mapMode = useBenchStore((s) => s.mapMode);
  const setMapMode = useBenchStore((s) => s.setMapMode);
  const shouldReduceMotion = useReducedMotion();

  const [modeHovered, setModeHovered] = useState(false);
  const [unlockState, setUnlockState] = useState<{
    prev: Partial<Record<ViewId, boolean>>;
    justUnlocked: Partial<Record<ViewId, boolean>>;
  }>(() => ({
    prev: Object.fromEntries(readiness.map((r) => [r.viewId, r.ready])) as Partial<
      Record<ViewId, boolean>
    >,
    justUnlocked: {},
  }));

  const currentMap = Object.fromEntries(readiness.map((r) => [r.viewId, r.ready])) as Partial<
    Record<ViewId, boolean>
  >;
  const changed = readiness.some((r) => Boolean(unlockState.prev[r.viewId]) !== r.ready);
  if (changed) {
    const nextUnlocked = { ...unlockState.justUnlocked };
    for (const item of readiness) {
      if (item.ready && !unlockState.prev[item.viewId]) {
        nextUnlocked[item.viewId] = true;
      } else if (!item.ready) {
        delete nextUnlocked[item.viewId];
      }
    }
    setUnlockState({ prev: currentMap, justUnlocked: nextUnlocked });
  }

  const activeUnlockIds = (Object.keys(unlockState.justUnlocked) as ViewId[]).filter(
    (id) => unlockState.justUnlocked[id]
  );
  const activeUnlockKey = activeUnlockIds.join(',');

  useEffect(() => {
    if (!activeUnlockKey) return;
    const timer = window.setTimeout(() => {
      setUnlockState((prev) =>
        Object.keys(prev.justUnlocked).length === 0 ? prev : { ...prev, justUnlocked: {} }
      );
    }, 900);
    return () => window.clearTimeout(timer);
  }, [activeUnlockKey]);

  const newlyUnlocked = unlockState.justUnlocked;

  const hasSchemaErrors = schemaErrors.length > 0;
  const hasAlert = hasSchemaErrors || activeFault !== null;
  const alertLabel = activeFault
    ? `Active fault simulation ${activeFault}`
    : `${schemaErrors.length} schema error(s)`;
  const readyCount = readiness.filter((r) => r.ready).length;

  const items: FloatingNavbarItem[] = NAV_ITEMS.map((item) => {
    const viewReady = readiness.find((r) => r.viewId === item.id)?.ready ?? false;
    const isUnlocking = Boolean(newlyUnlocked[item.id]);
    return {
      id: item.id,
      label: item.label,
      icon: (
        <span className="inline-flex items-center gap-1.5">
          {viewReady && (
            <span className="relative inline-flex h-2 w-2 shrink-0 items-center justify-center">
              {isUnlocking && !shouldReduceMotion && (
                <motion.span
                  aria-hidden="true"
                  animate={{ opacity: [0.75, 0], scale: [1, 2.6] }}
                  className="absolute inset-0 rounded-full bg-brand"
                  initial={{ opacity: 0.75, scale: 1 }}
                  transition={{ duration: 0.65, ease: [0.22, 1, 0.36, 1] }}
                />
              )}
              <motion.span
                animate={
                  isUnlocking && !shouldReduceMotion ? { scale: [0.35, 1.35, 1] } : { scale: 1 }
                }
                className="relative h-2 w-2 rounded-full bg-brand ring-2 ring-brand/35"
                transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
              />
            </span>
          )}
          <span className={cn(viewReady && 'text-brand')}>{item.icon}</span>
        </span>
      ),
    };
  });

  const isOnline = mapMode === 'online';

  return (
    <header
      data-map-clearance="header"
      className="pointer-events-none fixed inset-x-0 top-0 z-50 flex max-w-full flex-wrap items-center justify-between gap-2 bg-gradient-to-b from-background/90 via-background/55 to-transparent px-3.5 pb-4 pt-3 sm:px-5 sm:pt-3.5 lg:grid lg:grid-cols-[1fr_auto_1fr]"
    >
      {/* Brand mark + tactile morphing Online/Offline toggle */}
      <div className="pointer-events-auto flex shrink-0 items-center gap-1.5 rounded-full border border-border/80 bg-card/90 p-1.5 shadow-sm backdrop-blur-md transition-colors hover:border-brand/50 lg:justify-self-start">
        <button
          aria-label={`ByzBench home (${readyCount}/${readiness.length} modules ready)`}
          className="group hidden h-10 cursor-pointer items-center gap-2 rounded-full pl-3 pr-2 text-sm transition-colors hover:bg-brand/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring lg:inline-flex"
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
        <span className="hidden h-4 w-px bg-border lg:block" />
        <motion.button
          aria-label={isOnline ? 'Switch to Offline map mode' : 'Switch to Online map mode'}
          aria-pressed={!isOnline}
          className={cn(
            'relative inline-flex h-10 min-w-[116px] cursor-pointer items-center justify-center gap-1.5 overflow-hidden border px-3.5 text-sm font-medium transition-colors duration-150',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            isOnline
              ? 'border-border/70 bg-background/70 text-foreground hover:border-brand/60 hover:bg-brand/14'
              : 'border-brand/45 bg-brand/12 text-foreground hover:border-brand/70 hover:bg-brand/20'
          )}
          animate={
            shouldReduceMotion
              ? undefined
              : {
                  borderRadius: modeHovered ? 10 : 9999,
                  scale: modeHovered ? 1.03 : 1,
                }
          }
          onClick={() => setMapMode(isOnline ? 'offline' : 'online')}
          onHoverEnd={() => setModeHovered(false)}
          onHoverStart={() => setModeHovered(true)}
          title={
            isOnline
              ? 'Online Carto tiles active (click for Offline mode)'
              : 'Offline mode active: 0 external tile requests (click for Online)'
          }
          transition={shouldReduceMotion ? { duration: 0 } : MODE_MORPH_SPRING}
          type="button"
        >
          <motion.span
            animate={
              shouldReduceMotion
                ? undefined
                : { rotate: modeHovered ? 180 : 0, scale: modeHovered ? 0.92 : 1 }
            }
            className="inline-flex shrink-0 items-center justify-center text-brand"
            transition={shouldReduceMotion ? { duration: 0 } : MODE_MORPH_SPRING}
          >
            {modeHovered ? (
              <ArrowLeftRight className="h-4 w-4" />
            ) : isOnline ? (
              <Wifi className="h-4 w-4" />
            ) : (
              <WifiOff className="h-4 w-4" />
            )}
          </motion.span>
          <span className="font-mono text-sm font-medium tracking-tight">
            {modeHovered ? (isOnline ? 'Go Offline' : 'Go Online') : isOnline ? 'Online' : 'Offline'}
          </span>
        </motion.button>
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

      <div aria-hidden="true" className="hidden lg:block lg:min-w-[140px] xl:min-w-[260px]" />
    </header>
  );
}
